import { applyChanges, MAX_STAFF, type Business, type Change, type Product, type Weekday } from "@/engine";
import { lists, rephrase, spelledOut } from "./rephrase";
import { checkChanges } from "./schema";
import { readRival, type Street } from "./rival";
import { conditions, leftOver } from "./sure";
import {
  amountIn,
  clockTime,
  daysIn,
  DOWN,
  NUM,
  num,
  PART_OF_DAY,
  percentIn,
  productsIn,
  saysHowOften,
  STAFF,
  stem,
  TIME,
  UP,
} from "./words";
import { describeAll } from "@/insight/describe";
import type { Goal } from "@/insight/find";
import { DELIVERY, readGoal, readWider, staffForDays, TOOL } from "./wider";

/**
 * What a question turned into. `sure` is false when some words were not understood or a number is
 * Foreshop's own guess, so the owner is asked before anything is tested. `note` says what was left out.
 */
export type Reading =
  { ok: true; changes: Change[]; sure: boolean; note?: string } | { ok: false; message: string; goal?: Goal };
/** A piece that asks for what is already true. Only a problem when nothing else was asked. */
interface Already {
  already: string;
}

/**
 * Reads a question without any language model. It covers the common ways people say these things,
 * keeps the site working when the AI limit is reached, and is the baseline the AI must beat.
 */
const VERB =
  /\b(rais|increas|put up|bring(?=.*\b(?:up|down)\b)|bump|hik|cut|lower|reduc|drop|decreas|discount|slash|charge|sell|add|offer|introduc|hire|fire|lose|let go|remov|stop|open|clos|stay|bak|prepar|mak|stock|order|doubl|halv|halve|halving|run|have|work|employ|serve|get rid|discontinu|launch|start|lift|make|shut|need|use|skip|take|put|start|knock|giv|bringing|consider|paying|to ask)/;
export const SCOPE =
  "Foreshop can test prices and offers, opening hours, staff, products, stock, seats, costs, ads, delivery and a rival next door. Try “raise coffee prices by 10%” or “happy hour 20% off from 3 to 5”.";

const NO = {
  always: "Foreshop can take a product off the menu, but not for single days or hours.",
  daily: "Foreshop can change how much you prepare, but only by the same amount every day.",
  when: "Foreshop can change staff for whole days, not for a few hours. Try “one more person on Saturdays”.",
  nobody: "That would leave nobody on shift. The shop needs at least one person.",
  break: "Foreshop cannot test closing in the middle of the day. Try a different opening or closing time instead.",
  short: "Foreshop tests changes that last, on ordinary weeks. It cannot test a holiday or a short offer.",
  upfront:
    "One of these costs money up front or has an effect nobody can predict, so ranking them side by side would mislead. Test each one on its own.",
  either: "That sounds like two options. Test one, then the other, and compare.",
  range: "Pick one amount to test, such as 5%. To compare two, ask “5% or 10%?”.",
  nothing: "That keeps the shop as it is, so there is nothing to test.",
  except: "Foreshop could not tell what to leave out. Ask about each product on its own.",
};
/** Finds wording that changes the meaning in a way the simulator cannot honour. Refusing beats testing the wrong thing. */
function cannotTest(t: string): string | null {
  if (/\d\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*(?:%|percent|per cent)/.test(t) && !/\bfrom\b/.test(t)) return NO.range;
  if (/\b\d+\s*(?:-|–|to)\s*\d+\s+(?:more|extra|fewer)\b/.test(t)) return NO.range;
  if (/\bor\b(?!\s+(?:so|more|less)\b)/.test(t)) return NO.either;
  if (
    /\b(?:for themselves|their own (?:shopping|hair\w*|food|purchases|use|coffee|drinks|groceries)|(?:staff|employee|team) discount)\b/.test(
      t,
    )
  )
    return "Foreshop cannot test a discount for your own staff, because they are not among the simulated customers.";
  if (/\b(?:don't|do not|didn't|never|not)\s+(?:rais|increas|hir|cut|chang|add|touch|do\b)/.test(t)) return NO.nothing;
  if (
    /\b(?:every other|once a (?:week|month)|(?:first|last) \w+ of the month|just for|for (?:a|an|one|two|three|four|\d+) (?:days?|weeks?)|vacation|christmas|black friday|(?:this|next) (?:week|month|weekend)|tomorrow|today only|(?:for|during|in|only|just) the (?:first|next|last) (?:\w+ )?(?:days?|weeks?|months?))\b/.test(
      t,
    )
  )
    return NO.short;
  if (
    /\b(?:second|another|new|bigger|smaller) (?:location|branch|premises|site|building)\b|\bfranchis\w*|^(?:open(?:ing)?|start(?:ing)?|launch(?:ing)?) (?:up )?(?:a |an |my |our )?(?:second|another|new|2nd) (?:\w+ )?(?:shop|store|caf[eé]|bakery|salon|place|one)\b/.test(
      t,
    )
  )
    return "Foreshop simulates one shop where it is now, so it cannot test another location.";
  if (
    /\b(?:clos\w*|shut)\b.*\b(?:lunch|siesta|a break|midday)\b/.test(t) ||
    new RegExp(String.raw`\b(?:clos\w*|shut)\s+(?:from|between)\s+${TIME}\s*(?:to|until|till|and|-|–)\s*${TIME}`).test(
      t,
    )
  )
    return NO.break;
  return null;
}

