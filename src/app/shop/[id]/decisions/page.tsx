import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { checkReality, FIRST_BELIEF } from "@/insight/reality";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { listDecisions, listPeople, shopFor } from "@/server/shops";
import { Decision, type DecisionView } from "@/ui/Decision";
import { Plain } from "@/ui/Plain";
import { SharedWith } from "@/ui/SharedWith";

export const metadata: Metadata = { title: "Decisions | Foreshop" };
export default async function Page({ params }: PageProps<"/shop/[id]/decisions">) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/shop/${id}/decisions`)}`);
  const d = await db();
  const found = await shopFor(d, user.id, id).catch(() => null);
  if (!found) notFound();
  const rows = await listDecisions(d, user.id, id), people = await listPeople(d, user.id, id);
  const owner = found.role === "owner";
  const views: DecisionView[] = rows.map((r) => ({
    id: r.id, question: r.question, headline: r.explanation.headline, chance: Math.round(r.outcome.chanceBetter * r.outcome.futures), futures: r.outcome.futures, currency: r.business.currency,
    likely: r.outcome.profitChange.likely, when: r.createdAt.toISOString(), by: r.by, report: r.report, actual: r.actual,
    check: r.actual ? checkReality(r.business, r.changes, r.outcome, r.actual, null) : null,
  }));
  const checked = views.filter((v) => v.check), inside = checked.filter((v) => v.check!.inside).length;
  const belief = found.shop.priceBelief;
  return (
    <Plain>
      <div className="split"><h1 className="wide-type">Decisions at {found.shop.name}</h1><Link className="btn solid" href={`/shop/${id}`}>Open the shop</Link></div>
      {rows.length === 0 ? <p className="lead">Nothing saved yet. Open the shop, test a change, then save it here to see later whether the prediction came true.</p>
        : <p className="lead">{checked.length === 0 ? "Once you have tried one of these for real, enter what happened. Foreshop shows how close it was and adjusts to your customers."
          : checked.length === 1 ? `The one prediction you have checked was ${inside ? "within" : "outside"} its expected range.` : `${inside} of the ${checked.length} predictions you have checked were within their expected range.`}
          {belief && (belief.mean.toFixed(1) === FIRST_BELIEF.mean.toFixed(1) ? ` Your results support its starting assumption that a 1% price rise loses about ${belief.mean.toFixed(1)}% of customers.`
            : ` From your results, a 1% price rise loses about ${belief.mean.toFixed(1)}% of customers here. Foreshop first assumed ${FIRST_BELIEF.mean.toFixed(1)}%.`)}</p>}
      <ul className="decisions">{views.map((v) => <Decision key={v.id} d={v} owner={owner} />)}</ul>
      <SharedWith shopId={id} people={people} me={user.id} owner={owner} />
    </Plain>
  );
}
