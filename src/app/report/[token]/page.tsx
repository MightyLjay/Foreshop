import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { readReport } from "@/server/shops";
import { Report } from "@/ui/Report";

const PICTURE = {
  url: "/opengraph-image.jpg",
  width: 1200,
  height: 630,
  alt: "Two versions of the same shop side by side",
};

/** Says what was tested when somebody pastes the link into a chat. Search engines are asked to stay away. */
export async function generateMetadata({ params }: PageProps<"/report/[token]">): Promise<Metadata> {
  const r = await readReport(await db(), (await params).token);
  const title = r ? `${r.question} | Foreshop` : "Walk-in report | Foreshop";
  const description = r
    ? `${r.explanation.headline}. Walk in to see the day with and without this change.`
    : "This report is not available.";
  return {
    title,
    description,
    // Naming these replaces what the whole site uses, so the picture has to be named again too.
    openGraph: { type: "article", siteName: "Foreshop", title, description, images: [PICTURE] },
    twitter: { card: "summary_large_image", title, description, images: [PICTURE] },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function Page({ params }: PageProps<"/report/[token]">) {
  const r = await readReport(await db(), (await params).token);
  if (!r) notFound();
  return (
    <Report
      shop={{ id: null, name: r.business.name, business: r.business, style: r.style, role: "viewer" }}
      question={r.question}
      changes={r.changes}
      known={{ outcome: r.outcome, explanation: r.explanation }}
      when={r.createdAt.toISOString()}
    />
  );
}
