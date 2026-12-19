import { staffOn, TWO_FOR_ONE_PULL, type Business, type Change, type Weekday } from "@/engine";
import type { Goal } from "@/insight/find";
import {
  amountIn,
  bareAmount,
  daysIn,
  DOWN,
  NUM,
  num,
  percentIn,
  PART_OF_DAY,
  productsIn,
  STAFF,
  timesIn,
  UP,
} from "./words";

/**
 * Decisions beyond the price board: offers, running costs, seats, delivery, advertising and things
 * that happen to a shop. Each reader returns changes, a question for the owner, or null when the
 * words are about something else.
 */
type Read = Change[] | string | null;

/** Typical shares of a small shop's customers. They are guesses, so every result that uses one says so. */
const GROUPS: [RegExp, group: string, share: number][] = [
  [/\bstudents?\b/, "students", 0.15],
  [/\b(?:seniors?|pensioners?|elderly|retired)\b/, "seniors", 0.15],
  [/\b(?:kids|children)\b/, "children", 0.1],
  [/\blocals\b/, "locals", 0.4],
  [/\bmembers?\b/, "members", 0.3],
  [/\b(?:regulars|loyal customers)\b/, "regulars", 0.4],
  [/\btourists?\b/, "tourists", 0.15],
  [/\bfamilies\b/, "families", 0.15],
  [/\b(?:nurses|key workers|teachers)\b/, "key workers", 0.05],
  [/\b(?:first[- ]time|new) (?:customers|visitors)\b/, "new customers", 0.1],
];
const PERIOD = /\b(?:a|per|each|every|\/)\s*(day|week|month|year)\b|\b(daily|weekly|monthly|yearly|annual(?:ly)?)\b/;
type Period = "day" | "week" | "month" | "year";
const WEEKS: Record<Period, number> = { day: 7, week: 1, month: 12 / 52.14, year: 1 / 52.14 };
const MONEY = /[$€£₱¥₹]\s*(\d+(?:\.\d+)?)/;
const cents = (n: number) => Math.round(n * 100) / 100;

function periodIn(t: string): Period | null {
  const m = t.match(PERIOD);
  if (!m) return null;
  return (m[1] ?? { da: "day", we: "week", mo: "month", ye: "year", an: "year" }[m[2]!.slice(0, 2)]) as Period;
}
/** +1 for more, -1 for less, 0 when the words do not say. */
function direction(t: string): 1 | -1 | 0 {
  if (
    /\b(?:won'?t|will not|wouldn'?t|would not|don'?t|do not|no longer|stop)\b(?:\s+\w+){0,3}?\s+(?:com\w*|bother\w*|visit\w*|shop\w*)\b|\bstay(?:ing)? away\b|\b(?:put|scare\w*) off\b|\bdriv\w* away\b/.test(
      t,
    )
  )
    return -1;
  if (/\bmore\b|\bextra\b|\banother\b|\brises?\b|\brising\b/.test(t)) return 1;
  if (/\bless\b|\bfewer\b|\bfalls?\b/.test(t)) return -1;
  if (/\b(?:los(?:e|es|ing|t))\b/.test(t)) return -1;
  if (/\b(?:gain\w*|attract\w*|bring\w*)\b/.test(t)) return 1;
  return UP.test(t) ? 1 : DOWN.test(t) ? -1 : 0;
}

/** "Who are 30% of my customers" says how big a group is. It is not the discount. */
const SHARE =
  /(?:\(|,|\bwho (?:are|make up)\b|\babout\b|\broughly\b|\baround\b|\s)*(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)\s+of\s+(?:my |our |the |all )*(?:customers|people|visitors|clients)\)?/;