function hoursChange(t: string, b: Business): Change[] {
  const asked = daysIn(t);
  const open = b.open.flatMap((h, d) => (h ? [d as Weekday] : []));
  const typical = b.open[open[Math.floor(open.length / 2)] ?? 1] ?? { from: 9, to: 17 };
  // "Open 8 to 8 every day" includes the days the shop is closed now. "An hour later every day" does not.
  const whole =
    /\b(?:every ?day|all week|daily)\b/.test(t) &&
    /\bopen\w*\b/.test(t) &&
    !/\b(?:later|longer|earlier|more|extra)\b/.test(t);
  const days = asked.length ? asked : whole ? ([0, 1, 2, 3, 4, 5, 6] as Weekday[]) : open;

  const allDay = /\b(24 hours|24\/7|around the clock|all night)\b/.test(t);
  const between = allDay
    ? null
    : t.match(new RegExp(String.raw`\b(?:from|between|open)?\s*${TIME}\s*(?:to|until|till|and|-|–)\s*${TIME}`));
  const until = t.match(new RegExp(String.raw`\b(?:until|till|til|clos(?:e|ed|es|ing) at|shut at|close by)\s*${TIME}`));
  const from = t.match(new RegExp(String.raw`\b(?:open(?:ing)? (?:up )?(?:at|from)|start(?:ing)? at|from)\s*${TIME}`));
  const moreLater =
    t.match(
      new RegExp(String.raw`(${NUM}|half an?)\s*(hours?|minutes?)\s*(longer|later|more|extra|earlier|early|late)`),
    ) ?? t.match(new RegExp(String.raw`(?:extra|more)\s+(${NUM}|half an?)?\s*(hours?)`));

  // Without named days, "close at 4" leaves a day that already ends at 2 alone, and "open at 6" never opens a day later.
  const latest = Math.max(...open.map((d) => b.open[d]!.to)),
    earliest = Math.min(...open.map((d) => b.open[d]!.from));
  const each = days
    .map((d) => {
      const now = b.open[d] ?? typical;
      let next = { ...now };
      if (allDay) next = { from: 0, to: 24 };
      else if (between)
        next = {
          from: clockTime(between[1], between[2] ?? (between[4]?.startsWith("a") ? "a" : undefined), "open"),
          to: clockTime(between[3], between[4], "close"),
        };
      else {
        if (until) {
          const at = clockTime(until[1], until[2], "close");
          next.to = asked.length ? at : at < latest ? Math.min(now.to, at) : Math.max(now.to, at);
        }
        if (from && !until) {
          const at = clockTime(from[1], from[2], "open");
          next.from = asked.length ? at : at > earliest ? Math.max(now.from, at) : Math.min(now.from, at);
        }
        if (!until && !from && moreLater) {
          const amount =
            (moreLater[1]?.startsWith("half") ? 0.5 : num(moreLater[1] ?? "one")) /
            (moreLater[2]?.startsWith("min") ? 60 : 1);
          const closing = /\bclos|shut/.test(t);
          if (moreLater[3]?.startsWith("earl")) {
            if (closing) next.to -= amount;
            else next.from -= amount;
          } else if (/\bopen\b.*\blater\b/.test(t) && !/stay|keep/.test(t) && !closing) next.from += amount;
          else next.to += amount;
        }
      }
      return { d, ...next, same: b.open[d] !== null && next.from === now.from && next.to === now.to };
    })
    .filter((x) => !x.same && Number.isFinite(x.from) && Number.isFinite(x.to) && x.to > x.from);

  const groups = new Map<string, Change & { type: "hours" }>();
  for (const x of each) {
    const key = `${x.from}-${x.to}`;
    const g = groups.get(key) ?? { type: "hours", days: [], from: Math.max(0, x.from), to: Math.min(24, x.to) };
    g.days.push(x.d);
    groups.set(key, g);
  }
  return [...groups.values()];
}

function staffChange(t: string, b: Business): Change[] | string {
  const now = b.staff.count;
  const set = (count: number): Change[] | string => {
    if (!Number.isFinite(count) || count === now) return [];
    if (count < 1) return NO.nobody;
    return count > MAX_STAFF
      ? `Foreshop can test up to ${MAX_STAFF} people on shift. That would be ${count}.`
      : [{ type: "staff", count }];
  };
  const who = `(?:more |extra |additional |other |new |fewer |less )?(?:\\w+ )?${STAFF}`;
  const n = num(
    t.match(
      new RegExp(`\\b(${NUM})\\s+(?:more |extra |additional |new |fewer |less )?(?:full-time |part-time )?${STAFF}`),
    )?.[1] ?? t.match(new RegExp(`${STAFF}.*?\\bto\\s+(${NUM})\\b`))?.[1],
  );
  const amount = Number.isFinite(n) ? n : 1;
  const less =
    /\b(fewer|less|fire|firing|lose|losing|let go|lay off|cut|reduc\w*|decreas\w*|lower\w*|remov\w*|without|drop|down|minus|quits?|quitting|resigns?|leaves?|leaving|left|goes|gone|off sick|short)\b/.test(
      t,
    ) && !/\b(increas\w*|hire|hiring|add)\b/.test(t);
  const share = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/);
  if (/\bmyself\b|\balone\b|\bon my own\b|\bsingle\b|\bonly one\b|\bjust one\b|\bjust me\b/.test(t)) return set(1);
  if (
    /\b(?:more|extra|additional)\s+(?:staff|people|employees|workers|\w+s)\b/.test(t) &&
    !Number.isFinite(n) &&
    !share &&
    !/\bone\b|\ba\b|\banother\b/.test(t)
  )
    return `How many more? Today you have ${now} on shift.`;
  if (
    /\b(to|with|have|need|only|just)\s+(only |just )?\S+\s+(?!more|extra|additional|fewer|less)/.test(t) &&
    Number.isFinite(n) &&
    !/\b(more|extra|another|additional|fewer|less|hire|add|fire|lose|let go|remove)\b/.test(t)
  )
    return set(n);
  if (new RegExp(`${STAFF}.*\\bto\\s+${NUM}\\b`).test(t)) return set(n);
  if (/\bemploy\w*\b/.test(t) && Number.isFinite(n) && !/\b(more|extra|another|additional)\b/.test(t)) return set(n);
  if (/\bdoubl/.test(t)) return set(now * 2);
  if (/\bhal(?:f|v\w*)\b/.test(t)) return set(Math.max(1, Math.round(now / 2)));
  if (share) return set(Math.max(0, Math.round(now * (1 + ((less ? -1 : 1) * Number(share[1])) / 100))));
  if (less) return set(now - amount);
  // "3 baristas on Saturdays" is how many there will be. "A barista on Saturdays" is one more.
  const total = t.match(new RegExp(`^(?:only |just )?(${NUM})\\s+${STAFF}\\b`))?.[1];
  if (total && !/^(?:an?|another)$/.test(total)) return set(num(total));
  if (
    /\b(more|extra|another|additional|hire|hiring|add\w*|new|second|third|increase|employ|need|get)\b/.test(t) ||
    new RegExp(`^${who}`).test(t)
  )
    return set(now + (/\b(second|third)\b/.test(t) && !Number.isFinite(n) ? 1 : amount));
  return Number.isFinite(n) ? set(n) : [];
}

/** How the previous piece was meant, so "coffee by 10% and tea by 5%" goes the same way twice. */
type Manner = { sign: 1 | -1; exact: boolean; cents?: boolean };

