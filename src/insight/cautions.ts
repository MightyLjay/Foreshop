import type { Business, Change } from "@/engine";
import { groupName } from "./describe";
import { price } from "./money";

/** Every change of price carries one of these, because price reactions are the least proven part. */
const aboutPrice = (move: number) =>
  Math.abs(move) > 0.15
    ? "This price change is larger than any we could check against real sales, so treat the result as a rough guide."
    : "Price reactions are the least proven part. Foreshop has been checked against two real price changes and got the direction of one wrong, so change prices in small steps and watch your customer numbers.";

/** Plain-language warnings about the parts of a test that rest on assumptions, not evidence. */
export function cautions(b: Business, changes: Change[]): string[] {
  const notes = new Set<string>();
  for (const c of changes) {
    switch (c.type) {
      case "price":
      case "priceTo": {
        const p = c.type === "priceTo" ? b.products.find((x) => x.id === c.product) : undefined;
        const move = c.type === "price" ? c.percent / 100 : p ? c.price / p.price - 1 : 0;
        notes.add(aboutPrice(move));
        break;
      }
      case "hours":
        if (
          c.days.some((d) => {
            const h = b.open[d];
            return !h || c.from < h.from || c.to > h.to;
          })
        ) {
          notes.add(
            "The shop has no sales history for the new hours, so their demand is an assumption with a wide range. About a quarter of those customers are assumed to come at another time today.",
          );
        }
        break;
      case "close":
        notes.add("We assume about a quarter of the customers who find the shop closed come at another time instead.");
        break;
      case "addProduct": {
        const usual =
          [...b.products].sort((x, y) => x.price - y.price)[Math.floor(b.products.length / 2)]?.price ?? c.price;
        notes.add(
          c.price > usual * 2.5
            ? `At ${price(c.price, b.currency)}, ${c.name} costs far more than what people buy here now, so the test assumes few of them would buy it.`
            : "A new product has no sales history. We assume it is about as popular as a typical item on the menu, and less so if it costs more.",
        );
        break;
      }
      case "removeProduct":
        notes.add("How many regulars would accept something else instead is an assumption.");
        break;
      case "offer":
        // A higher price at certain times pulls nobody in, so it is a price rise and not an offer.
        if (c.percent > 0) {
          notes.add(aboutPrice(c.percent / 100));
          break;
        }
        if (c.twoForOne) notes.add("We assume two for one pulls people in about as strongly as a 25% price cut.");
        if (c.group && c.guessed)
          notes.add(
            `We assume ${Math.round((c.share ?? 0) * 100)}% of your customers are ${groupName(c.group)}. If you know the real share, say so in the question.`,
          );
        if (c.from !== undefined)
          notes.add("Some people who would have come just before or after the offer are assumed to wait for it.");
        notes.add(
          "The test only counts people who already live or work nearby. An offer that brings people from further away would do better than this.",
        );
        break;
      case "visitors":
        if (c.guessed)
          notes.add(
            `${Math.abs(c.percent)}% ${c.percent < 0 ? "fewer" : "more"} customers is our guess, with a wide range around it. If you have a better number, say so in the question.`,
          );
        break;
      case "spend":
        if (c.per !== "once" && !changes.some((x) => x.type === "visitors"))
          notes.add(
            `Nobody can know in advance how many customers ${c.on} would bring, so this shows how many you need.`,
          );
        break;
      case "wage":
        notes.add("Better pay can keep good people longer. That is not part of the test.");
        break;
      case "rent":
        notes.add("Foreshop keeps rent and bills together, so the change applies to both as one amount.");
        break;
      case "seats":
        notes.add("We assume half of your customers want to sit, and half of those leave when every seat is taken.");
        break;
      case "speed":
        notes.add("Every order is assumed to get faster by the same amount.");
        break;
      case "delivery":
        notes.add(
          `${c.guessed ? `Orders worth ${c.orders}% of today's customers and a ${c.fee}% fee are our guesses. ` : ""}Some of those orders are assumed to come from people who would have walked in.`,
        );
        break;
      case "rival":
        notes.add(
          "How customers split between two shops, and how a rival reacts, are assumptions. No sales record we have shows either, so use this to compare choices, not as a forecast.",
        );
        notes.add(
          `The rival is a copy of your shop as it is today, with the same menu, size and costs${c.price || c.closes || c.staff ? ", apart from what you said about it" : ""}. A real one will differ.`,
        );
        break;
      case "staff":
      case "staffOn":
      case "stock":
      case "unitCost":
        break;
    }
  }
  return [...notes];
}
