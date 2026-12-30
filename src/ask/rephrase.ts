import type { Business } from "@/engine";
import { known } from "./sure";
import { daysIn, distance, NUM, num, productsIn, STAFF, stem } from "./words";

/**
 * Owners explain, abbreviate and change their mind halfway. This says the same thing in the words the rules
 * look for, and takes out what is only background: "We have two baristas; I'd like three on Saturdays".
 * Anything that could be a condition stays in, so the reader still notices it and asks.
 */

type Swap = [RegExp, string | ((...m: string[]) => string)];
const swaps = (t: string, list: Swap[]) =>
  list.reduce((s, [from, to]) => (typeof to === "string" ? s.replace(from, to) : s.replace(from, to)), t);

const SHORT: Swap[] = [
  [/\bw\/(?=\s|\d)\s*/g, "with "],
  [/\s&\s/g, " and "],
  [/\bn(?= veg)\b/g, "and"],
  [/\bppl\b/g, "people"],
  [/\b(?:abt|approx\.?|roughly)(?=\s|$)/g, "about"],
  [/\bhr(s?)\b/g, "hour$1"],
  [/\bwk(s?)\b/g, "week$1"],
  [/\bmth(s?)\b/g, "month$1"],
  [/\b(?:pls|plz)\b/g, "please"],
  [/(^|\s)'?til\b/g, "$1until"],
  [/(\d) the hour\b/g, "$1 an hour"],
  // Filipino particles and a closing "already" add politeness or emphasis, not meaning.
  [/\s+(?:po|pa rin|na lang|lang|naman|ba|nga|already)(?=\s*(?:[.,;?!]|$))/g, ""],
  [/(^|\s)'?em\b/g, "$1them"],
  [/\bthey'?re\b/g, "they are"],
  [/\bi'?d (?=like|want|need|have)/g, "i would "],
  [/\bi'?ll? (?=match|put|do|make|try|get|go|charge|drop|raise|cut|have)/g, "i will "],
  [/\boaps?\b/g, "seniors"],
  [/\bquid\b/g, "pound"],
  [/\s*\bo'?clock\b/g, ""],
];

const TEENS = "thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
  .split(" ")
  .map((w, i) => [w, 13 + i] as const);
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety"
  .split(" ")
  .map((w, i) => [w, 20 + i * 10] as const);
const TEEN = new Map<string, number>(TEENS),
  TEN = new Map<string, number>(TENS);
const ONES = "one|two|three|four|five|six|seven|eight|nine";
const SMALL = `(?:${ONES}|ten|eleven|twelve)`;
const COIN = "(?:dollars?|pounds?|euros?|pesos?|bucks?)";
const PART: Record<string, number> = { half: 50, third: 33, quarter: 25, fifth: 20, tenth: 10 };
const CROWD = "(?:customers?|clients?|people|visitors?|shoppers?|trade|business)";

/** "Three dollars ninety", "half past ten", "one in five of our customers". */
function numbers(t: string): string {
  return swaps(t, [
    [/\bper cent\b/g, "percent"],
    [
      new RegExp(`\\b(${[...TEN.keys()].join("|")})(?:[- ](${ONES}))?\\b`, "g"),
      (_, ten, one) => String(TEN.get(ten!)! + (one ? num(one) : 0)),
    ],
    [new RegExp(`\\b(${[...TEEN.keys()].join("|")})\\b`, "g"), (_, w) => String(TEEN.get(w!))],
    [new RegExp(`\\b(${SMALL})(?= (?:percent|${COIN}|cents?|pence)\\b)`, "g"), (_, w) => String(num(w))],
    [
      new RegExp(`\\b(\\d+|a|${SMALL}) hundred\\b(?: and (\\d+))?`, "g"),
      (_, n, more) => String((num(n) || 1) * 100 + Number(more ?? 0)),
    ],
    [
      new RegExp(`\\b(?:a|an|one|1) (extra )?${COIN} (\\d{2})\\b(?: cents| pence)?(?! ?(?:%|percent))`, "g"),
      "$1$$1.$2",
    ],
    [new RegExp(`\\bextra ${COIN} (\\d{2})\\b`, "g"), "extra $$1.$1"],
    [new RegExp(`\\b(\\d+) ${COIN}(?: and)? (\\d{2})\\b(?: cents| pence)?(?! ?(?:%|percent))`, "g"), "$$$1.$2"],
    [new RegExp(`\\b(\\d+(?:\\.\\d+)?) ${COIN}\\b`, "g"), "$$$1"],
    [
      new RegExp(`\\b(half|quarter) (past|to) (${SMALL}|\\d{1,2})\\b`, "g"),
      (_, part, way, h) => {
        const hour = num(h) - (way === "to" ? 1 : 0);
        return `${hour || 12}:${part === "half" ? "30" : way === "to" ? "45" : "15"}`;
      },
    ],
    [new RegExp(`\\b(${SMALL}|\\d{1,2}(?:[:.]\\d{2})?) in the morning\\b`, "g"), "$1 am"],
    [new RegExp(`\\b(${SMALL}|\\d{1,2}(?:[:.]\\d{2})?) (?:in the (?:afternoon|evening)|at night)\\b`, "g"), "$1 pm"],
    [/\b(?:one|1) and a half times (?:as|more)\s+(?:many|much)?/g, "50% more "],
    // "Up to four fifty" is a price, once the tens are figures.
    [
      new RegExp(
        `\\b(to|at|for|costs?|charge) (${SMALL}) (\\d{2})\\b(?! ?(?:%|percent|minutes?|hours?|people|customers|seats|tables|more|extra))`,
        "g",
      ),
      (_, to, n, c) => `${to} ${num(n)}.${c}`,
    ],
    // How big a group is, which is not how big the discount is.
    [
      new RegExp(
        `\\b(${SMALL}|\\d+) (?:in|out of) (?:every )?(${SMALL}|\\d+) (?:of )?(?:my |our |the |all )*(${CROWD})\\b`,
        "g",
      ),
      (_, n, of, who) => `${Math.round((num(n) / num(of)) * 100)}% of my ${who}`,
    ],
    [
      new RegExp(`\\b(?:(?:a|one) )?(half|third|quarter|fifth|tenth) (?:of )(?:my |our |the |all )*(${CROWD})\\b`, "g"),
      (_, part, who) => `${PART[part!]}% of my ${who}`,
    ],
    [
      new RegExp(`\\b(half|a third|a quarter|a fifth|a tenth) (?:my|our|the) (${CROWD})\\b`, "g"),
      (_, part, who) => `${PART[part!.replace("a ", "")]}% of my ${who}`,
    ],
    [
      new RegExp(`\\b(${SMALL}|\\d+) (${CROWD}) (?:in|out of) (?:every )?(${SMALL}|\\d+)\\b`, "g"),
      (_, n, who, of) => `${Math.round((num(n) / num(of)) * 100)}% of my ${who}`,
    ],
    [/\bmake up (?=\d+% of my)/g, "are "],
  ]);
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Corrects "croisants" and "wensday". Only words nobody knows, and only when one name is clearly the nearest. */
function spelling(t: string, b: Business): string {
  const names = [
    ...DAYS,
    ...b.products.flatMap((p) =>
      p.name
        .toLowerCase()
        .split(/[^a-zà-ÿ]+/)
        .filter((w) => w.length > 4),
    ),
  ];
  return t.replace(/[a-zà-ÿ]{6,}/g, (word) => {
    const w = stem(word);
    if (known(word) || names.some((n) => stem(n) === w)) return word;
    const near = [...new Set(names)]
      .map((n) => ({ n, d: distance(w, stem(n)) }))
      // Slips hardly ever hit the first letter, and "heard" is not a beard.
      .filter((x) => x.n[0] === w[0] && w.length > 5 && x.d <= (Math.min(w.length, x.n.length) >= 7 ? 2 : 1))
      .sort((x, y) => x.d - y.d);
    return near[0] && near[0].d !== near[1]?.d ? near[0].n : word;
  });
}

const MONTHS =
  /\b(?:january|february|march|april|june|july|august|september|october|november|december|summer|winter|spring|autumn)\b/;
const MONEY = String.raw`[$€£₱¥₹]?\s*\d+(?:\.\d+)?`;

/** One word of a day or a time. Written so that it can only match in one way, which keeps long questions fast. */
const WHEN = String.raw`(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|to|and|-|from|until|till|on|every|\d[\d:.]*(?:am|pm)?|am|pm)`;

/** Everyday verbs, and several ways of saying one thing. */
const SAYINGS: Swap[] = [
  // "Sales drop by 10%" is read as fewer customers. The reading is shown before it is tested.
  [
    /\b(?:(?:our|my|the) )?(?:sales|takings|revenue|turnover|trade|business) (?:drops?|dropped|falls?|fell|dips?|dipped|goes down|go down|went down|shrinks?|(?:is|are|was|were) down) (?:by )?(\d+(?:\.\d+)?%)/g,
    "we lose $1 of our customers",
  ],
  [
    /\blose (\d+(?:\.\d+)?%) of (?:our |my |the )?(?:sales|takings|revenue|turnover|trade|business)\b/g,
    "lose $1 of our customers",
  ],
  // Ending a product.
  [
    /\b(?:bin(?:ning)?|scrap(?:ping)?|ditch(?:ing)?|axe|axing|give up|giving up|get shot of)\s+(?=(?:the |my |our )?[a-z])/g,
    "stop selling ",
  ],
  [/\b(?:take|taking|took) (?:it|them) off the menu\b/g, "stop selling it"],
  [
    /^((?:the |my |our )?[a-z][a-z ]*?) (?:can|could|should|has to|have to|must) go(?=$|[.,;!?]| and\b)/,
    "stop selling $1",
  ],
  [
    /\b(?:retir(?:e|ing)|withdraw(?:ing)?|delist(?:ing)?|phas(?:e|ing) out)\s+(?=(?:the |my |our )?[a-z])/g,
    "stop selling ",
  ],
  [/\bno (?:more|longer) ((?:the |my |our )?[a-z][a-z ]{1,25}?) on (?:the|our) menu\b/g, "stop selling $1"],
  [/\s*\bfrom (?:our|the|my) (?:counter|menu|shelves|shelf|display|range)\b/g, ""],
  [/\s+(?:altogether|entirely|completely|for good)\b/g, ""],
  // Asking for the result is what every question does.
  [
    /^(?:so )?what (?:would|will|might|is|could) (?:be )?(?:the |its )?(?:likely |overall )?(?:effect|impact|result|consequence)s? (?:be )?(?:of|if)\s+/,
    "",
  ],
  [
    /^(?:(?:please|kindly|can you|could you)\s+)*(?:model|simulate|work out|calculate|estimate|quantify|show me|tell me)(?: (?:the|what) (?:effect|impact|result|difference)s?(?: (?:of|would be(?: of)?|if))?)?\s+/,
    "",
  ],
  [
    /[,.;]?\s*(?:(?:and|then|please)\s+)*(?:give|show|tell|send) me (?:the |its |a )?(?:p&l|p and l|profit(?: and loss)?|bottom[- ]line|net|financial|money|weekly|monthly|total)?\s*(?:impact|effect|result|position|picture|numbers|figures|change)s?\b[^.;?]*/g,
    "",
  ],
  [
    /\s*\b(?:and )?(?:then )?what (?:happens|would happen|will happen) (?:to|with) (?:the |my |our )?(?:money|profit|takings|income|bottom line|numbers)\b/g,
    "",
  ],
  [
    /\s*\b(?:what'?s|what is|what would be) (?:the )?(?:total |overall |net |combined )?(?:effect|impact|result|difference|outcome)s?\b[^.;]*/g,
    "",
  ],
  [
    /^how much (?:more |less )?(?:money )?(?:do |would |will |can |could )?(?:i|we) (?:win|earn|make|gain|lose|get)(?: more| less)?(?: money)? if\s+/,
    "",
  ],
  [/\s*\b(?:pay for|be worth) (?:themsel\w+|itself|himself|herself)\b/g, ""],
  [/\btrim(?:ming)? (?=[^.;]*%)/g, "lower "],
  [
    /\bextend(?:ing)? (?:my |our |the )?(?:own )?(?:closing|opening) (?:time|hours?) (?:to|until|till)\b/g,
    "stay open until",
  ],
  [/,\s*(?:seven|7) days a week\b/g, " every day"],
  [/\bwill (?:i|we) lose (?:people|customers|clients|business|trade|regulars)(?: if| when)\s+/g, ""],
  // What stays as it is.
  [
    /[,;]?\s*\b(?:and )?(?:i'?m|i am|we'?re|we are|i will|we will)? ?not (?:going to )?(?:put(?:ting)?|rais(?:e|ing)|chang(?:e|ing)|touch(?:ing)?) (?:the |my |our )?prices?(?: up)?\b/g,
    "",
  ],
  [
    /,?\s*\bif (?:our |the |my )?(?:selling )?prices? (?:is|are|stays?|remains?|kept) (?:the )?(?:same|unchanged)\b/g,
    "",
  ],
  [
    /,?\s*\b(?:with )?(?:the )?rest of the (?:schedule|week|rota|menu|prices?|hours|day)(?: (?:stays?|left|kept))? (?:untouched|unchanged|the same|as (?:it is|is|now))\b/g,
    "",
  ],
  [/,?\s*\b(?:on )?every day (?:we|i)(?: are|'re| operate| open| trade| work)(?: open)?\b/g, ""],
  [/,?\s*\b(?:(?:the )?same|unchanged|usual|normal) closing time\b/g, ""],
  [/\s*\b(?:both|all three|all) (?:together|at once|at the same time)\b(?: please)?/g, ""],
  [
    /,?\s*\b(?:starting|beginning|as of|effective)(?: from)? (?:this|next) (?:week|month)\b|,?\s*\b(?:starting|as of|from) (?:today|tomorrow|now)\b/g,
    "",
  ],
  // Lists start with a heading.
  [/^(?:proposed|proposal|plans?|ideas?|scenario|menu update|update|question)\b[^:;\d]{0,40}[:;]\s*/, ""],
  [new RegExp(`^(?:${SMALL}|\\d) (?:ideas|changes|things|options|plans)\\b[^:;]{0,40}[:;]\\s*`), ""],
  [
    /\b(?:every|each|all (?:the |our |my )?)(?:service|treatment|item|product)s?(?= (?:go(?:es)?|went|is|are|costs?|prices?|up|down)\b)/g,
    "everything",
  ],
  [/\b(?:finish(?:ing)?|pack(?:ing)? up|wrap(?:ping)? up) (?:at|by)\b/g, "close at"],
  [/\b(of|for) the same\b(?! (?:price|time|hours?|days?|amount|as|way))/g, "$1 them"],
  [
    /\b(?:work|open|trade)(?: also)? (?:on )?(?:the )?((?:mon|tues|wednes|thurs|fri|satur|sun)days?)(?: too| also| as well)?,?(?: with| on| at)? (?:the )?same (?:schedule|hours|times?)(?: (?:of|as) (?:always|usual|normal|the other days|now))?/g,
    "open on $1",
  ],
  [
    new RegExp(
      `\\b(?:for |from |between )?(?:the )?(${SMALL}|\\d{1,2}(?:[:.]\\d\\d)?)(?: ?(?:am|pm))?[- ]to[- ]clos(?:e|ing)(?: (?:daypart|slot|window|period))?\\b`,
      "g",
    ),
    "from $1 until closing",
  ],
  [/\bdaypart\b/g, "part of the day"],
  // Putting a price up or down.
  [
    /\b(?:stick|bung|whack|slap|chuck|shove|pop)(?:ing)?\s+(\d+(?:\.\d+)?\s*(?:%|percent)) (?:on|onto) (?:top of )?/g,
    "raise by $1 ",
  ],
  [/\b(\d+(?:\.\d+)?\s*(?:%|percent)) on top (?:for|of|on) /g, "raise by $1 "],
  [/\b(?:knock|shave|chop|lop)(?:ing)? (?:another )?(.{1,14}?) off (?:of )?/g, "lower by $1 "],
  [/\b(?:stick|bung|whack|slap|pop|shove)(?:ing)?\b/g, "put"],
  [/\b(?:chuck|throw|sling)(?:ing)? in\b/g, "add"],
  [
    /\b(\d+(?:\.\d+)?\s*(?:%|percent)) (?:above|over) (?:what (?:we|i) charge(?: now| today)?|(?:today|now|its|their|the) ?(?:normal |usual |current )?(?:prices?)?)/g,
    "$1 more",
  ],
  [
    /\b(\d+(?:\.\d+)?\s*(?:%|percent)) (?:below|under) (?:what (?:we|i) charge(?: now| today)?|(?:its|their|the) (?:normal |usual |current )?prices?)/g,
    "$1 off",
  ],
  // Only after a time of day, as in "until eleven". After a month it would be a short offer.
  [
    new RegExp(
      `(\\b(?:until|till|from|before|between) (?:${SMALL}|\\d{1,2}(?:[:.]\\d\\d)?|noon|opening)\\b.*?),?\\s*\\b(?:and )?(?:after that|afterwards|from then on|then)\\b[^.;]*\\b(?:normal|usual|full) price\\b[^.;]*`,
      "g",
    ),
    "$1",
  ],
  [/\b(?:marked|knocked|taken) down by\b/g, "reduced by"],
  [/\b(\d+(?:\.\d+)?\s*(?:%|percent)) taken off\b/g, "$1 off"],
  [/\b(?:pay|paid|paying) (\d+(?:\.\d+)?\s*(?:%|percent)) less\b/g, "get $1 off"],
  [/\b(?:the |a )?(?:second|2nd) one (?:at no extra (?:charge|cost)|free|for free|for nothing)\b/g, "two for one"],
  [/\b(?:two|2) for the price of (?:one|1)\b/g, "two for one"],
  [/\btwo for one\b(?:,? (?:in other words|that is|meaning|so),? two for one\b)+/g, "two for one"],
  // What goods, rent and customers do.
  [/\b(?:everything|anything|all) (?:that )?(?:i|we) buy in\b/g, "all my ingredients"],
  [
    /\b(?:charg(?:es|ed|ing)|bill(?:s|ed|ing)) (?:me|us) (\d+(?:\.\d+)?\s*(?:%|percent)) (more|less) for\b/g,
    "supplier costs go up $1 $2 for",
  ],
  [/\bsupplier costs go up (\S+(?: percent)?) less\b/g, "supplier costs go down $1"],
  [
    /\bcost(?:s|ing)? (?:me|us) (?:about |some |perhaps |probably )*(\d+(?:\.\d+)?\s*(?:%|percent)) of (?:my|our|the) (customers|trade|business|people)\b/g,
    "lose $1 of my $2",
  ],
  [/\boff (?:me|us)\b/g, ""],
  // People and days.
  [new RegExp(`\\b(${NUM}) of us(?: (?:on|in|here|working))?\\b`, "g"), "$1 staff"],
  [/\bmorning (?:people|person)\b/g, "early risers"],
  [
    /\b(?:swap|switch|trade) ((?:mon|tues|wednes|thurs|fri|satur|sun)days?) (?:for|with|to) ((?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b/g,
    "close $1 and open $2",
  ],
  [/\bclose (\w+) and open (\w+),? (?:so|meaning|i mean|that is),? (?=(?:shut|close)\b)/g, ""],
  [/\bdo (?=(?:on )?(?:mon|tue|wed|thu|fri|sat|sun)\w* .*\d)/g, "open "],
  // "Tuesday to Thursday 9 until 12 is always empty, so 20% off then."
  [
    new RegExp(
      `^(${WHEN}(?: ${WHEN})*) (?:is|are) (?:(?:always|usually|often|so|really|pretty) )*(?:empty|quiet|dead|slow|busy|full|rammed|packed),? (?:so )?(.*)$`,
    ),
    (_, when, what) => `${what!.replace(/ ?\bthen\b/, "")} ${when}`,
  ],
  // Purposes and results, which change nothing.
  [
    /,?\s*\b(?:in order )?to (?:make up for|pay for|cover|offset|answer|match) (?:it|that|this|the difference|the cost)\b/g,
    "",
  ],
  [/,?\s*\b(?:as a (?:result|consequence)|in return|because of (?:it|that|this)|for that reason)\b/g, ""],
  [/\bthan (?:we|i) do (?:now|today|at the moment)\b/g, ""],
  // What the owner hopes for, as long as it names no number.
  [
    /,?\s*\b(?:might|may|could|would|should) (?:well |just |hopefully )?(?:bring|tempt|persuade|attract|win|help|keep)\b[^.;,\d%]*(?=[.;?!]|$)/g,
    (all) => (daysIn(all!).length ? all! : ""),
  ],
  [/,\s*(?:pay|make up|be enough|cover|justify)\b[^.;,\d%]*(?=[.;?!]|$)/g, ""],
  [
    /,?\s*\b(?:am i|are we|will i|would i|do i|do we|would we|are they) (?:covered|ok|okay|better off|mad|crazy|losing|making|even|still)\b[^.;\d]*$/g,
    "",
  ],
  [/\b(open|work|trade) then\b(?: too| as well)?/g, "$1 that day"],
  // "Start at 10 not 9" and "at six rather than seven" repeat what is true now.
  [
    new RegExp(
      `,?\\s*\\b(?:rather than|instead of|not) (?:at |from )?(?:${MONEY}|${SMALL})(?:\\s*(?:am|pm))?(?:\\s*(?:to|until|till|-|–)\\s*(?:\\d+(?:[:.]\\d+)?|${SMALL})(?:\\s*(?:am|pm))?)?(?=$|[\\s,.;:!?])(?!\\s*(?:%|percent))`,
      "g",
    ),
    "",
  ],
];

/** "From Thursday, or rather from Friday" and "fifty cents, no, let us say thirty": the second one counts. */
function corrections(t: string): string {
  const day = "(?:mon|tues|wednes|thurs|fri|satur|sun)days?";
  let t2 = t.replace(new RegExp(`\\b${day},? (?:or rather|no|i mean|sorry),? (?:from |on )?(${day}),?`, "g"), "$1");
  const sum = String.raw`(?:[$€£₱¥₹]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:%|percent|cents?|pence|p\b|c\b))`;
  const sorry = String.raw`(?:(?:no|sorry|i mean|actually|wait|oops|scratch that)[,.!]?\s*)+(?:make (?:it|that) |say |rather |let'?s say )?`;
  // "Up 10%, no sorry, 8%" and "at 7 on weekdays. Actually no, make that 6:30".
  const clock = String.raw`\d{1,2}(?:[:.]\d\d)?(?:\s*(?:am|pm))?`;
  t2 = t2
    .replace(new RegExp(`(${sum})[,.;]?\\s*${sorry}(${sum})`, "g"), "$2")
    .replace(
      new RegExp(`\\b(at|to|until|from|by) (${clock})\\b([^.;]*?)[.;,]?\\s*\\b${sorry}(${clock})\\b`, "g"),
      "$1 $4$3",
    );
  const m = t2.match(
    new RegExp(
      `^(.*?)(${sum})(.*?)\\b(?:too (?:much|little|high|low)|on (?:reflection|second thoughts?)|no wait|scratch that)\\b.*?\\b(?:say|make (?:it|that)|rather|go for|try) (${sum})(.*)$`,
    ),
  );
  if (!m) return t2;
  // "But on reflection that is…" goes, the rest of the sentence stays.
  return `${m[1]}${m[4]}${m[3]!.replace(/[,;.]?\s*(?:but|and|though)?\s*(?:that (?:is|was|would be))?\s*$/, "").replace(/[,;.]\s*(?:but|though)\b.*$/, "")}${m[5]}`;
}

/** Hours named by when the shop opens and closes. */
function aroundOpening(t: string, b: Business): string {
  const open = b.open.filter((h) => h !== null);
  if (!open.length) return t;
  const last = Math.max(...open.map((h) => h.to)),
    first = Math.min(...open.map((h) => h.from));
  const clock = (h: number) =>
    `${Math.floor(h)}${h % 1 ? `:${String(Math.round((h % 1) * 60)).padStart(2, "0")}` : ""}`;
  return swaps(t, [
    [
      /\bfrom (?:opening(?: time)?|the time (?:we|i) open|when (?:we|i) open|the start of the day) (until|till|to)\b/g,
      "$1",
    ],
    // An offer needs both ends. Hours keep their own closing time, which can differ from day to day.
    [
      /\b(from [^,.;]{1,10}?) (?:until|till|to) (?:closing(?: time)?|(?:we|i) close|the end of the day)\b/g,
      (_, from) => (/%|\boff\b|\bhalf price\b|\btwo for one\b|\bdiscount/.test(t) ? `${from} to ${clock(last)}` : from),
    ],
    [
      new RegExp(
        `\\b(?:during |in |for )?the (last|first) (?:(${NUM}) )?hours?(?: before (?:we |i )?clos\\w*| of the day| after (?:we |i )?open\\w*)?\\b`,
        "g",
      ),
      (_, which, n) => {
        const long = n ? num(n) : 1;
        return which === "last"
          ? `from ${clock(last - long)} to ${clock(last)}`
          : `from ${clock(first)} to ${clock(first + long)}`;
      },
    ],
  ]);
}

/** "People keep asking for hot chocolate. It would sell for $4.60 and the ingredients come to $1.20." */
const newProduct = (t: string, b: Business) =>
  t
    .split(/(;\s*)/)
    .map((item) => oneProduct(item, b))
    .join("");
function oneProduct(t: string, b: Business): string {
  // Seasons, days and alternatives are conditions, and a product is on the menu always or never.
  if (
    MONTHS.test(t) ||
    daysIn(t).length ||
    /\b(?:or|only|until|unless|if|on top)\b|\d\s*(?:cents?|pence)?\s*extra\b|\bextra\s*[$€£₱¥₹]?\s*\d/.test(t)
  )
    return t;
  const name = (t.match(
    /\b(?:asks?|asking|asked|begging) (?:me |us )?for (?:a |an |some |more )?([a-zà-ÿ][a-zà-ÿ' -]{2,28}?)(?=[.,;]| which\b| that we\b)/,
  ) ??
    t.match(
      /\b(?:adding|add|introducing|introduce|start (?:doing|selling)|selling|sell) (?:a |an |some )?([a-zà-ÿ][a-zà-ÿ' -]{2,28}?)(?: po)?,/,
    ) ??
    t.match(
      /^([a-zà-ÿ][a-zà-ÿ' -]{2,28}?)(?: (?:by|at|on) the (?:till|counter|door))?,? (?:sold|selling|priced) (?:at|for)\b/,
    ) ??
    t.match(
      /^new(?: item| product| drink| dish| service)?:? ([a-zà-ÿ][a-zà-ÿ' -]{2,28}?),? (?=[$€£₱¥₹]?\d)/,
    ))?.[1]?.trim();
  if (!name || name.split(" ").length > 3 || productsIn(name, b).length) return t;
  // Each amount belongs to the words between the one before it and the next comma, full stop or "and".
  const text = t.slice(t.indexOf(name)),
    found = [...text.matchAll(/([$€£₱¥₹]?\s*)(\d+(?:\.\d+)?)(\s*(?:cents?|pence))?(?!\s*(?:%|percent|\d))/g)];
  const sums = found.map((m, i) => {
    const start = i ? found[i - 1]!.index + found[i - 1]![0].length : 0,
      end = m.index + m[0].length;
    const near =
      text
        .slice(start, m.index)
        .split(/[.,;]|\band\b/)
        .at(-1)! + text.slice(end).split(/[.,;\d]|\band\b/)[0]!;
    return {
      cost: /\bcosts?\b|\bingredients?\b|\bto make\b|\bof which\b|\bsupplier\b|\bgrower\b/.test(near),
      sum: m[3] ? String(Number(m[2]) / 100) : m[2]!,
    };
  });
  const price = sums.find((s) => !s.cost),
    cost = sums.find((s) => s.cost);
  return price && sums.length === (cost ? 2 : 1)
    ? `sell ${name} for ${price.sum}${cost ? ` costs me ${cost.sum}` : ""}`
    : t;
}

const NOW = /\b(?:today|currently|at present|at the moment|atm|right now|now)\b/;
const ASIDE =
  /^(?:(?:and|or|but|so) )?(?:how|would|will|does|do|did|is|are|can|could|what|am|do you|if they are right|worth|good idea|fair|okay|ok|right|thoughts|kindly|please|the resulting|(?:i|we) (?:can|could) (?:support|afford|manage|handle|carry|cope|survive))\b/;
/** Words that could carry a condition, so a sentence with one of them is never thrown away. */
const CONDITION =
  /\d|%|\b(?:only|when|whenever|unless|except|until|till|during|rain\w*|month|season|per|every|each|first|half|double|clos\w*|shut|open\w*|rais\w*|increas\w*|lower\w*|cut\w*|hir\w*|stop\w*|add\w*|sell\w*|free)\b/;

const GROUP = /\b(?:students|seniors|pensioners|children|kids|locals|members|regulars|tourists|families)\b/;
/** Takes out what asks for an opinion ("is it worth the money?") and what is already true ("we have two baristas"). */
function background(t: string, b: Business): string {
  const parts = t.split(/(?<=[.;:?!])\s+|(?<=,)\s+(?=(?:how|would|will|does|do|is|can|what)\b)/);
  const about = (s: string) => productsIn(s, b).length > 0 || daysIn(s).length > 0;
  const crew = new RegExp(`\\b(?:we|i)(?: only| already| currently)?(?:'ve| have)(?: got)? (${NUM}) ${STAFF}\\b`);
  const keep = parts.filter((s, i) => {
    const said = s.replace(/[.;:?!,]+$/, "");
    if (i > 0 && ASIDE.test(said) && !CONDITION.test(said) && !about(said) && said.split(" ").length < 22) return false;
    if (
      parts.length > 1 &&
      /\b(?:has|have)(?: not|n't| never) (?:had|been|raised|changed)\b/.test(said) &&
      !about(said)
    )
      return false;
    const n = num(said.match(crew)?.[1]);
    if (parts.length > 1 && n === b.staff.count && !/\bbut\b|\bwant|\blike\b|,/.test(said)) return false;
    return true;
  });
  return keep
    .map((s) => {
      // "Colour is 78 atm": the product stays the subject, the number is no request.
      if (keep.length < 2 && !s.includes(",")) return s;
      const [now, ...rest] = s.split(/,\s*/);
      const facts = (x: string) =>
        NOW.test(x) &&
        /\b(?:is|are|costs?|shut|close|open|have|charge|pay|sell)\b/.test(x) &&
        !/\b(?:want|would|should|will|going to|could|like|if|just|only|from now)\b/.test(x) &&
        (x.match(/\d+(?:\.\d+)?/g) ?? []).every((d) => trueNow(Number(d), b));
      return facts(now!) ? [subject(now!, b), ...rest].filter(Boolean).join(", ") : s;
    })
    .filter(Boolean)
    .join(" ");
}
/** Who or what a sentence was about, kept for the "it" and "them" that follow. */
const subject = (s: string, b: Business) =>
  [...productsIn(s, b).map((p) => p.name.toLowerCase()), ...(s.match(GROUP) ?? [])].join(" and ");
const trueNow = (n: number, b: Business) =>
  b.products.some((p) => Math.abs(p.price - n) < 0.005) ||
  n === b.staff.count ||
  n === b.seats ||
  n === b.staff.wagePerHour ||
  b.open.some((h) => h && [h.from, h.to, h.to - 12].includes(n));

/** Counts of people whose noun was said earlier: "two baristas are not enough, so a third on every shift". */
function people(t: string): string {
  const said = t.match(new RegExp(`\\b${STAFF}\\b`))?.[0];
  if (!said) return t;
  return swaps(t, [
    // "Let one cashier go and run with just one."
    [
      new RegExp(
        `\\b(?:run|manage|cope|make do|carry on|get by|work) with (?:just |only )?(${SMALL}|\\d+)(?=$|[.,;?!]| (?:and|on|every)\\b)`,
        "g",
      ),
      "have $1 staff",
    ],
    [new RegExp(`\\b(?:a|one) (?:second|third|fourth|fifth) (${STAFF})\\b`, "g"), "one more $1"],
    [
      /\ba (?:second|third|fourth|fifth)(?= on (?:every|each) shift\b| on (?:mon|tue|wed|thu|fri|sat|sun|week)| all week| every day)/g,
      "one more staff",
    ],
    [/\bon (?:every|each) shift\b/g, ""],
    [new RegExp(`\\b(${SMALL}|\\d+) would (?:do|be enough|be plenty)\\b`, "g"), "have $1 staff"],
    [
      new RegExp(
        `\\b(?:there (?:should|would|could) be|(?:i|we) (?:would like|want|need|'d like)) (${SMALL}|\\d+)(?=$|[.,;?]| on\\b)`,
        "g",
      ),
      "have $1 staff",
    ],
  ]);
}

/** "…since the end of the week fills up by itself" explains a plan. It stays in when it could limit it. */
const reasons = (t: string, b: Business) =>
  t.replace(/(?:,?\s*\b(?:since|because)|,\s*as) (?!of\b|many\b|much\b)([^.;,]*)(?=[.;,?!]|$)/g, (all, why: string) =>
    CONDITION.test(why) || daysIn(why).length || productsIn(why, b).length || /\bweather\b/.test(why) ? all : "",
  );

/** "Make the fresh bread 3.80" and "flat white: 5% cheaper" are about a product on the board. */
function onTheBoard(t: string, b: Business): string {
  return t
    .replace(
      /\b(?:make|making|have|put) (?:the |our |my )?([a-z][a-z ]{1,25}?) (?:at |to |for )?([$€£₱¥₹]?\d+\.\d{2})\b(?! ?(?:%|percent))/g,
      (all, name: string, price: string) => (productsIn(name, b).length ? `change ${name} to ${price}` : all),
    )
    .replace(/(^|[;.]\s*)([a-z][a-z ]{2,30}): (?=[$€£₱¥₹]?\d)/g, (all, start: string, name: string) =>
      productsIn(name, b).length ? `${start}${name} ` : all,
    );
}

/** "One of my three stylists is leaving… will we survive with only two?" asks about two on shift. */
const survive = (t: string) =>
  new RegExp(`\\b${STAFF}\\b`).test(t)
    ? t.replace(
        new RegExp(
          `\\b(?:will|would|can|could) (?:we|i) (?:survive|cope|manage|get by|make it|be ok(?:ay)?|be fine)(?: with| on)? (?:only |just )?(${NUM})\\b(?! ?(?:%|percent))`,
          "g",
        ),
        "have $1 staff",
      )
    : t;

/** "Haircut and beard trim … to $38 and $18": two products and two amounts, in the same order. */
function pairs(t: string, b: Business): string {
  const m = t.match(
    new RegExp(`^([^\\d]*?)\\b(?:to|at|become|be|cost)\\s+(${MONEY}) and (${MONEY})(?: respectively| each)?[.,;?!]*$`),
  );
  const two = m ? productsIn(m[1]!, b) : [];
  if (!m || two.length !== 2) return t;
  const at = (n: string) => m[1]!.indexOf(n.toLowerCase().split(" ")[0]!);
  const [a, z] = two.sort((x, y) => at(x.name) - at(y.name));
  return `${a!.name.toLowerCase()} to ${m[2]!.trim()} and ${z!.name.toLowerCase()} to ${m[3]!.trim()}`;
}

/** "Milk stays where it is, while everything else goes up" is everything except milk. */
function exceptions(t: string, b: Business): string {
  const m = t.match(/^(.*?)\b(?:(?:everything|anything|all the) (?:else|other \w+|rest)|the rest(?! of\b))\b(.*)$/);
  const stays = m?.[1]!.match(
    /^(.*?)\b(?:stays?|keep\w*|remain\w*|is left|be left|unchanged|the same|not touch\w*|leave)\b/,
  );
  const left = m && stays ? productsIn(m[1]!, b) : [];
  if (!m || !left.length) return t;
  return `everything except ${left.map((p) => p.name.toLowerCase()).join(" and ")}${m[2]!.replace(/^ on the (?:shelf|shelves|menu|list)/, "")}`;
}

/**
 * "Plan: - tea to 3.00 - croissant to 3.60" and "1. … 2. …" are lists of changes. The question box has one line,
 * so a pasted list may arrive without its line breaks.
 */
export function lists(text: string): string {
  let t = text.replace(/\r/g, "").replace(/\n\s*(?:[-*•–]|\d{1,2}[.)]|\(?[a-h][.)])\s+/gi, "; ");
  if ((t.match(/\s[-*•]\s+(?=[a-z])/gi) ?? []).length >= 2) t = t.replace(/\s+[-*•]\s+(?=[a-z])/gi, "; ");
  if (/(?:^|\s)1[.)]\s/.test(t) && /\s2[.)]\s/.test(t)) t = t.replace(/(?:^|\s)\d{1,2}[.)]\s+(?=[a-z])/gi, "; ");
  if (/\(a\)/i.test(t) && /\(b\)/i.test(t)) t = t.replace(/\s*\([a-h]\)\s*/gi, "; ");
  return t
    .replace(/\s*\n+\s*/g, "; ")
    .replace(/[:,]\s*;/g, ";")
    .replace(/^\s*;\s*/, "");
}

/** Short forms and number words, written out. */
export const spelledOut = (raw: string) => numbers(swaps(raw, SHORT));

export function rephrase(raw: string, b: Business): string {
  let t = spelling(swaps(raw, SHORT), b);
  t = corrections(numbers(t));
  t = newProduct(onTheBoard(t, b), b);
  t = survive(aroundOpening(swaps(t, SAYINGS), b));
  t = background(people(t), b);
  t = exceptions(reasons(t, b), b);
  // "Others charge 85, so I'll match them."
  t = t.replace(
    new RegExp(
      `\\b(?:(?:all )?the others?|everyone else|others|competitors?|rivals?)\\b[^.;]*?\\bcharg\\w* (${MONEY})\\b[^.;]*\\bmatch (?:them|it|that)\\b`,
    ),
    "change it to $1",
  );
  return pairs(t, b)
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .trim();
}