function priceChange(t: string, b: Business, last: Manner | null): { changes: Change[]; manner: Manner } | string {
  const found = productsIn(t, b);
  const pct = percentIn(t),
    amount = amountIn(t);
  const onto = /\badd\w*\b.*\d.*\b(?:to|on)\b/.test(t);
  const down = (DOWN.test(t) || /(?:^|\s)[-–]\s*\d/.test(t)) && !/\bcharge more|\bmore expensive/.test(t);
  const up = UP.test(t) || onto || /\+\s*\d|\b(?:rise|extra)\b/.test(t) || (/\bmore\b/.test(t) && !down);
  const told = up || down;
  const sign: 1 | -1 = !told && last ? last.sign : down && !/\brais|increas|put up\b/.test(t) ? -1 : 1;
  // Some but not all of the things in a group were recognised: "cut food" must not become "cut everything".
  if (!found.length && /\b(?:food|meals|snacks|sweets|desserts)\b/.test(t))
    return "Which products do you mean? Name them as they appear on the price board.";

  // "Cut the bread by 20%" could be its price or how much is baked.
  if (
    Number.isFinite(pct) &&
    /\b(?:cut|cutting|reduc\w*)\b/.test(t) &&
    found.length > 0 &&
    found.every((p) => p.dailyStock !== null) &&
    !/\b(?:pric\w*|charg\w*|off|cost\w*|cheap\w*|sell\w*|sale)\b/.test(t) &&
    !last
  ) {
    const name = found[0]!.name.toLowerCase();
    return `The price of ${name}, or how much you prepare? For example “lower the price of ${name} by ${Math.abs(pct)}%” or “prepare ${Math.abs(pct)}% less ${name}”.`;
  }

  if (Number.isFinite(pct)) {
    if (!told && !last && pct > 0 && !/\bdoubl|tripl/.test(t))
      return `Should ${found[0] ? `the price of ${found[0].name.toLowerCase()}` : "prices"} go up or down by ${pct}%?`;
    const percent = pct < 0 ? pct : sign * pct;
    return {
      changes: found.length
        ? found.map((p) => ({ type: "price", product: p.id, percent }))
        : [{ type: "price", product: "all", percent }],
      manner: { sign, exact: false },
    };
  }
  if (Number.isFinite(amount)) {
    const list = found.length ? found : b.products;
    const by = /\bby\s*[$€£₱¥₹]?\s*(?:\d|a\b|one\b|half\b)/.test(t);
    const aimed =
      /\b(to|for|at|charge)\s*(?:only |just )?[$€£₱¥₹]?\s*\d/.test(t) &&
      !onto &&
      !/\d\s*(?:\w+\s+)?(more|less|off|extra)\b/.test(t) &&
      !/\bmore for\b/.test(t) &&
      !/\b(up|down)\b(?!.*\bto\b)/.test(t);
    // With no word for up or down, an amount is simply the new price.
    const exact = !by && (aimed || (!told && (last?.exact ?? true)));
    if (exact && !found.length)
      return "Which product should that price apply to? Name it as it appears on the price board.";
    return {
      changes: list.map((p) => ({
        type: "priceTo",
        product: p.id,
        price: Math.round(Math.max(0.05, exact ? amount : p.price + sign * amount) * 100) / 100,
      })),
      manner: { sign, exact, cents: !/[$€£₱¥₹]/.test(t) && /\d\s*(?:cents?|c|p|pence)\b/.test(t) },
    };
  }
  const bare = t.match(/\b(?:to|them|it|at)\s+(\d+(?:\.\d+)?)\b/);
  if (bare && found.length)
    return {
      changes: found.map((p) => ({ type: "priceTo", product: p.id, price: Number(bare[1]) })),
      manner: { sign, exact: true },
    };
  const step = t.match(/\bby\s+(\d+(?:\.\d+)?)$/);
  if (step && found.length && (up || down))
    return {
      changes: found.map((p) => {
        // "By 30" on something that costs 3.40 means cents. The owner is asked, because it is a guess.
        const by = Number(step[1]) > p.price * 2 ? Number(step[1]) / 100 : Number(step[1]);
        return { type: "priceTo", product: p.id, price: Math.round(Math.max(0.05, p.price + sign * by) * 100) / 100 };
      }),
      manner: { sign, exact: false },
    };
  if (up || down) return "By how much? For example “by 10%” or “by 50 cents”.";
  return { changes: [], manner: { sign, exact: false } };
}

function stockChange(t: string, b: Business): Change[] | string {
  if (daysIn(t).length) return NO.daily;
  const found = productsIn(t, b).filter((p) => p.dailyStock !== null);
  const less = /\b(less|fewer|cut|reduc\w*|halv\w*|decreas\w*|lower\w*)\b/.test(t) && !/again/.test(t);
  const pct = percentIn(t);
  const units = num(t.match(new RegExp(`\\b(${NUM})\\s+(?:more|extra|additional|fewer|less)\\b`))?.[1]);
  const list = found.length ? found.map((p) => p.id) : ["all"];
  if (Number.isFinite(pct))
    return list.map((product) => ({ type: "stock", product, percent: pct < 0 ? pct : less ? -pct : pct }));
  const target = num(
    t.match(
      new RegExp(
        `\\b(?:bake|make|prepare|stock|order|produce)\\s+(?:only |just )?(\\d+)\\s+(?!more|extra|additional|fewer|less|%|percent)`,
      ),
    )?.[1],
  );
  if (Number.isFinite(target) && found.length === 1)
    return [
      {
        type: "stock",
        product: found[0]!.id,
        percent: Math.max(-90, Math.min(300, Math.round((target / Math.max(1, found[0]!.dailyStock ?? 1) - 1) * 100))),
      },
    ];
  if (Number.isFinite(units) && found.length)
    return found.map((p) => ({
      type: "stock",
      product: p.id,
      percent: Math.round(((less ? -units : units) / Math.max(1, p.dailyStock ?? 1)) * 100),
    }));
  if (Number.isFinite(units))
    return `${units} ${less ? "fewer" : "more"} of what? Name the product as it appears on the price board.`;
  return `How ${less ? "much less" : "much more"}? For example “prepare 20% ${less ? "fewer" : "more"} ${(found[0] ?? b.products.find((p) => p.dailyStock !== null) ?? b.products[0]!).name.toLowerCase()}”.`;
}

