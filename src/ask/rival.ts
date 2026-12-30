import { closesAt } from "@/insight/levers";
import { UNDERCUT, type Business, type Change, type RivalNews } from "@/engine";
import { harmless } from "./sure";
import { clockTime, daysIn, distance, NUM, num, percentIn, productsIn, STAFF, TIME } from "./words";
import { readGoal } from "./wider";

/**
 * Finds the other shop in a question. "A café opens next door, 10% cheaper. What if I match them?" is about two
 * shops, so what is said about the rival is taken out here, and the rules for the owner's own plan read the rest.
 */
export interface Street {
  /** The rival, or the customers it takes when the owner says how many. */
  given: Change;
  /** What the owner would do in terms of the rival's prices, such as matching them. */
  follow: Change[];
  /** Everything else the owner would do, in their own words. */
  rest: string;
  sure: boolean;
  note?: string;
}

const any = (words: string) =>
  words
    .trim()
    .split(/\s*\n\s*|\s+\|\s+/)
    .join("|");

const SHOP = `(?:${any(`
  coffee ?shops? | coffee (?:house|bar|place|chain|stand|cart|spot)s? | caf[eé]s? | tea ?(?:room|house|shop|place)s? | shops? | stores?
  bakery | bakeries | bakers? | (?:hair|beauty|nail) ?(?:salon|studio|bar|place|shop)s? | salons? | studios? | barber ?shops? | barbers? | hairdressers?
  super ?markets? | mini ?marts? | mini ?markets? | convenience stores? | corner shops? | grocery (?:store|shop|place)s? | grocer(?:y|ies|s)?
  restaurants? | diners? | delis? | bistros? | places? | chains? | joints? | spots? | sari-?sari(?: stores?)? | food trucks? | stalls? | franchises?
`)})`;
const FOLK = "(?:guys?|people|lot|ones?|folks?|crowd|neighbou?rs?|lads|shop owner)";
const FOOD_BRANDS =
  "starbucks|costa|greggs|pret(?: a manger)?|caff[eè] nero|nero|tim hortons|dunkin\\w*|mcdonald'?s|jollibee|gail'?s|blank street|luckin";
const GOODS_BRANDS =
  "7-?eleven|aldi|lidl|tesco|walmart|asda|sainsbury'?s|morrisons|co-?op|puregold|alfamart|ministop|familymart|carrefour|mercadona|spar|kroger|trader joe'?s|whole foods|costco|dali";
const HAIR_BRANDS = "toni (?:and|&) guy|supercuts|great clips";
const BRAND = `(?:${FOOD_BRANDS}|${GOODS_BRANDS}|${HAIR_BRANDS})(?: (?:express|local|extra|metro|coffee|donuts))?`;
const RIVAL = "(?:rivals?|competitors?|competition|competing)";
const SMALL_NUMBER = `(?:${NUM}|few|couple(?: of)?|several)`;
const HERE =
  "(?:me|us|here|mine|ours|(?:my|our) (?:own )?(?:shop|place|caf[eé]|salon|store|premises|site|location|door|front door|counter|business|building|bakery))";
const ROAD = "(?:street|road|way|lane|avenue|block|high street|main street|corner|hill|square|parade|strip)";
/** Where the other shop is. */
const PLACE = `(?:${any(`
  (?:right |just |directly |literally )?next[- ]door(?: to ${HERE})? | (?:right )?next to ${HERE} | (?:right )?beside ${HERE} | in the same (?:building|mall|row)
  (?:just |about )?(?:a )?${SMALL_NUMBER} (?:doors?|shops?|units?) (?:down|up|away|along|over)(?: from ${HERE})?
  (?:right |just |directly )?(?:across|over) (?:the|our|my) ${ROAD}(?: from ${HERE})? | (?:right |just |directly )?across from ${HERE} | (?:right |just |directly )?opposite(?: (?:${HERE}|side(?: of the ${ROAD})?))? | across the way | facing ${HERE}
  (?:just |right )?(?:further )?(?:down|up|along|on|in|to) (?:the|our|my|this|the same|same) (?:same )?${ROAD}
  (?:just |about |only |like )?(?:an? |the )?${SMALL_NUMBER}?[- ]?(?:min(?:ute)?s?)'?(?:[- ]walk)?(?: (?:away|from ${HERE}|down the ${ROAD}|up the ${ROAD}|walk))+
  (?:just |about |only |like )?(?:an? |the )?${SMALL_NUMBER}?[- ]?(?:metres?|meters?|yards?|kilomet(?:re|er)s?|km|m|miles?|blocks?|streets?) (?:away|over|down|up|further|from ${HERE})(?: from ${HERE})?
  (?:just )?(?:round|around|on|at) the corner(?: from ${HERE})? | near ?by | close ?by | (?:very |really |quite )?(?:near(?: to)?|close to) ${HERE} | round here | around here | in the area | in (?:our|my) area
  in (?:the|my|our|this) (?:neighbou?rhood|village|town) | (?:across|the other side of) town
`)})`;
/** Finds every match that starts at the start of a word. */
const next = (re: string) => new RegExp(`(?<![a-zà-ÿ])(?:${re})`, "g");