function offers(t: string, b: Business): Read {
  // "Scanners that get each customer through 30% faster" is about speed.
  if (/\b(?:faster|quicker)\b/.test(t) && !/\b(?:off|pric\w*|discount\w*|cheap\w*)\b/.test(t)) return null;
  if (
    new RegExp(
      `\\b(?:for|give|to)\\s+(?:the |my |our |all )*${STAFF}\\b|\\b(?:my|our|the) ${STAFF} (?:wants?|gets?|would (?:get|like)|(?:have |has )?ask\\w*)\\b`,
    ).test(t) &&
    /\b(?:off|discount|free)\b/.test(t)
  )
    return "Foreshop simulates customers, so it cannot test a staff discount.";
  const stated = t.match(SHARE),
    text = stated ? t.replace(stated[0], " ") : t;
  const groups = GROUPS.filter(([r]) => r.test(text));
  const days = daysIn(text),
    happy = /\bhappy hours?\b/.test(text);
  const times = timesIn(text, b);
  const found = productsIn(text, b);
  const products = found.length ? found.map((p) => p.id) : ["all"];
  const when = { ...(days.length ? { days } : {}), ...(times ? { from: times.from, to: times.to } : {}) };

  if (
    /\b(?:second|2nd|other|third|3rd|every \w+)\b.*\bhalf price\b|\btwo for one\b.*\bhalf\b|\bbuy\b.*\bhalf price\b/.test(
      text,
    )
  )
    return "Of the deals on several items, Foreshop can only test two for one. Try “two for one on croissants”.";
  if (/\btwo for one\b/.test(text)) {
    return products.map((product) => ({ type: "offer", product, percent: TWO_FOR_ONE_PULL, ...when, twoForOne: true }));
  }
  if (/\b(?:3|three) for (?:2|two)\b|\bbuy (?:2|two)\b.*\bfree\b/.test(text))
    return "Of the deals on several items, Foreshop can only test two for one. Try “two for one on croissants”.";

  const every = text.match(
    /\b(?:every|each)\s+(\d+|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|twelfth)(?:st|nd|rd|th)?\b(?=.*\bfree\b)/,
  );
  if (every || /\b(?:loyalty|stamp|punch|points|rewards?)\s?(?:cards?|programm?e?s?|schemes?|apps?)\b/.test(text)) {
    const words = [
      "",
      "",
      "second",
      "third",
      "fourth",
      "fifth",
      "sixth",
      "seventh",
      "eighth",
      "ninth",
      "tenth",
      "",
      "twelfth",
    ];
    const n = every ? Number(every[1]) || Math.max(2, words.indexOf(every[1]!)) : 10;
    if (n < 2 || n > 50) return "How many purchases earn a free one? For example “every 10th coffee free”.";
    const share = stated ? Number(stated[1]) / 100 : 0.4;
    return products.map((product) => ({
      type: "offer",
      product,
      percent: -cents(100 / n),
      group: "loyalty",
      share,
      ...(stated ? {} : { guessed: true }),
    }));
  }

  // "Prepare 20% more croissants on Saturdays" is about baking, not about the price.
  if (
    /\b(?:bak\w*|prepar\w*|mak\w*|stock\w*|order\w*|produc\w*)\b/.test(text) &&
    !/\bpric\w*|\boff\b|\bdiscount|\bcheap|\bexpensive|\bdearer/.test(text)
  )
    return null;
  // "Lower tea to 2 on Mondays": a product, a direction and a new price.
  const moved = found.length === 1 && !happy && (UP.test(text) || DOWN.test(text));
  const newPrice = moved ? text.match(/\bto\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)(?!\s*(?:%|percent|am\b|pm\b|[:\d]))/) : null;
  const special = happy || groups.length > 0 || days.length > 0 || times !== null || PART_OF_DAY.test(text);
  const aboutPrice =
    happy ||
    newPrice !== null ||
    /\bpric\w*|\bcharg\w*|\bdiscount\w*|\bcheap\w*|\bexpensive\b|\boff\b|\bsale\b|%|\bhalf price\b|\bfree\b/.test(text);
  if (!special || !aboutPrice || /\b(?:open\w*|clos\w*|shut|stay|staff)\b/.test(text)) return null;
  if (days.length && days.every((d) => !b.open[d]))
    return "The shop is closed then. Open it on that day first, or pick another one.";
  if (happy && !times)
    return "What time does the happy hour start and end? For example “happy hour 20% off from 3 to 5 pm”.";
  if (!days.length && !groups.length && !times) return "Between which times? For example “10% off from 2 to 4 pm”.";
  if (/\bfree\b/.test(text)) return "Foreshop cannot test giving things away. Try a price cut, such as “50% off”.";

  let percent = percentIn(text);
  // In "happy hour from 3 to 5" the numbers are times, not money.
  const amount = newPrice
    ? Number(newPrice[1])
    : times && !/[$€£₱¥₹]|\b(?:cents?|dollars?|euros?|pounds?|pesos?|bucks?)\b/.test(text)
      ? NaN
      : amountIn(text);
  if (!Number.isFinite(percent) && Number.isFinite(amount)) {
    const p = found.length === 1 ? found[0]! : null;
    if (!p) return "How much is that in percent? For example “10% off”.";
    // "$1 off" is a step down. "Flat whites for $3" is the new price.
    const off = /\boff\b|\bless\b|\bcheaper\b|\bdiscount\b/.test(text) ? -1 : /\bmore\b|\bextra\b/.test(text) ? 1 : 0;
    percent = cents(((off ? p.price + off * amount : amount) / p.price - 1) * 100);
    return priced(percent);
  }
  if (!Number.isFinite(percent)) return "By how much? For example “10% off for students” or “20% off from 3 to 5 pm”.";
  // "Cheaper" and "off" say it outright, whatever else goes up in the same sentence.
  const way = /\b(?:cheaper|off|discount\w*)\b/.test(text) ? -1 : direction(text) || (happy || groups.length ? -1 : 0);
  if (!way && percent > 0) return `Should prices go up or down by ${percent}% then?`;
  return priced(percent < 0 ? percent : way * percent);

  function priced(percent: number): Change[] {
    const who = groups.length
      ? groups.map(([, group, share]) => ({
          group,
          share: stated ? Number(stated[1]) / 100 : share,
          ...(stated ? {} : { guessed: true }),
        }))
      : [{}];
    return who.flatMap((w) => products.map((product) => ({ type: "offer" as const, product, percent, ...when, ...w })));
  }
}