function addProduct(t: string, b: Business, original: string): Change[] | string {
  const m = t.match(
    /\b(?:add|sell|offer|introduce|launch|start selling|serve|start serving|start offering)\s+(?:a |an |some |the |new |our own )*(.+?)(?:\s+(?:for|at|priced at|costing)\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?).*|\s+to the menu.*|$)/,
  );
  const menu =
    t.match(/\bput\s+(?:a|an|some)?\s*[$€£₱¥₹]\s*(\d+(?:\.\d+)?)\s+(.+?)\s+on (?:the|our) menu/) ??
    t.match(/\b(?:add|sell|offer|introduce|launch)\s+(?:a |an |some )?[$€£₱¥₹]\s*(\d+(?:\.\d+)?)\s+(?!to\b|on\b)(.+)$/);
  if (menu) return addProduct(`sell ${menu[2]} for ${menu[1]}`, b, original);
  if (!m?.[1]) return [];
  const name = m[1]
    .replace(/\s+(to|on) (the|our) menu.*$/, "")
    .replace(/[?.!]+$/, "")
    .trim();
  if (!name || name.length > 40 || name.split(" ").length > 4) return [];
  const amount = m[2] ? Number(m[2]) : amountIn(t);
  if (!Number.isFinite(amount))
    return `What would ${name} cost? For example “sell ${name} for ${b.currency}${(b.products[0]?.price ?? 4).toFixed(2)}”.`;
  const cost = t.match(/(?:cost(?:s|ing)?(?: me| us)?|make for)\s*[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)(?!.*\bfor\b)/);
  // Without a cost, use the shop's own typical share of the price.
  const share =
    b.products.reduce((s, p) => s + p.unitCost / Math.max(0.01, p.price), 0) / Math.max(1, b.products.length);
  const unitCost = cost && Number(cost[1]) < amount ? Number(cost[1]) : Math.round(amount * share * 100) / 100;
  const at = original.toLowerCase().indexOf(name);
  const shown = at >= 0 ? original.slice(at, at + name.length) : name;
  return [{ type: "addProduct", name: shown.replace(/(^|\s)\S/g, (x) => x.toUpperCase()), price: amount, unitCost }];
}

/** True when the words name something already on the price board, so "sell coffee for $4" is a new price and "add iced coffee" is not. */
function alreadySold(name: string, b: Business): boolean {
  const words = name
    .split(/[^a-z0-9à-ÿ]+/)
    .filter((w) => w && !/^(by|the|a|an|of|some|our|my|your|per|each|all|every|everything|it|them|that|those)$/.test(w))
    .map(stem);
  return (
    words.length === 0 ||
    b.products.some((p) => {
      const own = p.name
        .toLowerCase()
        .split(/[^a-z0-9à-ÿ]+/)
        .map(stem);
      return words.every((w) => own.includes(w));
    })
  );
}

/** "Open only at weekends" means closing on every other day. */
function onlyOn(t: string, b: Business): Change[] | null {
  if (
    !/\b(?:open(?:ing)?|trade|trading|work)\s+(?:only|just)\b|\b(?:only|just)\s+(?:be\s+)?(?:open|opening|trade|work)\b/.test(
      t,
    ) ||
    !daysIn(t).length
  )
    return null;
  const keep = daysIn(t),
    shut = b.open.flatMap((h, d) => (h && !keep.includes(d as Weekday) ? [d as Weekday] : []));
  return [...hoursChange(t, b), ...(shut.length ? [{ type: "close" as const, days: shut }] : [])];
}

/** "Haircut 38", "flat white to 4.50" or "filter coffee was 3.50": a product followed by nothing but its price. */
function priceList(t: string, b: Business): Change[] {
  // "Make croissants 3.80" is a price. "Make croissants 40" is not.
  const asked = t.replace(/^(?:make|set|put|have|price|sell)\s+(?=.*\d\.\d+$|.*[$€£₱¥₹])/, "");
  const m = asked.match(
    /^(?:the |our |my |a |an )*([^\d%]+?)\s+(?:(?:up|down)\s+to\s+)?(?:(?:is|was|were|are|be|cost|costs|to|at|for|now|just|only)\s+)*[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)(?:\s+each)?$/,
  );
  if (!m || !alreadySold(m[1]!, b) || VERB.test(m[1]!) || /\bby$/.test(m[1]!)) return [];
  return productsIn(m[1]!, b).map((p) => ({ type: "priceTo", product: p.id, price: Number(m[2]) }));
}

