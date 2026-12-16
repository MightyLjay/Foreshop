import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Walks through the built site the way a visitor would, in a real browser. 3D is switched off, so the
 * floor plan is shown and the tests run the same on a machine without a graphics chip.
 */
const PORT = Number(process.env.E2E_PORT ?? 3299),
  SITE = `http://localhost:${PORT}`;
const PASSWORD = "a long test password";
const email = `visitor-${Date.now()}@example.test`;
let server: ChildProcess, browser: Browser, page: Page;
const problems: string[] = [];

const newPage = async () => {
  const p = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })
  ).newPage();
  p.setDefaultTimeout(30_000);
  p.on("pageerror", (e) => problems.push(e.message));
  // Refused requests are part of some tests. Anything else in the console is a fault, also a blocked script.
  p.on("console", (m) => {
    if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) problems.push(m.text());
  });
  return p;
};
const ask = async (question: string) => {
  await page.fill("#question", question);
  await page.getByRole("button", { name: "Test it", exact: true }).click();
};
const headline = () => page.locator(".receipt h2").first();

beforeAll(async () => {
  const next = path.join("node_modules", "next", "dist", "bin", "next");
  server = spawn(process.execPath, [next, "start", "-p", String(PORT)], {
    env: { ...process.env, GEMINI_API_KEY: "", DATA_FOLDER: mkdtempSync(path.join(tmpdir(), "foreshop-")) },
    stdio: "inherit",
  });
  for (let i = 0; ; i++) {
    if (
      await fetch(SITE).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 60) throw new Error("The site did not start. Run the build first.");
    await new Promise((r) => setTimeout(r, 500));
  }
  browser = await chromium.launch({ channel: process.env.BROWSER ?? "chrome", args: ["--disable-3d-apis"] });
  page = await newPage();
});
afterAll(async () => {
  await browser?.close();
  server?.kill();
});

describe("a first visit", () => {
  it("shows a result after one click", async () => {
    await page.goto(SITE);
    await page.getByRole("button", { name: "Run it with one barista fewer" }).click();
    await headline().waitFor();
    expect(await headline().textContent()).toMatch(/less profit a week$/);
    expect(await page.locator(".receipt").textContent()).toContain("What has to be true");
    expect(await page.locator("canvas.floorplan").count()).toBe(1);
  });
  it("asks before it fills in a number", async () => {
    await ask("Start offering delivery");
    await page.getByText("Do you mean:").waitFor();
    await page.getByRole("button", { name: "Yes, test it" }).click();
    await page.getByText("Take delivery orders worth 10%").first().waitFor();
  });
  it("says what it cannot test", async () => {
    await ask("Should I paint the walls yellow?");
    await page.locator("#ask-note", { hasText: /\w+ \w+ \w+/ }).waitFor();
    expect(await page.getByText("Do you mean:").count()).toBe(0);
  });
  it("compares choices when asked for the best one", async () => {
    await ask("What is the best price for a flat white?");
    await page.locator(".finder").waitFor();
  });
});

describe("a shop of your own", () => {
  it("is built from one sentence, tested, and saved with its decision after signing up", async () => {
    await page.goto(`${SITE}/new`);
    await page.fill("#describe", "A bakery called Pan de Luz, 3 staff, about 120 customers a day");
    await page.getByRole("button", { name: "Build it" }).click();
    await page.getByRole("button", { name: "Open this shop" }).click();
    await page.waitForURL("**/my-shop");
    await ask("Raise all prices by 5%");
    await headline().waitFor();
    await page.getByRole("link", { name: "Save this shop and decision" }).click();
    await page.fill("input[name=name]", "Test Visitor");
    await page.fill("input[name=email]", email);
    await page.fill("input[name=password]", PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/shop/*/decisions");
    expect(await page.locator("main").textContent()).toContain("Raise all prices by 5%");
  });
  it("asks about numbers that look like a slip, then compares the right ones", async () => {
    await page.getByRole("button", { name: "Enter what happened" }).click();
    await page.getByLabel("Full weeks since the change").fill("1");
    await page.getByLabel("Usual customers a week before").fill("3640");
    await page.getByLabel("Average customers a week since").fill("3500");
    await page.getByText("These look like a whole month").waitFor();
    await page.getByRole("button", { name: "Compare with the prediction" }).click();
    await page.getByRole("button", { name: "These are right, compare" }).waitFor();
    await page.getByLabel("Usual customers a week before").fill("840");
    await page.getByLabel("Average customers a week since").fill("800");
    await page.getByRole("button", { name: "Compare with the prediction" }).click();
    await page.locator(".real figcaption").waitFor();
    expect(await page.locator(".real figcaption").textContent()).toMatch(/Customers changed by −4\.8% over 1 week/);
  });
  it("shares a report that opens without an account", async () => {
    await page.goto(page.url().replace(/\/decisions$/, ""));
    await ask("Hire one more person");
    await page.getByRole("button", { name: "Save and share a report" }).click();
    const link = await page.getByLabel("Link to share").inputValue();
    const guest = await newPage();
    await guest.goto(link);
    expect(await guest.title()).toContain("Hire one more person");
    const picture = await guest.locator('meta[property="og:image"]').first().getAttribute("content");
    expect((await fetch(SITE + new URL(picture!).pathname)).status).toBe(200);
    await guest.getByRole("button", { name: "Walk in" }).click();
    await guest.locator(".receipt h2").first().waitFor();
    await guest.context().close();
  });
  it("is closed to everybody else", async () => {
    const guest = await newPage(),
      url = page.url();
    await guest.goto(url);
    expect(new URL(guest.url()).pathname).toBe("/sign-in");
    await guest.context().close();
  });
});

describe("an account", () => {
  it("can change its password and be deleted", async () => {
    await page.goto(`${SITE}/account`);
    await page.fill("form:has(h2:text('Change')) input[name=current]", PASSWORD);
    await page.fill("input[name=next]", `${PASSWORD} 2`);
    await page.getByRole("button", { name: "Change password" }).click();
    await page.getByText("Your password is changed").waitFor();
    await page.getByRole("button", { name: "Delete my account" }).click();
    await page.fill("form:has(h2:text('Delete')) input[name=current]", `${PASSWORD} 2`);
    await page.getByRole("button", { name: "Delete everything" }).click();
    await page.waitForURL(`${SITE}/`);
    await page.goto(`${SITE}/shops`);
    expect(new URL(page.url()).pathname).toBe("/sign-in");
  });
});

it("never reports an error in the browser", () => expect(problems).toEqual([]));