/** Rent, pay and supplier prices. They change what the shop pays, not what customers do. */
function costs(t: string, b: Business): Read {
  const pct = percentIn(t),
    amount = Number.isFinite(pct) ? amountIn(t) : bareAmount(t),
    // "The supplier is adding 8%" goes up.
    way = direction(t) || (/\badd(?:s|ing|ed)?\b/.test(t) ? 1 : 0);

  const selling = /\b(?:add|sell\w*|offer|launch|introduc\w*|serv\w*|bak\w*|bottled)\b/.test(t);
  if (/\b(?:rent(?:ing)?|let(?:ting)?) out\b|\bsublet/.test(t))
    return `Foreshop cannot test letting out part of the shop. If it brings in a fixed amount, try “my bills go down by ${b.currency}150 a week”.`;
  const bill = selling
    ? undefined
    : t
        .replace(/\blandlord\b(?!.*\brent\b)/, "rent")
        .match(/\b(rent|bills?|electricity|energy|heating|water|internet|insurance|tax(?:es)?|vat|loan)\b/)?.[1];
  if (bill) {
    const isRent = /^(?:rent|bills?)$/.test(bill);
    if (
      /\b(?:to|at|is|be|becomes?)\s+[$€£₱¥₹]?\s*\d/.test(t) &&
      Number.isFinite(amount) &&
      !/\bby\b|\bmore\b|\bless\b|\bhigher\b|\blower\b|\bextra\b|\bup\b|\bdown\b/.test(t)
    )
      return `By how much does it change? For example “${bill} goes up by ${b.currency}200 a month”.`;
    if (Number.isFinite(amount))
      return [{ type: "rent", perWeek: cents((way || 1) * amount * WEEKS[periodIn(t) ?? "month"]) }];
    if (isRent && Number.isFinite(pct) && way)
      return [{ type: "rent", perWeek: cents((b.fixedCostPerDay * 7 * way * Math.abs(pct)) / 100) }];
    return `How much more or less is that a month? For example “${bill} goes up by ${b.currency}200 a month”.`;
  }

  const asks = new RegExp(`${STAFF}\\s+(?:wants?|asks? for|needs?|gets?|earns?)\\b.*\\d.*\\b(?:an|per) hour\\b`).test(
    t,
  );
  // "Give the team 21 an hour." Not what one new person gets, or what something else costs.
  const hourly =
    /\d\s*(?:an|per|a|\/)\s*hour\b/.test(t) &&
    !/\b(?:customers?|orders?|serv\w*|visitors?|rent\w*|clients?|hir\w*|charg\w*|costs?|park\w*|wifi|new|third|another)\b/.test(
      t,
    ) &&
    !new RegExp(`\\b(?:a|one|1|extra|more) ${STAFF}\\b`).test(t);
  if (
    asks ||
    hourly ||
    /\b(?:wages?|salar(?:y|ies)|pay rise|hourly rate|hourly pay)\b/.test(t) ||
    new RegExp(`\\b(?:pay|paying|paid)\\s+(?:the |my |our |each |every |all )*${STAFF}`).test(t)
  ) {
    const now = b.staff.wagePerHour;
    const cut = way < 0 || /\bless\b/.test(t) ? -1 : 1;
    if (Number.isFinite(pct)) return [{ type: "wage", perHour: cents(now * (1 + (cut * Math.abs(pct)) / 100)) }];
    if (!Number.isFinite(amount))
      return `How much an hour? For example “pay ${b.currency}${Math.ceil(now) + 1} an hour” or “raise wages by 5%”.`;
    const step = /\b(?:more|less|extra|rise of|raise of|by)\b/.test(t);
    const perHour = cents(step ? now + cut * amount : amount);
    if (/\bminimum\b/.test(t) && perHour <= now)
      return `You already pay ${b.currency}${now} an hour, so that changes nothing.`;
    if (perHour > now * 5 || perHour < now / 5) return `Is that an hour? Today it is ${b.currency}${now} an hour.`;
    return [{ type: "wage", perHour }];
  }

  if (/\b(?:cut|lower|reduc\w*|bring down|trim|slash)\s+(?:my |our |the |all |some )*(?:running )?costs?\b/.test(t))
    return "Which costs? For example “my supplier is 10% cheaper”, “rent goes down by 10%” or “one person fewer on shift”.";
  const supply =
    /\b(?:suppliers?|ingredients?|wholesale\w*|raw materials?)\b/.test(t) ||
    (/\bcoffee beans?\b/.test(t) && /\b(?:cost\w*|expensive|cheaper|dearer|go|goes|going|went|rises?)\b/.test(t));
  const toBuy =
    /\bcost(?:s|ing)?\s+(?:me|us)\b|\bcosts?\s+(?:go|goes|going|went|rise|rises|increase|increases|up|down|fall|falls|drop|drops)\b|\b(?:more|less)\b.*\bto (?:buy|make|get)\b/.test(
      t,
    );
  // Foreshop knows what a croissant costs to make, and not how much flour is in it.
  const part = t.match(/\b(milk|flour|sugar|butter|eggs?|meat|beef|chicken|cheese|oil|rice|paper|packaging)\b/)?.[1];
  if (
    part &&
    !supply &&
    !toBuy &&
    !productsIn(part, b).length &&
    /\b(?:cost\w*|expensive|cheaper|dearer|goes|go|going|went|rises?)\b/.test(t) &&
    !selling
  )
    return `Which products need ${part}, and how much more or less do they cost you to make? For example “${(b.products[0]?.name ?? "coffee").toLowerCase()} costs me 5% more to make”.`;
  if (supply || toBuy) {
    // "Add a brownie at 4.50 that costs me 1.20" is a new product and what it costs to make.
    if (selling && !supply && !Number.isFinite(pct)) return null;
    const found = productsIn(t.replace(/\bcoffee beans?\b/, "coffee"), b);
    if (!supply && !found.length && !/\b(?:everything|all|goods|stock|my costs?|our costs?)\b/.test(t))
      return "Which of your products does that affect, and by how much? For example “croissants cost me 10% more to make”.";
    if (!Number.isFinite(pct) || !way) return "By how many percent? For example “my supplier raises prices by 10%”.";
    return (found.length ? found.map((p) => p.id) : ["all"]).map((product) => ({
      type: "unitCost",
      product,
      percent: way * Math.abs(pct),
    }));
  }
  return null;
}