const OPENS =
  /\b(?:open(?:s|ed|ing)?\b(?: up)?(?!\s+(?:until|till|til|from \d|at \d|late\b|later|longer|earl|on (?:sun|mon|tue|wed|thu|fri|sat|week)|sundays?|mondays?|every|all (?:day|night|week)|\d+(?![\d.]*[- ]?(?:min|m\b|met|yard|km|mile|block|door|street|shop))|hours?|seven|for (?:longer|breakfast|lunch|dinner)|to (?:\d|midnight)))|mov(?:e|es|ed|ing) (?:in(?:to)?|here)\b|set(?:s|ting)? up|start(?:s|ed|ing) up|signed (?:a|the) lease|signed for|coming(?: soon| here| to town)?|(?:is|are) about to come|comes? (?:to|along)|arriv\w*|appear\w*|pop(?:s|ped|ping)? up|launch\w*|(?:start|begin|began|begun)\w* (?:\w+ )?(?:business|trad\w*)|start\w* (?:his|her|their|its|an?)\b|starts? (?:in|on|next|this|soon)\b|on (?:its|the|their) way|(?:our|my) new neighbou?r|turn(?:s|ed|ing) up|(?:rented|let|leased|sold)(?: out)? (?:the |that )(?:\w+ ){0,5}?to(?= an?\b)|tak(?:es|ing|en) over the (?:empty |old )?(?:unit|shop|space|lease)|commenc\w*|turn(?:s|ed|ing)? (?:\w+ ){0,3}?into|becom(?:es|ing)|(?:been |be |is )(?:let|rented|leased|sold) to)/;
const HOURS_OPEN = /\b(?:stay\w*|open\w*|clos\w*|trad\w*|shut\w*|until|till|til)\b/;
const GONE =
  /\b(?:clos(?:es|ed|ing|e)(?: down| up| for good| permanently)?|shut(?:s|ting)?(?: down| up)?|(?:goes|went|going|go) (?:bust|under|out of business)|(?:leaves|leaving|moves? out|moved out|moving out|moves? away|moved away))\b(?!\s*(?:at|by|earlier|later|early|late|on|every|\d))/;
const CHEAP =
  /\b(?:cheap\w*|less|lower\w*|below|under|undercut\w*|cut\w*|drop\w*|slash\w*|reduc\w*|discount\w*|off|down|decreas\w*|knock\w*|sale|shav\w*|trim\w*|minus|price war)\b/;
const DEAR = /\b(?:dearer|more|expensive|higher|above|over|rais\w*|increas\w*|hik\w*|up|pricier|put\w*|bump\w*)\b/;
/** The rival does something new to its prices, instead of simply being cheaper. */
const MOVES =
  /\b(?:cut(?:s|ting)?|drop(?:s|ped|ping)?|lower(?:s|ed|ing)?|slash\w*|reduc\w*|rais\w*|increas\w*|hik\w*|bump\w*|knock\w*|put(?:s|ting)?|(?:go(?:es|ing)?|went) (?:\w+ )?(?:up|down|\d+)|price war|decreas\w*|discount(?:s|ed|ing)|(?:start|begin|began)\w* (?:to )?(?:undercut\w*|charg\w*|sell\w*|offer\w*)|(?:runs?|running|has|having|does|doing|offers?|offering) (?:a )?(?:\d+(?:\.\d+)?\s*(?:%|percent) (?:off|discount|sale)|sale))\b/;
const SAME =
  /\b(?:(?:the )?(?:exact(?:ly)? )?same (?:(?:prices?|pricing)(?: (?:as|like) (?:me|us|mine|ours))?|as (?:me|us|mine|ours|what we)|money|amount|price point|price level|menu and prices?)|(?:charg|cost|pric)\w* (?:exactly |about |roughly )?the same|(?:similar|equal|identical|comparable) (?:prices?|pricing)|(?:prices? |pricing )?(?:equal|identical|in line|on (?:a )?par|level|similar) (?:to|with) (?:me|us|mine|ours|my|our)\b(?: prices?)?|match\w* (?:my|our|us|me)\b(?: prices?)?|(?:price )?parity(?: pricing)?|(?:not|no|isn'?t|aren'?t)(?: any)? cheaper)\b/;
/** The owner says how the rival will answer. That is for the simulator to find out. */
const REACTS =
  /\b(?:match\w*|respond\w*|react\w*|follow\w*|cop(?:y|ies|ied|ying)|retaliat\w*|answer\w*|do(?:es)? (?:the same|it too|likewise)|fight\w* back|undercut\w* (?:me|us)(?: back| again| too)?|undercut\w*)\b/;
const MAYBE = /\b(?:if|suppose|supposing|imagine|say|assuming|when|could|might|were to|would)\b/;
const CONDITION =
  /\b(?:only (?:if|when|while|as long)|unless|provided|as long as|so long as|in case|depend\w*|until (?:the|they|it|that)|except (?:if|when))\b/;
const CROWD =
  "(?:customers?|clients?|people|visitors?|shoppers?|trade|business|regulars?|footfall|sales|takings|revenue|guests?)";
const PERCENT = String.raw`(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pct)`;
const SHARE = [
  new RegExp(
    `\\b(?:tak|steal|stol|los|cost|nick|pinch|poach|grab|eat|pull|draw|win|snatch|lur|keep)\\w*\\b[^.;?!]*?${PERCENT}\\s*(?:of )?(?:all |of )*(?:my |our |the )?(?:\\w+ )?${CROWD}`,
  ),
  new RegExp(
    `${PERCENT}\\s*of (?:all |of )*(?:my |our |the )?(?:\\w+ )?${CROWD}\\b[^.;?!]*\\b(?:go|went|leave|left|switch|move|lost|gone|walk|defect)\\w*`,
  ),
];

/** The owner's own actions. Without one of these, or a number, a piece of the question is only a comment. */
const ACTS =
  /\b(?:rais\w*|increas\w*|cut(?:ting|s)?|lower\w*|reduc\w*|drop\w*|discount\w*|slash\w*|knock\w*|bump\w*|hir(?:e|ing)|fir(?:e|ing)|let(?:ting)? (?:\w+ ){0,3}?go|tak(?:e|ing) on|get(?:ting)? (?:rid|another)|add(?:ing)?|open(?:ing)?|clos(?:e|ing)|stay(?:ing)? open|extend\w*|sell(?:ing)?|stop(?:ping)?|offer(?:ing)?|introduc\w*|launch\w*|match\w*|undercut\w*|beat(?:ing)?|charg(?:e|ing)|bak(?:e|ing)|put(?:ting)? (?:up|down|on|my|our|the|all|every\w*|prices?)|bring(?:ing)? (?:down|up|my|our|prices?)|go(?:ing)? (?:lower|below|under|cheaper)|cheaper|dearer|more expensive|happy hour|loyalty|advertis\w*|spend\w*|pay (?:more|less|staff|the)|price[- ]match\w*|do the same|follow (?:suit|them))\b/;
