import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { readReport } from "@/server/shops";
import { Report } from "@/ui/Report";

export const metadata: Metadata = { title: "Walk-in report | Foreshop", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({ params }: PageProps<"/report/[token]">) {
  const r = await readReport(await db(), (await params).token);
  if (!r) notFound();
  return <Report shop={{ id: null, name: r.business.name, business: r.business, style: r.style, role: "viewer" }} question={r.question} changes={r.changes} known={{ outcome: r.outcome, explanation: r.explanation }} when={r.createdAt.toISOString()} />;
}