function room(t: string, b: Business): Read {
  const m = t.match(/\b(seats?|seating|tables?|chairs?|stools?)\b/);
  if (!m) return null;
  if (b.stayMinutes === 0) return "People do not sit down to stay in this shop, so seats would not change the result.";
  const per = /^tables?$/.test(m[1]!) ? 2 : 1;
  const n = num(t.match(new RegExp(`\\b(${NUM})\\s+(?:\\w+\\s+){0,2}(?:seats?|tables?|chairs?|stools?)\\b`))?.[1]);
  if (/\bdoubl/.test(t)) return [{ type: "seats", count: b.seats * 2 }];
  if (!Number.isFinite(n)) return "How many? For example “add 10 seats”. Foreshop counts two seats for every table.";
  // "Put 4 tables outside" and "squeeze in 6 stools" add them.
  const more = /\b(?:add\w*|more|extra|another|new|put|buy|get|squeeze|fit|set (?:up|out))\b/.test(t),
    // "Three more tables if I lose the bookshelf" adds tables.
    fewer =
      /\b(?:remov\w*|fewer|less|take (?:out|away)|lose|get rid)\b/.test(t) &&
      !/\b(?:more|extra|another)\s+(?:seats?|tables?|chairs?|stools?)\b/.test(t);
  const count = Math.max(0, fewer ? b.seats - n * per : more ? b.seats + n * per : n * per);
  if (count === b.seats) return "That is how many seats you have now.";
  // "Spend 600 on 3 new tables" has a price too.
  const paid =
    t.match(/\b(?:spend\w*|pay\w*|invest\w*|for|cost\w*)\s+[$€£₱¥₹]?\s*(\d{2,}(?:\.\d+)?)\b/)?.[1] ??
    t.match(MONEY)?.[1];
  return [
    ...(paid && !fewer
      ? [
          {
            type: "spend" as const,
            amount: Number(paid),
            per: "once" as const,
            on: `new ${per === 2 ? "tables" : "seats"}`,
          },
        ]
      : []),
    { type: "seats", count },
  ];
}