/** "Take on a third barista", "down to one cashier". */
const CREW = new RegExp(
  `\\b(?:one|an?|another|second|third|fourth|extra|more|fewer|less|just|only)\\b[^.;?!]*\\b(?!people|persons?|hands?)${STAFF}\\b|\\b${STAFF} (?:more|fewer|less)\\b|\\bwith (?:just |only )?one\\b|\\bon my own\\b`,
);
const COUNTS = /\d|%|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/;
const SETTLED =
  /\b(?:do(?:ing)? nothing(?: about it)?|sit(?:ting)? tight|(?:don'?t|do not|didn'?t|not) (?:react\w*|respond\w*|chang\w*(?: (?:anything|a thing|my prices|our prices))?|do anything|match\w*(?: them| it)?|budge)|(?:keep|keeping|hold|holding|leav(?:e|ing)) (?:my|our|the|all|all my|all our|everything) ?(?:own |current )?(?:prices?|pricing|nerve|menu)?(?: (?:the same|as (?:they|it) (?:are|is)|as is|where they are|unchanged|steady|alone))?|stay(?:ing)? (?:the same|put|as (?:we|i) (?:are|am))|change nothing|ignore (?:it|them)|carry on as (?:normal|usual|before|we are|i am))\b/;
const THEM =
  "(?:them|it|that|theirs?|their (?:new )?(?:prices?|pricing|offer|discount)|those prices?|his|its prices?|the prices?|him|her|this)";

/** Words that may stand before the rival without meaning anything of their own. */
const LEADS = new Set(
  `so and but ok okay well hi hey hello please help now today apparently basically also then say suppose supposing imagine assume assuming let's lets what what's whats if when once because since how about happens happen happened would will could should might may to us me the that there there's theres is are was be being been i we we've i've we're i'm im have has had having got hear heard hearing see saw seen seeing notice noticed just think thinking know knowing find found out read told worried worry worrying scared fear afraid rumour rumours rumor rumors it says word looks look like turns seems facing wind of by my our a an some another one new this week month year still really quick question scenario model simulate test effect impact result on for in with against after as compete competing deal dealing thanks guess guessing sounds oh no ugh great news bad sad gutted seeing any chance do does did you anyone landlord mate friend friends customer customers someone somebody saying`.split(
    /\s+/,
  ),
);

/** Words that say nothing about the other shop. Any word that is not here or in a rule makes Foreshop ask first. */
const FILLER = new Set([
  ...[...LEADS].filter((w) => !/^(?:week|month|year|this|customers?|one|test|effect|impact|result)$/.test(w)),
  ..."them their they than you your she he her his only very much bit little too it's they're they've she's he's gonna going each both ll ve re ours mine at all already more starts started begun entire whole list level made operates lol ffs overnight minus war next bookings".split(
    " ",
  ),
]);

/** Other ways of saying where a shop is. */
const placed = (t: string) =>
  t
    .replace(/\btoni and guy\b/g, "toni & guy")
    .replace(/\b(?:on )?(?:the )?other side of (?:the |our |my )?(street|road)\b/g, "across the $1")
    .replace(
      new RegExp(
        `\\b(${SMALL_NUMBER}|half an?)[- ]?min(?:ute)?s?['’]?(?=\\s)(?:\\s+(?:on foot|by foot|walk(?:ing)?|away|from ${HERE}|down the ${ROAD}|up the ${ROAD}))+(?![a-z])`,
        "g",
      ),
      "$1 minutes away",
    );
const ONLY_PLACE = new RegExp(`^(?:(?:it's|its|and|is|just|only|about|literally|right)\\s+)*${PLACE}$`);

const fixTypos = (t: string) => {
  const right =
    "competitor competitors competition undercuts undercut undercutting starbucks opening supermarket nearby cheaper opposite".split(
      " ",
    );
  return t
    .replace(/\bn(?:e)?xt\s?d(?:o{1,2}r|oor|r)\b|\bnextdoor\b/g, "next door")
    .replace(/\bacros\b/g, "across")
    .replace(/\boposite\b/g, "opposite")
    .replace(/\b(?:cofee|coffe|cofffee)\b/g, "coffee")
    .replace(/[a-z]{6,}/g, (w) => {
      if (right.includes(w) || harmless(w)) return w;
      const near = right
        .map((r) => ({ r, d: distance(w, r) }))
        .filter((x) => x.r[0] === w[0] && x.d <= (w.length > 8 ? 2 : 1));
      return near.sort((x, y) => x.d - y.d)[0]?.r ?? w;
    });
};

type Field = "food" | "goods" | "hair";
const FIELD: Record<string, Field> = {
  cafe: "food",
  bakery: "food",
  burger: "food",
  icecream: "food",
  bubbletea: "food",
  bar: "food",
  sarisari: "goods",
  grocery: "goods",
  salon: "hair",
  barber: "hair",
};
const WORDS: [Field, RegExp][] = [
  ["hair", new RegExp(`\\b(?:(?:hair|beauty|nail) ?)?(?:salons?|barber\\w*|hairdressers?|${HAIR_BRANDS})\\b`)],
  [
    "goods",
    new RegExp(
      `\\b(?:super ?markets?|mini ?ma(?:rt|rket)s?|convenience stores?|corner shops?|grocer\\w*|sari-?sari\\w*|${GOODS_BRANDS})\\b`,
    ),
  ],
  [
    "food",
    new RegExp(
      `\\b(?:coffee|caf[eé]s?|tea ?(?:room|house|shop)s?|baker\\w*|restaurants?|diners?|delis?|bistros?|food trucks?|${FOOD_BRANDS})\\b`,
    ),
  ],
];
/** The word for a shop that sells something else than this one, or null when it is a real rival. */
function otherTrade(who: string, b: Business): string | null {
  const own = FIELD[b.kind];
  const said = WORDS.map(([field, re]) => ({ field, word: who.match(re)?.[0] })).filter((x) => x.word);
  return own && said.length && !said.some((x) => x.field === own) ? said[0]!.word! : null;
}

