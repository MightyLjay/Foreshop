import { staffOn, type Business, type Change } from "@/engine";
import { daysIn, NUM, num, productsIn, saysHowOften, STAFF, stem } from "./words";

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

/** Whether a word can be skipped without changing what is tested. */
export const harmless = (w: string) => HARMLESS.has(stem(w));
/** Whether the rules know what to do with a word, or know that it changes nothing. */
export const known = (w: string) => KNOWN.test(w) || HARMLESS.has(stem(w));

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

/** Equal up to rounding, which grows a little when a monthly amount is kept as a weekly one. */
const near = (a: number, b: number) => Math.abs(a - b) < Math.max(0.011, Math.abs(b) / 1000);
/** A clock time can be said as 3 or as 15. */
const clock = (h: number) => [h, h % 12, Math.floor(h), Math.floor(h % 12), ...(h === 24 ? [12] : [])];

/** Every number an owner could have said to mean this change: the new amount, the step, or the same thing in other units. */
function numbersFor(c: Change, b: Business): number[] {
  const p = "product" in c ? b.products.find((x) => x.id === c.product) : undefined;
  const steps = (now: number, then: number) => [then, Math.abs(then - now)];
  switch (c.type) {
    case "price":
    case "visitors":
    case "unitCost":
      return [Math.abs(c.percent)];
    case "speed":
      return [c.percent, 2];
    case "priceTo":
      // "From 2.80 to 3.20" also names the old price.
      return [...steps(p?.price ?? c.price, c.price), p?.price ?? c.price];
    case "hours":
      return [
        ...clock(c.from),
        ...clock(c.to),
        c.to - c.from,
        ...c.days.flatMap((d) => {
          const h = b.open[d];
          return h ? [Math.abs(c.from - h.from), Math.abs(c.to - h.to)].flatMap((x) => [x, x * 60]) : [];
        }),
        ...(c.days.length === 7 ? [7] : []),
        ...(c.from % 1 ? [(c.from % 1) * 60] : []),
        ...(c.to % 1 ? [(c.to % 1) * 60] : []),
      ];
    case "close":
    case "removeProduct":
      return [];
    case "staff":
      return [...steps(b.staff.count, c.count), Math.round(Math.abs(c.count / b.staff.count - 1) * 100)];
    case "staffOn":
      return c.days.flatMap((d) => steps(staffOn(b, d), c.count));
    case "seats":
      return steps(b.seats, c.count).flatMap((x) => [x, x / 2]);
    case "stock": {
      const made = p?.dailyStock ?? 0;
      return [
        Math.abs(c.percent),
        Math.round(made * (1 + c.percent / 100)),
        Math.round((made * Math.abs(c.percent)) / 100),
      ];
    }
    case "addProduct":
      return [c.price, c.unitCost, ...(c.name.match(/\d+/g) ?? []).map(Number)];
    case "offer": {
      const every = Math.round(100 / Math.abs(c.percent));
      return [
        Math.abs(c.percent),
        (c.share ?? 0) * 100,
        ...(c.from === undefined ? [] : clock(c.from)),
        ...(c.to === undefined ? [] : clock(c.to)),
        ...(c.group === "loyalty" ? [every, every - 1, 1] : []),
        ...(c.twoForOne ? [1, 2] : []),
        ...(p ? steps(p.price, p.price * (1 + c.percent / 100)) : []),
      ];
    }
    case "spend":
      return [c.amount, c.amount / 7, (c.amount * 52.14) / (c.per === "month" ? 1 : 12), c.amount * 52.14];
    case "wage":
      return [...steps(b.staff.wagePerHour, c.perHour), Math.abs(c.perHour / b.staff.wagePerHour - 1) * 100];
    case "rent": {
      const week = Math.abs(c.perWeek);
      return [week, week / 7, (week * 52.14) / 12, week * 52.14, (week / (b.fixedCostPerDay * 7)) * 100];
    }
    case "delivery":
      return [c.orders, c.fee];
    case "rival":
      return [Math.abs(c.price), c.walk, c.closes ?? 0, c.staff ?? 0];
  }
}

/**
 * Numbers, days and times in the question that the changes do not account for. This catches a
 * misreading whatever its cause: "one barista after 4 pm" read as a change for the whole day leaves
 * the 4 unexplained, so the owner is asked first.
 */