export const TOOL =
  /\b(?:machines?|ovens?|equipment|kiosks?|dishwashers?|grinders?|self[- ]?(?:service|checkouts?)|checkouts?|order screens?|printers?|scanners?|card readers?|registers?)\b/;
function speed(t: string, b: Business): Read {
  const faster = /\b(?:faster|quicker|speed\w*|twice as fast)\b/.test(t);
  if (!TOOL.test(t) && !faster) return null;
  // "Raise coffee by 5% to pay for a new oven" is about the price.
  if (!faster && /\bto (?:pay for|afford|fund|cover|buy)\b/.test(t) && percentIn(t)) return null;
  if (!TOOL.test(t) && !/\b(?:serv\w*|work|orders?|us|checkout|prepar\w*)\b/.test(t)) return null;
  const pct = /\b(?:twice|two times) as (?:fast|quick)\b|\bhalf the time\b/.test(t) ? 50 : percentIn(t);
  const price =
    t.match(MONEY)?.[1] ??
    t.match(/\b(?:for|costs?|costing|at|priced)\s+(\d{2,}(?:\.\d+)?)\b(?!\s*(?:%|percent))/)?.[1];
  const tool = t.match(TOOL)?.[0] ?? "machine";
  if (!Number.isFinite(pct))
    return `How much faster would it make your service? For example “a ${b.currency}3,000 ${tool} that is 30% faster”.`;
  return [
    ...(price ? [{ type: "spend" as const, amount: Number(price), per: "once" as const, on: `a new ${tool}` }] : []),
    { type: "speed", percent: Math.abs(pct) },
  ];
}

const EVENT =
  /\b(?:marathons?|festivals?|fiestas?|parades?|concerts?|carnivals?|tournaments?|match(?:es)?|fairs?|races?|events?)\b/;
const ADS =
  /\b(?:ads?|adverts?|advertis\w*|marketing|flyers?|leaflets?|posters?|billboards?|campaigns?|influencers?|social media)\b/;