const ART = "(?:(?:an?|the|my|our|another|some|that|this|one of (?:the|my|our)|one|these|those|any|every)\\s+)";
const NOT_ADJ =
  "(?!(?:to|and|or|if|is|are|an?|just|set\\w*|up|ha(?:ve|s|d)|get\\w*|got|about|when|where|that|this|some|another|rent\\w*|let|turn\\w*|start\\w*|launch\\w*|signed|his|her|their|its|in|on|at|with|by|for|of|off|than|cut|raise|lower|drop|my|our|the|i|we|open\\w*|it|they|he|she|shop|store|place|caf[eé]|salon|next|across|down)\\b)";
const ADJ = `(?:${NOT_ADJ}[a-z'&é-]+\\s+){0,4}?`;
const SAID = "(?:'s)?";
/** Each way of naming another shop. The ones marked `weak` need more: where it is, or that it opens. */
const NAMES: { re: RegExp; weak?: "place" | "many" }[] = [
  { re: next(`${ART}?${ADJ}\\b${RIVAL}\\b(?:\\s+${SHOP})?${SAID}(?:\\s+${PLACE})?`), weak: "many" },
  {
    re: next(
      `${ART}?(?:(?:new|big|massive|huge|giant|bloody|damn|flipping|brand new|local)\\s+){0,2}\\b${BRAND}(?![a-z])${SAID}(?:\\s+${SHOP})?(?:\\s+${PLACE})?`,
    ),
  },
  {
    re: next(
      `${ART}?${ADJ}\\b(?:${SHOP}|${FOLK})${SAID}\\s+(?:(?:that'?s|that is|which is|who are|just|right|directly|already|located|called \\w+)\\s+){0,2}${PLACE}`,
    ),
  },
  { re: next(`(?:${ART}|\\b(?:new|brand new|big|rival)\\s+|^)${ADJ}\\b${SHOP}`), weak: "place" },
  {
    re: next(
      `\\b(?:(?<=\\b(?:than|as|match|matching|beat|beating|undercut|undercutting|below|above|under|by|like|with)\\s)next door${SAID}|next door(?:'s|(?=\\s+(?:is|are|has|have|had|just|now|sells?|charg|undercut|cuts?|drops?|dropped|lower|rais|opens?|stays?|start|keep|slash|puts?|goes|went|will|would|offers?|does|do|gets?|both)\\w*\\b)))`,
    ),
  },
];
const PLACED = new RegExp(`\\b${PLACE}(?![a-z])`);
const OWN_SHOP = new RegExp(`^(?:my|our|the|this)\\s+(?:own\\s+|little\\s+|small\\s+)?${SHOP}$`);

const LET_TO = /\b(?:rented|let|leased|sold|start\w*|set(?:ting)? up|open\w*)\b/;

/** Where a piece of the question names another shop. `seen` is true once it has been introduced. */
function nameIn(p: string, seen: boolean): { from: number; to: number; text: string } | null {
  let best: { from: number; to: number; text: string } | null = null;
  for (const { re, weak } of NAMES) {
    for (const m of p.matchAll(re)) {
      const text = m[0].trim(),
        from = m.index + m[0].indexOf(text),
        to = from + text.length,
        after = p.slice(to);
      if (weak === "place") {
        if (OWN_SHOP.test(text) && !(seen && /^the /.test(text))) continue;
        if (/^(?:my|our)\b/.test(text)) continue;
        const indefinite = /^(?:an?|another|some|one|new|brand|big)\b/.test(text);
        const told = OPENS.test(after) ? indefinite || PLACED.test(after) : indefinite && LET_TO.test(p.slice(0, from)),
          there = PLACED.test(after) && (indefinite || /^the (?:new|other)\b/.test(text));
        const other =
          /^the (?:new|other)\b/.test(text) &&
          /\b(?:tak\w*|steal\w*|charg\w*|undercut\w*|cheaper|dearer|less than|same prices?)\b/.test(after);
        if (!told && !there && !other && !(seen && /^(?:the|that|this)\b/.test(text))) continue;
      }
      if (weak === "many" && /\b(?:competition|competitors|rivals)$/.test(text) && !PLACED.test(p)) {
        const said = new RegExp(`${PERCENT}|\\bcheaper\\b|\\bundercut\\w* (?:me|us)\\b`).test(after);
        if (!said && !OPENS.test(after)) continue;
      }
      if (!best || from < best.from || (from === best.from && to > best.to)) best = { from, to, text };
    }
  }
  return best;
}

const CUT =
  /(\s*(?:[;?!]|\.(?!\d))+\s*|\s*,\s*(?:and |but |so |then |while |because |since |if |when )?|\s+(?:-|–|—)\s+|\s+(?:and|but|so(?! (?:that|much|many|far|long))|then|while|whereas|because|since|if|when|now that|plus|although|though)\s+)/;