export function unexplained(t: string, b: Business, changes: Change[]): string[] {
  const could = changes.flatMap((c) => numbersFor(c, b));
  const said = [
    ...t.matchAll(
      new RegExp(
        String.raw`(?<![\w.:])(\d+)(?:[:.](\d+))?\s*(cents?\b|c\b|p\b|pence\b|st\b|nd\b|rd\b|th\b|hours?\b|minutes?\b)?|\b(${NUM})\s+(?=(?:more |extra |new |fewer |less )?(?:${STAFF}|seats?|tables?|chairs?|hours?)\b)`,
        "g",
      ),
    ),
  ];
  const numbers = said.filter((m) => {
    // "With 2 people on" may only repeat what is already true.
    const crew = new RegExp(`^\\s*${STAFF}\\b`).test(t.slice(m.index + m[0].length));
    if (crew && near(b.staff.count, num(m[4] ?? m[1]))) return false;
    if (m[4]) return !/^(?:an?|another)$/.test(m[4]) && !could.some((x) => near(x, num(m[4])));
    const whole = Number(m[1]),
      full = m[2] === undefined ? whole : Number(`${m[1]}.${m[2]}`);
    const meant = /^(?:c|p)/.test(m[3] ?? "")
      ? [full / 100]
      : m[2] === undefined
        ? [whole]
        : [full, whole + Number(m[2]) / 60];
    return !meant.some((v) => could.some((x) => near(x, v)));
  });
  // "Open all day, 24 hours, 7 days a week" says nothing a set of hours does not.
  const always = /\b24\s*(?:\/\s*7|hours?)\b|\b(?:7|seven) days\b/.test(t);
  const covered = new Set(changes.flatMap((c) => ("days" in c && c.days ? c.days : [])));
  const only = /\b(?:only|just)\b/.test(t) && changes.some((c) => c.type === "close");
  const closing = changes.some((c) => c.type === "close") || /\bclos\w*\b/.test(t);
  const days = always || only ? [] : daysIn(t).filter((d) => !covered.has(d) && !(closing && !b.open[d]));
  // "Open 8 to 8 every day" may or may not include the day the shop is closed now.
  const named = daysIn(t);
  const extra = changes.some((c) => c.type === "hours" && c.days.some((d) => !b.open[d] && !named.includes(d)));
  // A price three times higher or lower is more likely a misread number than a plan.
  const wild = changes.filter((c) => {
    const p = c.type === "priceTo" ? b.products.find((x) => x.id === c.product) : undefined;
    return c.type === "priceTo" && p && (c.price > p.price * 2.5 || c.price < p.price * 0.4);
  });
  return [
    ...(always ? [] : numbers.map((m) => m[0].trim())),
    ...days.map((d) => `day ${d}`),
    ...(extra ? ["every day"] : []),
    ...wild.map(() => "price"),
    ...(!saysHowOften(t) && changes.some((c) => c.type === "rent") ? ["how often"] : []),
  ];
}

const GROUPS =
  "(?:students?|seniors?|pensioners?|oaps?|children|kids|locals?|members?|regulars?|tourists?|families|nurses?|teachers?)";
/**
 * Conditions and exceptions, looked for in the owner's own words before any of them are reworded. Nothing here can
 * be tested in full, so the owner is always asked: "5% more, but only if the place next door closes".
 */
export function conditions(raw: string, b: Business, changes: Change[]): string[] {
  const grouped = changes.some((c) => c.type === "offer" && c.group),
    timed = changes.some((c) => c.type === "offer" && (c.from !== undefined || c.days));
  const said = (re: RegExp) => [...raw.matchAll(re)];
  const named = (text: string) => productsIn(text.split(/[,.;]|\b(?:and|but)\b/)[0]!, b).length > 0;
  const whole = new Set(changes.map((c) => c.type)).size;
  return [
    ...said(
      /\bonly (?:if|when|while|as long)\b|\bnot (?:if|when|whenever|while)\b|\bunless\b|\bprovided\b|\b(?:as|so) long as\b|\bdepend\w* on\b|\bin case\b/g,
    ),
    // Sales are read as customers, which is close but not the same, so the owner is asked.
    ...said(
      /\b(?:sales|takings|revenue|turnover|trade|business) (?:drops?|dropped|falls?|fell|dips?|dipped|goes down|go down|went down|shrinks?|(?:is|are|was|were) down)\b|\blose \S+ of (?:our |my |the )?(?:sales|takings|revenue|turnover|trade|business)\b/g,
    ),
    // "For the first 50 people" is a limit, and a test cannot count people out.
    ...said(
      new RegExp(
        `\\b(?:the )?first (?:\\d+|${NUM}) (?:people|customers|clients|visitors|shoppers|orders|cups)\\b`,
        "g",
      ),
    ),
    // "Back to the normal price after that" makes it an offer, and those need days or hours.
    ...(timed
      ? []
      : said(
          /\b(?:after (?:that|which)|afterwards|from then on|then|back to)\b[^.;]*\b(?:normal|usual|full|regular|old)\b/g,
        )),
    // "Students only" when nothing in the test is limited to students.
    ...(grouped
      ? []
      : said(
          new RegExp(`\\b(?:for|only|just)\\s+(?:(?:my|our|the|all|only)\\s+)*${GROUPS}\\b|\\b${GROUPS} only\\b`, "g"),
        )),
    // "Instead of croissants", "with any sandwich", "when they buy a coffee": a product that is not the one to change.
    ...(whole > 1
      ? []
      : said(
          /\b(?:instead of|rather than|not|with (?:any|every|each|a|an|their)|buy(?:s|ing)?|bought) ([^\d]{3,30})/g,
        ).filter((m) => named(m[1]!) && !changes.some((c) => c.type === "offer" && c.twoForOne))),
  ].map((m) => m[0]);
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
    ...unexplained(t, b, changes),
    ...t
      .split(/[^a-z0-9à-ÿ]+/)
      .filter((w) => w.length > 1 && !/^\d+(?:am|pm|st|nd|rd|th)?$/.test(w) && !known(w) && !names.has(stem(w))),
  ];
}