/** Money spent on something, and people who come or stay away. */
function outside(t: string, b: Business): Read {
  const ads = ADS.test(t);
  const pct = percentIn(t),
    period = periodIn(t),
    once = /\b(?:one[- ]time|once|one[- ]off|single)\b/.test(t),
    amount =
      ads && (period || once)
        ? bareAmount(t.replace(/\bone[- ](?:time|off)\b/g, ""))
        : Number(t.match(MONEY)?.[1] ?? NaN);
  const crowd =
    /\b(?:customers?|people|visitors?|footfall|foot traffic|clients?|trade|business)\b/.test(t) &&
    !/\b(?:hir\w*|staff|team|shift|employ\w*|cheaper|dearer|expensive)\b/.test(t);

  const heads = t.match(
    /\b\d+ (?:more|extra|fewer|less) (?:customers?|people|visitors?|clients?)\b(?!.*\b(?:on shift|on staff)\b)/,
  );
  if (heads && crowd && /\b(?:came|comes?|coming|visit\w*|walk\w*|customers?|visitors?|clients?)\b/.test(t))
    return "Say it as a share of the customers you have now, for example “10% more customers”.";

  const rival =
    /\b(?:rivals?|competitors?|competition|starbucks|costa|greggs|pret|tim hortons|dunkin\w*|mcdonald'?s|jollibee|7-?eleven|aldi|lidl|tesco|walmart|(?:coffee|big|bakery|salon|supermarket) chains?|another (?:\w+ )?(?:shop|store|caf[eé]|bakery|salon|place)|(?:new|big|large|discount) (?:\w+ )?(?:shop|store|caf[eé]|bakery|salon|supermarket|place|chain)|supermarket|chain store)\b/.test(
      t,
    );
  if (
    rival &&
    !Number.isFinite(amount) &&
    /\b(?:pric\w*|cheap\w*|discount\w*|sale|rais\w*|cuts?|lower\w*)\b/.test(t) &&
    !crowd
  )
    return "Foreshop cannot know how many people another shop's prices win or lose. Say how many, for example “10% more customers”.";
  if (
    rival &&
    /\b(?:opens?|opening|opened|moves?|next door|doors? down|nearby|across|street|corner|close by|takes?|steals?)\b/.test(
      t,
    ) &&
    !/\b(?:i|we) (?:open|buy|move)\b/.test(t)
  ) {
    return [
      {
        type: "visitors",
        percent: -(Number.isFinite(pct) ? Math.abs(pct) : 15),
        because: "rival",
        ...(Number.isFinite(pct) ? {} : { guessed: true }),
      },
    ];
  }
  if (
    /\b(?:rain\w*|pour(?:s|ing|ed)|wet weather|freezing|storm\w*|snow\w*|typhoons?|cold weather|heat ?waves?|(?:bad|grim|awful|terrible|horrible|miserable|rotten|foul|lousy|dreadful) weather|weather (?:\w+ ){0,2}(?:bad|grim|awful|terrible|horrible|miserable|rotten|foul|lousy|dreadful|worse))\b/.test(
      t,
    )
  ) {
    // Weather that comes with a change of the owner's own is a condition, and a test cannot pick the weather.
    if (
      /\boff\b|\bpric\w*|\bdiscount\w*|\bcheaper\b|\bopen\b|\bclos\w*|\bhir\w*|\bstaff\b|\badd\b|\b(?:seats?|tables?|chairs?|stools?|bench(?:es)?|wages?|menu|stock|deliver\w*|machines?|ovens?|sell(?:ing)?)\b/.test(
        t,
      )
    )
      return "Foreshop cannot test a change that only applies in some weather. Pick days or times instead, for example “10% off on Mondays”.";
    return [
      {
        type: "visitors",
        percent: -(Number.isFinite(pct) ? Math.abs(pct) : 10),
        because: "weather",
        ...(Number.isFinite(pct) ? {} : { guessed: true }),
      },
    ];
  }

  const lift: Change[] =
    crowd && Number.isFinite(pct)
      ? [
          {
            type: "visitors",
            percent: (direction(t) || (ads ? 1 : 0)) * Math.abs(pct),
            because: ads ? "ads" : EVENT.test(t) ? "event" : "other",
          },
        ]
      : [];
  if (lift[0]?.type === "visitors" && lift[0].percent === 0)
    return `Would ${pct}% more or ${pct}% fewer customers come?`;
  if (ads) {
    const on = t.match(/\b(?:instagram|facebook|google|tiktok|radio|newspaper)\b/)?.[0];
    const label = on ? `${on[0]!.toUpperCase()}${on.slice(1)} ads` : "ads";
    if (!Number.isFinite(amount))
      return lift.length
        ? lift
        : `What would the ads cost? For example “spend ${b.currency}50 a week on ${label}”. Foreshop then shows how many extra customers you need.`;
    if (!period && !once) return `Is that ${b.currency}${amount} a week, a month or once?`;
    return [spend(label), ...lift];
  }
  if (lift.length && !Number.isFinite(amount)) return lift;
  const on = t.match(
    /\b(?:spend|spending|pay|paying|invest\w*)\b.*?\b(?:on|for|in)\s+(?:a |an |the |some |new |better )*([a-z][a-z ]{1,28}?)(?=\s+(?:every|each|per|a (?:week|month|day|year)|that|which|to)\b|[.?!,]|$)/,
  )?.[1];
  if (on && Number.isFinite(amount) && period) return [spend(on), ...lift];
  // "450 one off for a new sign out front."
  const single = once ? bareAmount(t.replace(/\bone[- ](?:time|off)\b/g, "")) : NaN;
  const thing = t.match(/\b(?:for|on)\s+(?:a |an |the |some |new )*([a-z]+(?: [a-z]+)?)/)?.[1];
  if (Number.isFinite(single) && thing && !productsIn(t, b).length) return [spend(thing, single), ...lift];
  return null;

  function spend(label: string, sum = amount): Change {
    if (once || !period) return { type: "spend", amount: sum, per: "once", on: label };
    return period === "month"
      ? { type: "spend", amount, per: "month", on: label }
      : { type: "spend", amount: cents(amount * WEEKS[period ?? "week"]), per: "week", on: label };
  }
}