/** The rest of a sentence about the rival: "…and undercuts me by 10%", "they charge 10% less", "with lower prices than mine". */
const GOES_ON = new RegExp(
  `^(?:(?:and|also|already|even|will|would|is|are|might|may|probably|apparently|currently|now)\\s+)*(?:${any(`
    they|it(?!'?s? (?:worth|a good|make sense|help|ok|okay))|it's (?=\\d|cheaper|open)|he|she|who|which|their|its|the (?:other|new) (?:place|one|shop|guys)
    undercut\\w* | charg(?:es|ing) | sell(?:s|ing) | stays | staying open | opens | closes | closing (?:at|by) | (?:shuts?|finish(?:es|ing)?) (?:at|by) | shuts | works | has | have (?:the )?(?:same|similar|lower) | matches | copies | cuts | drops | lowers | raises | slashes | puts | takes | steals | offers | offering | does | runs | selling | pric(?:es|ed|ing)
    (?:about |around |roughly )?\\d+(?:\\.\\d+)?\\s*(?:%|percent) (?:cheaper|less|lower|below|under|dearer|pricier|more expensive|higher|above|more)(?! (?:for|on))
    cheaper(?: than| prices?)?\\b | dearer\\b | (?:with|at|for|has|having) (?:the |much |slightly |their )?(?:same|lower|similar|cheaper|higher) | same prices? | similar prices? | (?:price )?parity | equal prices?
  `)})`,
);
const ABOUT_THEM =
  /\b(?:undercut\w* (?:me|us)\b|(?:cheaper|less|lower|below|under|dearer|expensive|higher|above|more) than (?:me|us|mine|ours|my|our|what (?:i|we))\b|(?:below|under|above) (?:me|us|mine|ours|my|our|what (?:i|we))\b)/;
const doing = (p: string) => ACTS.test(p) || COUNTS.test(p) || CREW.test(p);
const MINE =
  /^(?:(?:so|then|and|but|also|now|should|could|can|would|do|does|how about|maybe|perhaps|what|whether|if|or|is it (?:worth|smart|wise|better) (?:to|if)|does it (?:make sense|help) (?:to|if)|worth|thinking (?:of|about))\s+)*(?:i|we|i'm|we're|i'd|we'd|i'll|we'll|i've|we've|me|us|my|our|myself)\b/;

const WANTS =
  "(?:want to|would|will|could|should|can|were to|'d like to|to|(?:am |are )?(?:thinking (?:of|about)|planning (?:to|on)|looking (?:at|to)|considering))";
const OWN_SECOND = new RegExp(
  `(?:^|\\b(?:i|we|i'm|we're)\\s+)(?:(?:what if|should|can|could) (?:i|we) )?(?:${WANTS}\\s+)?(?:opened|open|opening|buy|buying|bought|start|starting|launch|launching|take over|took over|run|ran)\\s+(?:up\\s+)?(?:an?|another|my (?:own|second)|our second|the)\\s+${ADJ}${SHOP}|\\b(?:second|another|new) (?:\\w+ )?${SHOP} of (?:my|our) own\\b`,
);

export function readRival(raw: string, b: Business): Street | string | null {
  // "Fruit and veg" is one product.
  const t = b.products
    .map((p) => p.name.toLowerCase())
    .filter((n) => n.includes(" and "))
    .reduce((s, n) => s.replaceAll(n, n.replace(" and ", " & ")), placed(fixTypos(raw)));
  if (!nameIn(t, false) || CONDITION.test(t)) return null;
  // The owner's own second shop is refused elsewhere, with its own reason.
  if (OWN_SECOND.test(t)) return null;

  const bits = t.split(CUT);
  const said: string[] = [],
    mine: string[] = [];
  let seen = false,
    last: "rival" | "me" | null = null,
    who = "",
    planned = false,
    maybe = false,
    reacts = false,
    mark = "";
  const own = (text: string) => {
    const words = text.trim();
    if (!words) return;
    mine.push(`${mine.length ? (/^\s*[.;?!]/.test(mark) ? ". " : ", ") : ""}${words}`);
    planned ||= doing(words) && !SETTLED.test(words);
    last = "me";
  };
  for (let i = 0; i < bits.length; i += 2) {
    const p = bits[i]!.trim(),
      before = i ? bits[i - 1]! : "";
    if (!p) continue;
    mark = before;
    const name = nameIn(p, seen);
    const opened = said.length > 0;
    const tell = (text: string) => {
      // "What if I cut prices and the café next door matches?" The rival's answer is worked out, not told.
      if (planned && REACTS.test(text) && !new RegExp(PERCENT).test(text) && !OPENS.test(text)) reacts = true;
      else if (planned && /\b(?:do|react|respond|say)\b/.test(text) && /\bwhat\b|\bhow\b/.test(text)) reacts = true;
      else said.push(text);
      if (reacts && !said.length && name) said.push(name.text);
      last = "rival";
    };
    if (name) {
      who ||= name.text;
      seen = true;
      const lead = p.slice(0, name.from).trim(),
        tail = `${name.text} ${p.slice(name.to).trim()}`.trim();
      if (MAYBE.test(`${before} ${lead}`) || /\bif\b/.test(bits[i - 2] ?? "")) maybe = true;
      const words = lead.split(/[^a-z'é]+/).filter(Boolean);
      // "Match the café next door", "5% below the café next door".
      const relates = new RegExp(
        `\\b(?:match\\w*|undercut\\w*|beat\\w*|(?:below|under|above|over|than|as)|copy\\w*|follow\\w*)(?: (?:the )?prices? (?:of|at))?$`,
      ).test(lead);
      if (relates && !/^(?:the |my |our )?competition$/.test(name.text)) {
        own(`${lead} them ${p.slice(name.to).replace(/^\s*(?:'s)?\s*(?:prices?|pricing)?/, " ")}`);
        // Its place and price still count: "the café next door that is 10% cheaper".
        const about = p.slice(name.to).match(/\b(?:that|which|who)\b.*$/)?.[0];
        said.push(`${name.text} ${about ?? ""}`);
        if (about) mine[mine.length - 1] = mine.at(-1)!.replace(about, "");
        continue;
      }
      // "They've dropped their prices at the coffee shop opposite" and "two friends have set up a café next door".
      if (
        /^(?:\S+ )?(?:they|they've|they're|it|it's|he|she)\b/.test(lead) ||
        (OPENS.test(lead) && !/^(?:\S+ ){0,3}(?:i|we)\b/.test(lead))
      ) {
        tell(p);
        continue;
      }
      if (doing(lead) && !words.every((w) => LEADS.has(w))) {
        own(
          lead.replace(
            /\s*\b(?:(?:in order )?to (?:compete|deal|cope) with|to (?:fight(?: off| back against)?|answer|respond to|react to|counter|see off|fend off|keep up with|win (?:people|customers|trade) (?:back )?from)|because of|due to|now that|with|against|given(?: that)?|despite|when|after|before|as|in (?:response|answer|reaction) to|thanks to|since|there is|there's)\s*$/,
            "",
          ),
        );
        said.push(tail);
        last = "rival";
        continue;
      }
      // "We're gonna have a rival round the corner."
      const comes = /\b(?:gonna|going to|will|about to|getting|get|gets)(?: (?:have|get|be getting|see))?$/.test(lead);
      tell(comes && !/^the\b/.test(name.text) ? `${tail} opens` : tail);
      continue;
    }
    const about = ABOUT_THEM.test(p) && !/^(?:should|could|can|do|if|what if)?\s*(?:i|we)\b/.test(p);
    // "…, 4 stylists, close at 22:00. I put 3 cashiers": a list goes on about the rival until the owner speaks up.
    const listed =
      last === "rival" &&
      /,/.test(before) &&
      (new RegExp(`^(?:with )?${NUM} ${STAFF}(?: (?:on shift|working|on))?$`).test(p) ||
        (/^(?:stay |also )?(?:open|close)s? (?:at|until|till|til)\b/.test(p) &&
          bits.slice(i + 2).some((x, k) => k % 2 === 0 && MINE.test(x.trim()) && doing(x))));
    if (opened && !MINE.test(p) && (about || listed || ONLY_PLACE.test(p) || (last === "rival" && GOES_ON.test(p)))) {
      if (MAYBE.test(before)) maybe = true;
      tell(p);
      continue;
    }
    if (
      opened &&
      planned &&
      /^(?:(?:will|would|do|does|could|might|can)\s+)?(?:they|it|he|she)\b/.test(p) &&
      REACTS.test(p)
    ) {
      reacts = true;
      continue;
    }
    // "…and we've got 3" is what is true now.
    const have = p.match(new RegExp(`^(?:we|i)(?:'ve| have)?(?: only)?(?: got| have)? (${NUM})(?: ${STAFF})?$`));
    if (have && num(have[1]) === b.staff.count) continue;
    if (MAYBE.test(p) && !MINE.test(p) && !opened) maybe = true;
    own(p);
  }
  if (!said.length) return null;
  const theirs = said.join(" ; "),
    trade = otherTrade(who, b);
  if (trade)
    return `A ${trade.replace(/s$/, "")} sells other things than you do, and Foreshop can only simulate a rival that sells the same. Say how many customers it would bring or cost you, for example “5% fewer customers”.`;

  // Everything the words say about the other shop. What is left over at the end was not understood.
  let left = ` ${theirs} `;
  const take = (re: RegExp) => {
    const m = left.match(re);
    if (m) left = left.replace(m[0], " ");
    return m;
  };
  /** The name without the place, which is taken out on its own. */
  const bare = who.replace(PLACED, " ").trim();
  const share = SHARE.map((re) => t.match(re)).find(Boolean);
  if (share) {
    const given: Change = { type: "visitors", percent: -Number(share[1]), because: "rival" };
    const rest = mine.join("").replace(share[0], "");
    return finish(given, rest, true);
  }

  const place = left.match(PLACED)?.[0] ?? t.match(PLACED)?.[0] ?? "";
  while (take(PLACED));
  const opens = OPENS.test(left);
  const clock = take(
    new RegExp(
      String.raw`\b(?:(?:stay\w*|open\w*|trad\w*)\s+(?:open\s+)?(?:every day\s+)?)?(?:until|till|til|to|(?:clos|shut|finish)\w*(?: at| by)?)\s+${TIME}(?:\s+(?:every (?:day|night)|at night|each day))?(?!\s*(?:%|percent))`,
    ),
  );
  const always = take(/\b(?:open )?(?:24\s*\/\s*7|24 hours(?: a day)?|all night|round the clock)\b/);
  const later = take(
    /\b(?:open|opens|stays? open|staying open|closes?)\s+(?:\w+ )?(?:later|longer)(?: than (?:me|us|i do|we do))?\b|\blonger hours(?: than (?:me|us|mine|ours))?\b/,
  );
  if (!clock && !opens && GONE.test(left))
    return "Foreshop can test a rival that opens or changes its prices, but not one that closes. Say how many people would come to you instead, for example “10% more customers”.";
  left = left.replace(bare, " ");
  const crew = take(
    new RegExp(
      `\\b(?:with |has |have |and )?(\\d+|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:(?:full[- ]time )?${STAFF}|of (?:them|those)(?= on\\b| working\\b)|(?=on(?: shift| at a time)?\\b(?! (?:the|our|my))))(?:\\s*(?:on shift|working|on))?\\b`,
    ),
  );

  const alone = take(
    /\b(?:works?|working|is|be|runs? it|on)? ?(?:alone|solo|by (?:her|him)self|on (?:her|his) own|single[- ]handed(?:ly)?)\b/,
  );

  const plain = theirs.replaceAll(new RegExp(PLACED, "g"), " ").replace(bare, " ");
  // "Two friends with an espresso machine" says nothing about what coffee costs there.
  const products = productsIn(
    plain
      .split(";")
      .map((x) => x.match(/(?:.*\band\b)?(.*\d.*)/)?.[1] ?? (CHEAP.test(x) ? x : ""))
      .join(" ")
      .replace(new RegExp(`\\b${SHOP}\\b`, "g"), " "),
    b,
  );
  const amounts = [...plain.matchAll(new RegExp(PERCENT, "g"))].map((m) => Number(m[1]));
  if (
    (products.length && (amounts.length || CHEAP.test(plain) || /\d/.test(plain))) ||
    /[$€£₱¥₹]\s*\d|\b\d+(?:\.\d+)? ?(?:dollars?|pounds?|euros?|pesos?|cents?|pence|p)\b/.test(plain)
  )
    return "Foreshop moves all of a rival's prices together. Say how much cheaper or dearer it is overall, for example “10% cheaper”.";
  if (new Set(amounts).size > 1)
    return "Say one percentage for the rival's prices, for example “the café next door is 10% cheaper”.";
  const words = plain.replace(new RegExp(OPENS, "g"), " ");
  const same = SAME.test(words),
    number = amounts[0] ?? (same ? NaN : Math.abs(percentIn(words))),
    cheap = CHEAP.test(words),
    dear = DEAR.test(words);
  if (Number.isFinite(number) && !same && !cheap && !dear)
    return `Is it ${number}% cheaper or ${number}% dearer than you?`;
  const strictly =
      /\b(?:price war|cheap\w*|undercut\w*|discount\w*|sale|(?:lower|less|reduced) (?:prices?|than)|(?:cut|drop|lower|slash|reduc)\w*(?: (?:its|their|all|the|his|her))* pric\w*|pric\w* (?:down|lower)|charg\w* less)\b/,
    pricey =
      /\b(?:dearer|pricier|(?:more )?expensive|(?:higher|more) (?:prices?|than)|(?:rais|increas|hik|bump|put)\w*(?: up)?(?: (?:its|their|all|the|his|her))* pric\w*|pric\w* (?:up|higher)|charg\w* more)\b/;
  const price =
    Number.isFinite(number) && !same
      ? cheap
        ? -number
        : number
      : same
        ? 0
        : strictly.test(words)
          ? -10
          : pricey.test(words)
            ? 10
            : 0;
  const stated = same || Number.isFinite(number);

  const fresh =
    opens ||
    (/\bnew\b|^another\b/.test(who) &&
      !/^(?:the|that|this)\b/.test(who) &&
      !MOVES.test(words) &&
      !/\bcompete\b/.test(t));
  const plan = plans(mine.join(""), b, price);
  if (typeof plan === "string") return plan;
  const acts = plan.follow.length > 0 || plan.rest !== "";
  const moves = MOVES.test(words) || (maybe && /\b(?:undercut\w*|charg\w*|sell\w*)\b/.test(words) && price !== 0);
  const news: RivalNews = fresh ? "opens" : price !== 0 && (moves || !acts) ? "prices" : "none";
  if (news === "none" && !acts)
    return "That is how your street is now. Add what you or the other shop would change, for example “the café next door cuts its prices by 10%”.";

  const walk = minutesTo(place),
    closing = always
      ? 24
      : clock
        ? clockTime(clock[1], clock[2], "close")
        : later
          ? Math.min(24, closesAt(b) + 2)
          : NaN;
  const guessed = !stated || (fresh && !place) || !!later;
  const given: Change = {
    type: "rival",
    news,
    price,
    walk,
    ...(Number.isFinite(closing) && closing > 0 ? { closes: closing } : {}),
    ...(alone ? { staff: 1 } : crew && Number.isFinite(num(crew[1])) ? { staff: num(crew[1]) } : {}),
    ...(guessed ? { guessed: true } : {}),
  };
  const unknown = left
    .replaceAll(new RegExp(`\\b(?:${SHOP}|${FOLK}|${RIVAL})\\b`, "g"), " ")
    .replace(new RegExp(OPENS, "g"), " ")
    .replace(SAME, " ")
    .replaceAll(new RegExp(PERCENT, "g"), " ")
    .split(/[^a-z0-9à-ÿ]+/)
    .filter((w) => w.length > 1 && !FILLER.has(w) && !THEIR_WORDS.test(w));
  return {
    given,
    follow: plan.follow,
    rest: plan.rest,
    sure: !guessed && !plan.guessed && !unknown.length && !HOURS_OPEN.test(unknown.join(" ")) && !daysIn(theirs).length,
    ...(reacts
      ? { note: "Foreshop works out by itself what the rival does about it, so that part of the question is left out." }
      : {}),
  };

  function finish(given: Change, text: string, sure: boolean): Street | string {
    const plan = plans(text, b, 0);
    return typeof plan === "string"
      ? plan
      : { given, follow: plan.follow, rest: plan.rest, sure: sure && !plan.guessed };
  }
}

const THEIR_WORDS =
  /^(?:pric\w*|cheap\w*|less|lower\w*|below|under\w*|cut\w*|drop\w*|slash\w*|reduc\w*|discount\w*|off|down|sale|dear\w*|expensive|high\w*|above|over|rais\w*|increas\w*|hik\w*|up|pricier|put\w*|bump\w*|everything|menu|product\w*|coffee|drinks?|goods|stuff|across|board|charg\w*|sell\w*|competit\w*|rival\w*|exactly|identical\w*|similar\w*|equal\w*|same|local|chain|branch|outlet|national|brand|roughly|average|percent|nice|shiny|fancy|modern|trendy|hipster|customers?|people|begin\w*|decid\w*|suddenly|tomorrow|soon|finally|permanently|own|theirs|its|his|knock\w*|decreas\w*|haircuts?|services?|cuts|groceries|food|going)$/;

/** How far apart the shops are, in minutes on foot. */
function minutesTo(place: string): number {
  const n = /\bcouple\b/.test(place)
    ? 2
    : /\b(?:few|several)\b/.test(place)
      ? 3
      : num(place.match(new RegExp(`\\b${NUM}\\b`))?.[0]);
  const count = Number.isFinite(n) ? n : 1;
  if (!place) return 3;
  if (
    /\bdoors?\b|\bunits?\b|\bshops? (?:down|up|away|along)\b|\bnext to\b|\bbeside\b|\bsame (?:building|mall|row)\b/.test(
      place,
    )
  )
    return 0;
  if (/\bmin/.test(place)) return Math.min(30, Math.round(count));
  if (/\b(?:kilomet\w+|km)\b/.test(place)) return Math.min(30, Math.round(count * 12));
  if (/\bmiles?\b/.test(place)) return Math.min(30, Math.round(count * 20));
  if (/\b(?:met(?:re|er)s?|yards?|m)\b/.test(place)) return Math.min(30, Math.max(0, Math.round(count / 80)));
  if (/\b(?:blocks?|streets?) (?:away|over|down|up)\b/.test(place)) return Math.min(30, count * 2);
  if (/\b(?:across|other side of) town\b/.test(place)) return 15;
  if (/\bopposite\b|\bfacing\b|\b(?:across|over) (?:the|our|my|from)\b/.test(place)) return 1;
  return 3;
}

const EFFECT =
  /^what (?:would|will|might|is|could) (?:be )?(?:the |its )?(?:likely |overall )?(?:effect|impact|result|consequence)s? (?:be )?(?:of|if)\s+/;
/** "Any ideas?" asks what to do, which the finder answers. */
const ADVICE =
  /\b(?:any (?:ideas?|tips?|advice|suggestions?|thoughts on what)|what (?:can|could|should|do|would|shall) (?:i|we|you) (?:do|suggest|recommend|try)|how (?:can|could|should|do|shall|would) (?:i|we) (?:best )?(?:respond|react|compete|fight|answer|survive|deal|handle|counter|keep up|win|beat))\b/;
const PLAN =
  /^(?:(?:so|then|and|but|also|maybe|perhaps|what|if|or|worth)\s+)*(?:(?:should|could|can|shall|may) )?(?:i|we|i'm|we're|i'd|we'd|i'll|we'll)\b|^(?:let's|lets|try|consider|plan|proposal|my plan|our plan|how about)\b/;
const WORRY =
  /\b(?:worr\w*|panic\w*|surviv\w*|cope|scared|afraid|trouble|screwed|doomed|stuffed|toast|lose|losing|expect\w*|do about|care|bother\w*|be ok(?:ay)?|be fine|make (?:it|money)|respond|react|brace|prepare for|afford|tell|say|think|know|see|hear\w*|wonder\w*|hold (?:our|my) (?:ground|own)|handle|manage|win|compete)\b/;
/** What the owner would do: in terms of the rival's prices, and everything else that is worth reading. */
function plans(
  text: string,
  b: Business,
  price: number,
): { follow: Change[]; rest: string; guessed: boolean } | string {
  const goal = readGoal(text, b) ?? (ADVICE.test(text) && !/\d/.test(text) ? readGoal("what should i do", b) : null);
  const follow: Change[] = [];
  let guessed = false;
  const kept: string[] = [];
  for (const piece of text.split(/(?<=[.;?!])\s+|,\s+|(?:^|\s+)(?:and|but|or rather)\s+/)) {
    const p = piece
      .replace(/[.;?!]+$/, "")
      .replace(EFFECT, "")
      .trim();
    if (!p) continue;
    if (SETTLED.test(p) && !COUNTS.test(p.replace(SETTLED, ""))) continue;
    const step = Number(p.match(new RegExp(PERCENT))?.[1] ?? NaN);
    const matching = new RegExp(
      `\\b(?:(?:price[- ])?match(?:ing|ed)?(?: ${THEM})?(?: on price)?|copy(?:ing)? ${THEM}|do the same|follow (?:suit|${THEM})|(?:charge|price|be|go) (?:the )?same as (?:them|they do)|(?:go|going|come|came|coming|drop\\w*|get|bring\\w*|cut\\w*|lower\\w*|rais\\w*|mov\\w*)(?: (?:my|our|all|the|mine|ours)(?: (?:own|prices?))*)?(?: down| up)? to (?:the same|that|them|theirs|(?:the same|their|his) (?:prices?|pricing|level)(?: as (?:them|theirs))?)(?: too| as well)?)(?=$|\\s*(?:$|[,.;?!]|exactly|too|as well|instead|on|with|or|back|worth|a good|make|help|for))`,
    );
    const lower = new RegExp(
      `\\b(?:undercut\\w*|beat\\w*) ${THEM}|\\bgo(?:ing)? (?:even )?(?:lower|below|under|cheaper)(?: than)?(?: ${THEM})?|(?:cheaper|less|lower|below|under) (?:than )?(?:them|theirs?)\\b`,
    );
    const above = /\b(?:above|over|dearer than|more (?:expensive )?than|higher than) (?:them|theirs?)\b/;
    if (matching.test(p) || lower.test(p) || above.test(p)) {
      const off = matching.test(p)
        ? 0
        : (Number.isFinite(step) ? step : UNDERCUT) * (above.test(p) && !lower.test(p) ? 1 : -1);
      if (off && !Number.isFinite(step)) guessed = true;
      const percent = Math.round(((1 + price / 100) * (1 + off / 100) - 1) * 1000) / 10;
      if (!percent)
        return "They charge the same as you, so that changes nothing. Say how much cheaper they are, for example “10% cheaper”.";
      const found = productsIn(p, b);
      follow.push(
        ...(found.length ? found.map((x) => x.id) : ["all"]).map((product): Change => ({
          type: "price",
          product,
          percent,
        })),
      );
      continue;
    }
    if (doing(p) || productsIn(p, b).length || daysIn(p).length) kept.push(p);
    // A remark such as "how screwed am I" asks for the result, which every question does. A plan that was not
    // recognised looks different: "we go down to…", "should I try…".
    else guessed ||= PLAN.test(p) && !WORRY.test(p);
  }
  if (goal && !kept.some((p) => COUNTS.test(p)))
    return { follow, rest: follow.length ? "" : readGoal(text, b) ? text : "what should i do", guessed };
  return { follow, rest: kept.join(", "), guessed };
}