function readClause(
  t: string,
  b: Business,
  original: string,
  last: Manner | null,
): Change[] | string | { changes: Change[]; manner: Manner } | Already {
  const wider = readWider(t, b);
  if (wider !== null) return wider;
  // "Ready meals, I want 150 a day" is about how many to prepare.
  const daily = t.match(/\b(\d+)\s+(?:of them |of those )?(?:a|per|each|every) day\b/),
    stocked = daily && !/[$€£₱¥₹]/.test(t) ? productsIn(t, b).filter((p) => p.dailyStock !== null) : [];
  if (daily && stocked.length === 1)
    return [
      {
        type: "stock",
        product: stocked[0]!.id,
        percent: Math.max(
          -90,
          Math.min(300, Math.round((Number(daily[1]) / Math.max(1, stocked[0]!.dailyStock!) - 1) * 100)),
        ),
      },
    ];
  // "Raise flat whites by 20 cents and croissants by 30": the second amount is a step in the same coins.
  const step = last && !last.exact && t.match(/^(?:the |our |my )?[^\d%]+?\s+(?:by\s+)?(\d+(?:\.\d+)?)$/);
  if (step && productsIn(t, b).length && !UP.test(t) && !DOWN.test(t)) {
    const n = Number(step[1]),
      by = last.cents && n >= 5 ? n / 100 : n;
    return {
      changes: productsIn(t, b).map((p) => ({
        type: "priceTo",
        product: p.id,
        price: Math.round(Math.max(0.05, p.price + last.sign * by) * 100) / 100,
      })),
      manner: last,
    };
  }
  const listed = priceList(t, b);
  if (listed.length) return { changes: listed, manner: { sign: 1, exact: true } };
  const staffWord = new RegExp(`\\b${STAFF}\\b`).test(t) || /\b(myself|alone|on my own|just me)\b/.test(t);
  const priceWord = /\b(pric\w*|charge|cost|expensive|cheap|cheaper|discount\w*)\b|%\s*off|\boff\b/.test(t);
  const hoursWord =
    /\b(open\w*|clos\w*|shut|hours?|until|till|stay|earlier|later|early|start(ing)? at|work\w* (?:from|until|till))\b/.test(
      t,
    ) ||
    (daysIn(t).length > 0 && /\d\s*(am|pm)?\s*(to|-|–)\s*\d/.test(t)) ||
    /24\/7/.test(t);
  const found = productsIn(t, b);

  if (
    /\b(stop selling|stop stocking|stop serving|stop making|stop offering|get rid of|discontinu\w*|no longer sell|remove|take\b.*\boff the menu|drop)\b/.test(
      t,
    ) &&
    found.length &&
    (!priceWord || /off the menu/.test(t)) &&
    !Number.isFinite(percentIn(t)) &&
    !Number.isFinite(amountIn(t)) &&
    // "Drop cake to 4" lowers a price.
    !/\b(?:to|by)\s+\d/.test(t)
  ) {
    if (PART_OF_DAY.test(t) || daysIn(t).length) return NO.always;
    return found.map((p) => ({ type: "removeProduct", product: p.id }));
  }
  const swap = t.match(/\b(?:replace|swap)\s+(.+?)\s+(?:with|for)\s+(.+)$/);
  if (swap) {
    const out = productsIn(swap[1]!, b),
      into = addProduct(`sell ${swap[2]}`, b, original);
    if (typeof into === "string") return into;
    return out.length === 1 && into.length && !alreadySold(swap[2]!.replace(/\s+(?:for|at)\s+.*$/, ""), b)
      ? [{ type: "removeProduct", product: out[0]!.id }, ...into]
      : [];
  }
  const only = onlyOn(t, b);
  if (only) return only;
  if (staffWord && !priceWord && !Number.isFinite(amountIn(t)) && !(/\d\s*(?:%|percent)/.test(t) && found.length)) {
    // "Two baristas until noon" is about part of a day, the same as "two baristas in the morning".
    const partly =
      new RegExp(String.raw`\b(?:until|till|from|before|after)\s+${TIME}`).test(t) && !/\b(?:open|clos|stay)/.test(t);
    if (PART_OF_DAY.test(t) || partly) return NO.when;
    const days = daysIn(t),
      s = staffChange(t, b);
    if (typeof s === "string") return s;
    if (s.length && days.length) {
      const trading = days.filter((d) => b.open[d]);
      return trading.length
        ? staffForDays(b, trading, s)
        : "The shop is closed then. Open it on that day first, or pick another one.";
    }
    if (s.length) return s;
    if (/\b(?:have|run|with|keep)\b/.test(t)) return { already: `You already have ${b.staff.count} on shift.` };
  }
  if (
    /\b(clos\w*|shut|not open|don'?t open|not opening|stop opening|day off|skip)\b/.test(t) &&
    daysIn(t).length &&
    !/\b(at|until|till|by|earlier|later|early|hours?)\b/.test(t)
  ) {
    const days = daysIn(t).filter((d) => b.open[d]);
    return days.length ? [{ type: "close", days }] : { already: "The shop is already closed then." };
  }
  if (hoursWord && !priceWord) {
    const h = hoursChange(t, b);
    if (h.length) return h;
    if (
      /\b(late|later|early|earlier|longer|shorter|fewer|reduc\w*|extend\w*)\b/.test(t) &&
      /\b(open\w*|clos\w*|stay|hours?)\b/.test(t)
    )
      return "Until what time? For example “stay open until 8 pm on Fridays”.";
  }
  if (
    !priceWord &&
    found.some((p) => p.dailyStock !== null) &&
    /\b(bak\w*|prepar\w*|mak\w*|stock\w*|order\w*|produc\w*|doubl\w*|halv\w*|more|fewer|less|extra|running out|run out)\b/.test(
      t,
    ) &&
    !Number.isFinite(amountIn(t))
  )
    return stockChange(t, b);
  if (!priceWord && /\b(bak\w*|prepar\w*|stock\w*)\b/.test(t) && /\b(more|less|fewer|%|everything)/.test(t))
    return stockChange(t, b);
  const offered = t.match(
    /\b(?:add|sell|offer|introduce|launch|start selling|serve|start serving)\s+(.+?)\s+(?:for|at|priced at)\s+[$€£₱¥₹]?\s*\d/,
  )?.[1];
  const brandNew =
    offered !== undefined && !Number.isFinite(percentIn(t)) && !/\d/.test(offered) && !alreadySold(offered, b);
  if (NOT_FOR_SALE.test(t) && !found.length) return [];
  if (
    (!found.length || brandNew) &&
    !(offered && alreadySold(offered, b)) &&
    /\b(add|sell|selling|offer|introduc\w*|launch|serve|serving|on the menu)\b/.test(t) &&
    !/\bprices?\b/.test(t) &&
    !Number.isFinite(percentIn(t))
  ) {
    const a = addProduct(t, b, original);
    if (typeof a === "string" || a.length) return a;
  }
  // "Raise the flat white to 4.50 and the tea to 3" never says the word price.
  const bare =
    found.length > 0 &&
    /\b(?:to|at|them|it|by)\s+\d/.test(t) &&
    (last?.exact ||
      /\b(rais\w*|lower\w*|cut|drop\w*|increas\w*|reduc\w*|put|set|make|chang\w*|mov\w*|bump|sell\w*|bring\w*)\b/.test(
        t,
      ));
  if (priceWord || bare || Number.isFinite(percentIn(t)) || (found.length && Number.isFinite(amountIn(t))))
    return priceChange(t, b, last);
  return [];
}

/** Things a shop can add that nobody buys. "What would wifi cost?" would be a silly answer to "add wifi". */
const NOT_FOR_SALE =
  /\b(?:music|wi-?fi|websites?|apps?|logos?|signs?|parking|toilets?|terraces?|decor\w*|lights?|lighting|paint|software|systems?|uniforms?|reservations?|bookings?|reviews?|games?|tv|air ?con\w*)\b/;

const FINDING: Record<Goal["find"], string> = {
  price: "Trying a range of prices",
  staff: "Trying different numbers of staff",
  hours: "Trying different opening hours",
  anything: "Trying the changes that usually matter most",
  compare: "Trying each one",
};

/** "Raise prices 5% or 10%" and "hire someone or open Sundays" name two choices, so both are tried. */
function choices(t: string, b: Business): Goal | string | null {
  const text = t
    .replace(/^(?:either|whether to|is it better to|it better to)\s+/, "")
    .replace(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/, "$1% or $2%");
  const parts = text.split(/\s*,?\s+or\s+(?:should (?:i|we) |do (?:i|we) |to )?/);
  if (parts.length < 2 || parts.length > 4 || /\bor\s+(?:so|more|less|not)\b/.test(text)) return null;
  const list: { label: string; changes: Change[] }[] = [];
  for (const part of parts) {
    // "Or 10%" repeats the first choice with another number.
    const other = part.match(
      /^(?:by |to |at |until )?[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|am|pm|cents?)?$/,
    )?.[1];
    const said = list.length && other ? parts[0]!.replace(/\d+(?:\.\d+)?(?!.*\d)/, other) : part;
    const r = parseQuestion(said, b);
    // A comparison has no room to ask "Do you mean?", so every choice has to be certain.
    if (!r.ok || !r.sure) return null;
    if (r.changes.some((c) => c.type === "spend")) return NO.upfront;
    list.push({ label: describeAll(b, r.changes), changes: r.changes });
  }
  return new Set(list.map((x) => x.label)).size === list.length ? { find: "compare", list } : null;
}

/** Says the same thing in the words the rules below look for. */
const plain = (t: string) =>
  t
    .replace(
      /\bbuy (?:one|1),? (?:and )?get (?:one|1)(?: for)?(?: free)?\b|\bbogo\b|\b(?:2|two)[- ](?:for|4)[- ](?:1|one)\b/g,
      "two for one",
    )
    .replace(
      /\bbuy (\d+),? (?:and )?get (?:one|1|the \w+)(?: for)? free\b/g,
      (_, n: string) => `loyalty card every ${Number(n) + 1}th free`,
    )
    .replace(/\b(everything|everyone|anything|all(?: prices| products| items)?|every product) but\b/g, "$1 except")
    .replace(/\bweek-?ends?\b/g, "weekends")
    // "Open Sundays 10 to 3 with 2 people on" is about hours and about staff.
    .replace(
      new RegExp(
        `^(.*\\b(?:open|close|stay|work|trade)\\w*\\b.*\\d.*?)\\s+with\\s+((?:only |just )?${NUM}\\s+${STAFF}\\b.*)$`,
      ),
      (all, hours: string, crew: string) => {
        const day = hours.match(/\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)days?|weekends|weekdays?)\b/)?.[0];
        return `${hours} and have ${crew}${day ? ` on ${day}` : ""}`;
      },
    );

