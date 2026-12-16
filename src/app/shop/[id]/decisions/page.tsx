import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Belief, Business, Outcome } from "@/engine";
import { verdictOf } from "@/insight";
import type { Usual } from "@/insight/doubts";
import { beliefText, checkReality } from "@/insight/reality";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { listDecisions, listPeople, shopFor } from "@/server/shops";
import { Decision, type DecisionView } from "@/ui/Decision";
import { Plain } from "@/ui/Plain";
import { SharedWith } from "@/ui/SharedWith";

/** What a normal week was when the decision was saved, so numbers typed in later can be checked for slips. */
const usualWeek = (b: Business, o: Outcome, saved: Date): Usual => ({
  customers: o.before.served,
  sales: o.before.revenue,
  openDays: b.open.filter(Boolean).length,
  change: {
    customers: 1 + o.servedChange.likely / Math.max(1, o.before.served),
    sales: 1 + o.revenueChange.likely / Math.max(1, o.before.revenue),
  },
  weeksSaved: Math.floor((Date.now() - saved.getTime()) / (7 * 864e5)),
});

export const metadata: Metadata = { title: "Decisions | Foreshop" };
export default async function Page({ params }: PageProps<"/shop/[id]/decisions">) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/shop/${id}/decisions`)}`);
  const d = await db();
  const found = await shopFor(d, user.id, id).catch(() => null);
  if (!found) notFound();
  const rows = await listDecisions(d, user.id, id),
    people = await listPeople(d, user.id, id);
  const owner = found.role === "owner";
  // Oldest first, because each check starts from what the earlier ones taught.
  const checks = new Map<string, ReturnType<typeof checkReality>>();
  let learned: Belief | null = null;
  for (const r of rows.toReversed())
    if (r.actual) {
      const c = checkReality(r.business, r.changes, r.outcome, r.actual, learned);
      checks.set(r.id, c);
      learned = c.belief ?? learned;
    }
  const views: DecisionView[] = rows.map((r) => ({
    id: r.id,
    question: r.question,
    headline: r.explanation.headline,
    chance: Math.round(r.outcome.chanceBetter * r.outcome.futures),
    futures: r.outcome.futures,
    currency: r.business.currency,
    verdict: verdictOf(r.outcome),
    when: r.createdAt.toISOString(),
    by: r.by,
    report: owner ? r.report : null,
    actual: r.actual,
    check: checks.get(r.id) ?? null,
    usual: usualWeek(r.business, r.outcome, r.createdAt),
  }));
  const checked = views.filter((v) => v.check),
    inside = checked.filter((v) => v.check!.inside).length;
  return (
    <Plain>
      <div className="split">
        <h1 className="wide-type">Decisions at {found.shop.name}</h1>
        <Link className="btn solid" href={`/shop/${id}`}>
          Open the shop
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="lead">
          Nothing saved yet. Open the shop, test a change, then save it here to see later whether the prediction came
          true.
        </p>
      ) : (
        <p className="lead">
          {checked.length === 0
            ? "Once you have tried one of these for real, enter what happened. Foreshop shows how close it was and adjusts to your customers."
            : checked.length === 1
              ? `The one prediction you have checked was ${inside ? "within" : "outside"} its expected range.`
              : `${inside} of the ${checked.length} predictions you have checked were within their expected range.`}
          {learned && ` ${beliefText(learned)}`}
        </p>
      )}
      <ul className="decisions">
        {views.map((v) => (
          <Decision key={v.id} d={v} owner={owner} />
        ))}
      </ul>
      <SharedWith shopId={id} people={people} me={user.id} owner={owner} />
    </Plain>
  );
}
