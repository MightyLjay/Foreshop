import type { Business, Change } from "@/engine";
import { NUM, productsIn, STAFF, stem } from "./words";

/** Words that carry no condition of their own, so skipping them never changes what is tested. */
const HARMLESS = new Set(
  `a about across app big corner got mad plus round through actually again all also am an and another any are as at back be because been before behind being better both bring but by can could counter customers
day days did do does doing down during each either else enough ever every everything extra few for from get gets getting go goes going good great guess had has have having help her here hour hours how
i idea if im in instead into is it its just keep kind let lets like little look lot make makes making many may maybe me mean might more most much must my need needs new next no not now of off ok okay on
once one only onto or ought our out over own people per perhaps place please point possible prices price pricing probably put really right say see shall she shop should since so some somebody someone something
somewhat start started still stop store sure take takes taking team than that the their them then there these they thing things think thinking this those though time times to today together too try trying turn until up
us use used using usual very want wanted was way we week weeks well were what whats when where whether which while who whole why will with without work working works worth would yes yet you your`
    .split(/\s+/)
    .map(stem),
);

/** Words the rules look for. If one of these was used wrongly, the tests catch it, not this list. */
const KNOWN = new RegExp(
  String.raw`^(?:${STAFF}|${NUM}|rais\w*|increas\w*|bump\w*|hik\w*|high\w*|expensive|dearer|pricier|charg\w*|lift\w*|cut\w*|low\w*|reduc\w*|drop\w*|decreas\w*|discount\w*|cheap\w*|less|few\w*|slash\w*|sale|sell\w*|add\w*|offer\w*|introduc\w*|launch\w*|hir\w*|fir\w*|los\w*|remov\w*|open\w*|clos\w*|shut\w*|stay\w*|bak\w*|prepar\w*|stock\w*|order\w*|doubl\w*|tripl\w*|halv\w*|half|run\w*|employ\w*|serv\w*|get rid|rid|discontinu\w*|skip\w*|knock\w*|replac\w*|swap\w*|chang\w*|set|mov\w*|buy\w*|bought|cost\w*|spend\w*|pay\w*|paid|wage\w*|salar\w*|minimum|hourly|rent\w*|bill\w*|landlord|electricity|energy|heating|insurance|tax\w*|loan|internet|water|supplier\w*|ingredient\w*|wholesale|goods|happy|between|after|until|till|noon|midnight|am|pm|early|earlier|late|later|long\w*|short\w*|minute\w*|month\w*|year\w*|daily|weekly|monthly|sun\w*|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*|weekend\w*|weekday\w*|morning\w*|afternoon\w*|evening\w*|lunch\w*|student\w*|senior\w*|pensioner\w*|elderly|retired|kid\w*|child\w*|local\w*|member\w*|regular\w*|loyal\w*|tourist\w*|famil\w*|nurse\w*|teacher\w*|free|card\w*|stamp|punch|reward\w*|point\w*|program\w*|scheme\w*|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|quarter|percent\w*|cent\w*|pence|dollar\w*|euro\w*|pound\w*|peso\w*|buck\w*|menu|item\w*|product\w*|seat\w*|table\w*|chair\w*|stool\w*|machine\w*|equipment|oven\w*|kiosk\w*|till\w*|checkout\w*|self|fast\w*|quick\w*|speed\w*|twice|rival\w*|competit\w*|starbucks|supermarket|cafe|chain|nearby|door|street|rain\w*|storm\w*|snow\w*|weather|pour\w*|freezing|footfall|visitor\w*|client\w*|come|coming|ad|ads|advert\w*|marketing|instagram|facebook|google|tiktok|flyer\w*|leaflet\w*|poster\w*|campaign\w*|deliver\w*|uber|eats|doordash|grabfood|foodpanda|commission|fee\w*|shift|charge|nudge\w*|quit\w*|resign\w*|leav\w*|left|alone|myself|rise\w*|fall\w*|went|year\w*|everyone|coffee\w*|drink\w*|pastr\w*|manage|except|apart|excluding|other)$`,
);

/** Parts of the question that the changes say nothing about: a product, or a percentage. */
function dropped(t: string, b: Business, changes: Change[]): string[] {
  const about = new Set(changes.flatMap((c) => ("product" in c ? [c.product] : [])));
  const added = changes.flatMap((c) => (c.type === "addProduct" ? [c.name.toLowerCase()] : []));
  const products =
    about.has("all") || added.length
      ? []
      : productsIn(t, b).filter(
          (p) => !about.has(p.id) && !changes.some((c) => c.type === "spend" || c.type === "speed"),
        );
  const used = changes.flatMap((c) => [
    ...("percent" in c ? [Math.abs(c.percent)] : []),
    ...(c.type === "offer" && c.share ? [c.share * 100] : []),
    ...(c.type === "delivery" ? [c.orders, c.fee] : []),
  ]);
  const exact = changes.some(
    (c) => c.type === "wage" || c.type === "rent" || c.type === "staff" || c.type === "staffOn",
  );
  const shares = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)/g)].filter(
    (m) => !exact && !used.some((u) => Math.abs(u - Number(m[1])) < 0.6),
  );
  return [...products.map((p) => p.name.toLowerCase()), ...shares.map((m) => m[0])];
}

/** Words nothing in the reading explains. Any of them might be a condition that was missed. */
export function leftOver(t: string, b: Business, changes: Change[]): string[] {
  const names = new Set(
    [
      ...productsIn(t, b).map((p) => p.name),
      ...changes.flatMap((c) => (c.type === "addProduct" ? [c.name] : c.type === "spend" ? [c.on] : [])),
    ]
      .flatMap((n) => n.toLowerCase().split(/[^a-z0-9à-ÿ]+/))
      .filter(Boolean)
      .map(stem),
  );
  return [
    ...dropped(t, b, changes),
    ...t
      .split(/[^a-z0-9à-ÿ]+/)
      .filter(
        (w) =>
          w.length > 1 &&
          !/^\d+(?:am|pm|st|nd|rd|th)?$/.test(w) &&
          !KNOWN.test(w) &&
          !HARMLESS.has(stem(w)) &&
          !names.has(stem(w)),
      ),
  ];
}