export const DELIVERY =
  /\b(?:deliver(?:y|ies|ing|oo)?|uber ?eats|door ?dash|grab ?food|(?:on|join|use) grab|food ?panda|just eat|glovo|takeaway apps?|rider ?apps?|delivery riders?|food apps?)\b/;
function delivery(t: string): Read {
  if (!DELIVERY.test(t) || /\bsuppliers?\b/.test(t)) return null;
  const fee =
    t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:\w+\s+)?(?:commission|fees?|cut|share)\b/) ??
    t.match(/\b(?:commission|fees?|cut|keeps?|takes?|charges?)\s+(?:of |is |at |me |us )?(\d+(?:\.\d+)?)/);
  const orders = t.match(
    /(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:of (?:my |our |the |all )+)?(?:more|extra|new)?\s*(?:orders|customers|sales)\b/,
  );
  return [
    {
      type: "delivery",
      orders: orders ? Number(orders[1]) : 10,
      fee: fee ? Number(fee[1]) : 30,
      ...(fee && orders ? {} : { guessed: true }),
    },
  ];
}

/** Turns "three baristas" into a change for single days. */
export function staffForDays(b: Business, days: Weekday[], changes: Change[]): Change[] {
  return changes.flatMap((c): Change[] =>
    c.type === "staff" && days.some((d) => staffOn(b, d) !== c.count)
      ? [{ type: "staffOn", days, count: c.count }]
      : [],
  );
}

/** Tries every reader in turn. The first one that recognises its subject answers. */
export function readWider(t: string, b: Business): Read {
  for (const read of [delivery, costs, offers, speed, outside, room]) {
    const r = read(t, b);
    if (r !== null) return r;
  }
  return null;
}

/** Questions that ask for the best choice instead of naming one. Foreshop answers these by trying many. */
export function readGoal(t: string, b: Business): Goal | null {
  if (
    /\b(?:best|right|ideal|optimal|perfect|highest)\s+pric\w*\b|\b(?:what|how much)\s+(?:should|could|can)\s+(?:i|we)\s+(?:charge|ask|sell)\b|\bwhat price\b|\bhow much should\b.*\bcost\b/.test(
      t,
    ) &&
    !/\d/.test(t)
  ) {
    const found = productsIn(t, b);
    return { find: "price", product: found.length === 1 ? found[0]!.id : "all" };
  }
  if (
    new RegExp(
      `\\bhow many (?:\\w+ )?${STAFF}\\b|\\b(?:best|right|ideal) (?:number|amount) of (?:\\w+ )?${STAFF}`,
    ).test(t) &&
    !/\bcustomers?\b/.test(t)
  )
    return { find: "staff" };
  if (
    /\b(?:best|right|ideal) (?:opening |closing )?(?:hours|times?)\b|\b(?:when|what time|what hours) should (?:i|we) (?:open|close|be open)\b/.test(
      t,
    )
  )
    return { find: "hours" };
  if (
    /\b(?:make|earn|bring in) (?:more|extra) (?:money|profit|cash)\b|\b(?:increase|improve|boost|grow|raise|lift|maximi[sz]e) (?:my |our |the )*(?:profits?|earnings|margins?|sales|revenue|income)\b|\bmore (?:profit|profitable)\b|\bwhat should (?:i|we) (?:do|change|try|improve)\b|\bbest (?:thing|change|idea|move|decision)\b|\bwhat would help\b/.test(
      t,
    ) &&
    !/\d/.test(t)
  )
    return { find: "anything" };
  return null;
}