/** A piece that names its own subject is a change of its own, even without a verb: "and a third person on Saturdays". */
const NEW_STAFF = new RegExp(
  `^(?:a |an |one |another )?(?:${NUM}|second|third|fourth|extra|more|new)\\s+(?:more |extra )?(?:pair of )?${STAFF}\\b`,
);
const FOR_PEOPLE =
  /%.*\b(?:students?|seniors?|pensioners?|kids|children|locals|members?|regulars|tourists|families)\b|\b(?:students?|seniors?|pensioners?|kids|children|locals|members?|regulars|tourists|families)\b.*%/;
const STAFFED = new RegExp(`\\b(?:${STAFF}|hir\\w*)\\b`);
function standsAlone(piece: string, before: string): boolean {
  if (NEW_STAFF.test(piece)) return /\d/.test(before) && !STAFFED.test(before);
  return FOR_PEOPLE.test(piece) && (/\d/.test(before) || /\btwo for one\b/.test(before));
}

const BREAK =
  /\s*(?:,|;|!+|:(?!\d)|\.(?!\d)|\band\b|\bbut\b|\bthen\b|\bplus\b|\bwhile\b|\bwhereas\b|\b(?:al)?though\b|\beven if\b|\byet\b|\bwhich is why\b|\bwhich makes me\b|\bso\b(?! (?:that|much|many|far|long)\b))\s*/;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const TOO_MANY = /\b(?:one|two|\d) too many\b|\bmore than (?:we|i) need\b/;
/** "Saturdays are mental" changes nothing, but it says which day the rest is about. */
const isBackdrop = (c: string) =>
  daysIn(c).length > 0 &&
  !/[\d%]/.test(c) &&
  !/\b(?:free|off|cheap\w*|half|price|discount|deal|only|just)\b/.test(c) &&
  (TOO_MANY.test(c) ||
    /\bnever (?:been )?(?:open|work|trad)\w*\b/.test(c) ||
    (!VERB.test(c) && /\b(?:is|are|was|were|has|goes?|gets?|not sure|late night)\b/.test(c)));
const THAT_DAY = /\b(?:on |for |of )?(?:that (?:same )?day|th(?:ose|ese)(?: two| three)? days)\b/;
/** A stretch of the day on its own, waiting for what happens in it: "until ten on weekday mornings, …". */
const ONLY_TIME = new RegExp(
  String.raw`^(?:(?:from|between|after|before|until|till) )?${TIME}(?:\s*(?:to|until|till|and|-|–)\s*${TIME})?(?: (?:on|every) [a-z ]+)?$`,
);

/** The rival and the owner's own plan, read apart and put together again. */
function withRival({ given, follow, rest, sure, note }: Street, b: Business): Reading {
  // Next to a rival's prices, "cut my fruit and veg by 10%" is about a price and not about how much to prepare.
  const plan =
    given.type === "rival" && given.price && !/\b(?:pric|bak|mak|prepar|stock|order)\w*\b/.test(rest)
      ? rest.replace(
          /\b(cut|lower|reduce|raise|increase|drop) ((?:my |our |the )?[a-z][a-z &]*?) by (?=\d+(?:\.\d+)?\s*(?:%|percent))/,
          "$1 the price of $2 by ",
        )
      : rest;
  const own: Reading = plan ? parseQuestion(plan, b) : { ok: true, changes: [], sure: true };
  if (!own.ok) return own.goal ? { ...own, goal: { ...own.goal, given: [given] } } : own;
  const checked = checkChanges(b, [given, ...follow, ...own.changes]);
  if ("problem" in checked) return { ok: false, message: checked.problem };
  const notes = [note, own.note].filter(Boolean).join(" ");
  return { ok: true, changes: checked.changes, sure: sure && own.sure, ...(notes ? { note: notes } : {}) };
}

export function parseQuestion(text: string, b: Business): Reading {
  const original = lists(text.trim()).replace(/\s+/g, " ");
  if (original.length < 3)
    return { ok: false, message: "Type the change you are thinking about, such as “raise all prices by 10%”." };
  const raw = original.toLowerCase().replace(/[’‘]/g, "'");
  const street = readRival(spelledOut(raw), b);
  if (typeof street === "string") return { ok: false, message: street };
  if (street) return withRival(street, b);
  const t = plain(rephrase(raw, b))
    .replace(
      /^(what if|what happens if|what would happen if|should|could|can|how about|suppose|imagine|if)\s+(i|we|you)?\s*/,
      "",
    )
    .replace(/[?!]+$/, "")
    // "₱2,500" is one number, and "without raising prices" changes nothing.
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/,?\s*\b(?:without|instead of)\s+(?:\w+ing\b[^,;]*|[$€£₱¥₹]?\d\S*(?:\s*(?:am|pm))?)/g, "");
  const goal =
    readGoal(original.toLowerCase(), b) ??
    (/\bor\b|\d\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*(?:%|percent)/.test(t) && !/\bfrom\b/.test(t) ? choices(t, b) : null);
  if (typeof goal === "string") return { ok: false, message: goal };
  if (goal) return { ok: false, message: FINDING[goal.find], goal };
  const refuse = cannotTest(t);
  if (refuse) return { ok: false, message: refuse };

  // "Everything except tea": read the first half, then spell out every product it still covers.
  // "But not if it rains" is a condition, not a product left out.
  const but = t.match(
    /^(.*?)\s*\b(?:except(?: for)?|apart from|excluding|other than|but not(?! (?:if|when|whenever|while|unless)\b)|not including)\b\s*(.*)$/,
  );
  if (but) {
    // "Everything except coffee goes up 5%" puts the change after the exception.
    const after = but[2]!.match(/^(.*?)\s+((?:goes?|going|up|down|by|should)\b.*)$/);
    const first = parseQuestion(but[1]!, b),
      main = first.ok || !after ? first : parseQuestion(`${but[1]} ${after[2]}`, b);
    const left = productsIn(first.ok || !after ? but[2]! : after[1]!, b).map((p) => p.id);
    if (!main.ok) return main;
    if (!left.length || !main.changes.every((c) => (c.type === "price" || c.type === "stock") && c.product === "all"))
      return { ok: false, message: NO.except };
    return {
      ...main,
      changes: main.changes.flatMap((c) =>
        b.products
          .filter((p) => !left.includes(p.id) && (c.type !== "stock" || p.dailyStock !== null))
          .map((p) => ({ ...c, product: p.id }) as Change),
      ),
    };
  }

  // A piece without its own verb belongs to the piece before it: "close Monday | and Tuesday".
  const clauses: string[] = [];
  // "Wash and style" is one product, not two pieces.
  const whole = b.products
    .map((p) => p.name.toLowerCase())
    .filter((n) => n.includes(" and "))
    .reduce((s, n) => s.replaceAll(n, n.replace(" and ", " & ")), t);
  const pieces = whole.split(/\s*;\s*/).flatMap((group, g) =>
    group
      .split(BREAK)
      .filter(
        (p) =>
          p &&
          !/^(?:and )?(?:what (?:happens|would happen|then)|see what happens|is (?:it|that) (?:worth it|a good idea)|(?:good|bad) idea|worth it|thoughts|any good)$/.test(
            p,
          ),
      )
      .map((p, i) => ({ p, item: g > 0 && i === 0 })),
  );
  for (const { p: piece, item } of pieces) {
    // Each item of a list is a change of its own.
    if (item && clauses.length && !isBackdrop(clauses.at(-1)!)) {
      clauses.push(piece);
      continue;
    }
    // "Bread up 40 cents, milk down 10 cents" is two changes, because each names a product and an amount.
    const own = productsIn(piece, b).length > 0 && /\d/.test(piece) && clauses.length > 0 && /\d/.test(clauses.at(-1)!);
    const follows =
      /^(?:so |or )?(?:make|bake|prepare|change|set|put) (?:them|it|that|half|twice)\b/.test(piece) &&
      productsIn(clauses.at(-1) ?? "", b).length > 0;
    // "A rival opens nearby and takes 20% of my customers" is one thing happening.
    const result =
      clauses.length > 0 &&
      (/^(?:(?:they|it|we|i) )?(?:(?:might|could|may|will|would|probably) )*(?:takes?|steals?|brings?|attracts?|los(?:e|es|ing)|costs?)\b.*\b(?:customers?|people|trade|business)\b/.test(
        piece,
      ) ||
        /^(?:they|which|who)\b/.test(piece));
    const prior = clauses.at(-1) ?? "";
    if (isBackdrop(prior)) {
      if (/[\d%]|\b(?:half price|two for one|more|extra|fewer|less|cheaper)\b/.test(piece) || VERB.test(piece))
        clauses.push(piece);
      else clauses[clauses.length - 1] += ` and ${piece}`;
      continue;
    }
    const starts =
      // "Snacks can go, and ready meals to 7.25."
      (/^stop selling\b/.test(prior) && productsIn(piece, b).length > 0 && /\d/.test(piece)) ||
      // "Priya is leaving, so 2 stylists only."
      new RegExp(`^(?:only |just )?${NUM} ${STAFF}(?: only)?$`).test(piece) ||
      // "Three on Saturdays, with everybody's pay going up to $15 an hour."
      /^(?:with )?(?:my |our |the |all |everybody's |everyone's |staff )*(?:pay|wages?)\b.*\d/.test(piece);
    if (clauses.length && starts) {
      clauses.push(piece);
      continue;
    }
    const joins =
      // "A new machine costs 2,400, and orders go out a quarter faster with it."
      (TOOL.test(prior) && !/\bfaster|quicker\b/.test(prior) && /\bfaster|quicker\b/.test(piece)) ||
      // "A delivery service has offered… It keeps 22%, and 12% of our sales would go that way."
      (DELIVERY.test(prior) &&
        /\d\s*(?:%|percent)/.test(piece) &&
        /\b(?:keeps?|takes?|commission|cut|fees?|orders?|sales)\b/.test(piece)) ||
      // "Students are 20% of my customers. What if they get 12% off?"
      (/%? of my (?:customers|clients|people|visitors)$/.test(prior) &&
        FOR_PEOPLE.test(prior) &&
        /\bthey\b/.test(piece)) ||
      (ONLY_TIME.test(prior) && /[\d%]|\bhalf price\b/.test(piece));
    if (joins) {
      clauses[clauses.length - 1] += ` and ${piece}`;
      continue;
    }
    // "Open at 6 on weekdays and 8 on Saturdays" is two sets of hours. The second borrows its verb from the first.
    const before = clauses.at(-1) ?? "";
    // "Happy hour 3 to 5, 20% off cake" names the time first and the discount second.
    if (
      /\bhappy hours?\b/.test(before) &&
      !/%|\bhalf price\b|\btwo for one\b/.test(before) &&
      /%|\bhalf price\b|\btwo for one\b/.test(piece)
    ) {
      clauses[clauses.length - 1] += ` ${piece}`;
      continue;
    }
    if (
      daysIn(piece).length &&
      /^(?:at |from |until |till )?\d/.test(piece) &&
      !/[%$€£₱¥₹]/.test(piece) &&
      daysIn(before).length &&
      /\d/.test(before) &&
      (/\b(open\w*|clos\w*|until|till|stay)\b/.test(before) || /\d\s*(?:am|pm)?\s*(?:to|-|–)\s*\d/.test(before))
    ) {
      const time = piece.replace(/^(?:at|from|until|till)\s+/, "");
      clauses.push(
        /\d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d/.test(time)
          ? `open from ${time}`
          : `${/\b(clos\w*|until|till|stay)\b/.test(before) ? "close at" : "open at"} ${time}`,
      );
      continue;
    }
    // "Raise wages to 16 and prices by 3%": the second subject borrows the verb.
    const verb = before.match(/^(?:rais|increas|lower|cut|reduc|drop)\w*\b/)?.[0];
    if (verb && /\d/.test(before) && /^(?:my |our |the |all )*(?:prices?|wages?|pay|rent)\b.*\d/.test(piece)) {
      clauses.push(`${verb} ${piece}`);
      continue;
    }
    // "3 baristas on weekdays and 2 on Saturday": the second count is about the same people.
    const crew = piece.match(
      new RegExp(`^(?:only |just )?(${NUM})\\s+(?:on |at )?(?=.*\\b(?:day|sun|mon|tue|wed|thu|fri|sat|week))`),
    );
    if (
      crew &&
      daysIn(piece).length &&
      daysIn(before).length &&
      new RegExp(`\\b${STAFF}\\b`).test(before) &&
      !/%|\bpric/.test(before)
    ) {
      clauses.push(`have ${crew[1]} staff on ${piece.slice(crew[0].length)}`);
      continue;
    }
    const hours = /\d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d/;
    if (daysIn(piece).length && daysIn(before).length && hours.test(piece) && hours.test(before)) {
      clauses.push(piece);
      continue;
    }
    if (clauses.length && (follows || result || (!own && !standsAlone(piece, before) && !VERB.test(piece))))
      clauses[clauses.length - 1] += ` and ${piece}`;
    else clauses.push(piece);
  }
  let changes: Change[] = [];
  let now = b;
  let last: Manner | null = null;
  let about: Product[] = [];
  let already: string | undefined;
  const missed: string[] = [];
  let topic: Weekday[] = [],
    assumed = false;
  for (let c of clauses) {
    if (isBackdrop(c) && clauses.length > 1) {
      topic = daysIn(c);
      continue;
    }
    if (topic.length && !daysIn(c).length) {
      // "That day" points back. Without it the day is a guess, so the owner is asked.
      assumed ||= !THAT_DAY.test(c);
      c = `${c.replace(THAT_DAY, "").trim()} on ${topic.map((d) => WEEKDAYS[d]).join(" and ")}`;
    }
    // "Bake fewer croissants and sell them for $3.80": "them" is what the previous piece was about.
    if (/\b(?:them|it|those)\b/.test(c) && !productsIn(c, now).length && about.length === 1)
      c = c.replace(/\b(?:them|it|those)\b/, about[0]!.name.toLowerCase());
    // "Raise the croissant to $4 and bake 20 more" means 20 more croissants.
    if (
      /\b(?:bak|mak|prepar|stock|order)\w*\b/.test(c) &&
      /\b(?:more|extra|fewer|less|twice|half|double)\b/.test(c) &&
      !productsIn(c, now).length &&
      about.length === 1
    )
      c += ` ${about[0]!.name.toLowerCase()}`;
    about = productsIn(c, now);
    const read = readClause(c, now, original, last);
    // Testing only half of what was asked would answer a different question, so one unclear part stops it all.
    if (typeof read === "string") return { ok: false, message: read };
    if ("already" in read) {
      already = read.already;
      continue;
    }
    const r = Array.isArray(read) ? read : read.changes;
    if (
      !r.length &&
      clauses.length > 1 &&
      !about.length &&
      /^(?:also |to |i |we )*(?:add|start|run|launch|offer|buy|give|get|advertise|move|paint|renovate|introduce|build|rent)\b/.test(
        c,
      )
    )
      return { ok: false, message: `Foreshop cannot test “${c}”. Leave that part out and ask again.` };
    if (!r.length && clauses.length > 1 && (about.length || /\d/.test(c))) missed.push(c);
    last = Array.isArray(read) ? null : read.manner;
    // "Open at 6 and close at 10" is one change to the hours, so the later clause replaces the earlier.
    const days = new Set(r.flatMap((x) => (x.type === "hours" ? x.days : [])));
    changes = changes.flatMap((x): Change[] =>
      x.type !== "hours"
        ? [x]
        : x.days.every((d) => days.has(d))
          ? []
          : [{ ...x, days: x.days.filter((d) => !days.has(d)) }],
    );
    changes.push(...r);
    now = applyChanges(b, changes);
  }
  if (!changes.length) return { ok: false, message: already ?? SCOPE };
  const checked = checkChanges(b, changes);
  if ("problem" in checked) return { ok: false, message: checked.problem };
  const guessed = checked.changes.some((c) => "guessed" in c && c.guessed);
  const note = missed.length
    ? `Foreshop did not understand “${missed.join("” or “")}”, so that part is left out.`
    : checked.changes.some((c) => c.type === "rent") && !saysHowOften(t)
      ? "This takes your amount as one for a month. If it is not, add “a week” or “a year” to the question."
      : already;
  return {
    ok: true,
    changes: checked.changes,
    sure:
      !guessed &&
      !assumed &&
      !missed.length &&
      leftOver(t, b, checked.changes).length + conditions(raw, b, checked.changes).length === 0,
    ...(note ? { note } : {}),
  };
}
