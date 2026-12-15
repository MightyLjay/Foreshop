// Turns the raw public-domain downloads into the small files this repo keeps.
// Usage: node scripts/prepare-data.mjs <coffee index_1.csv> <bakery_sales_revised.csv>
// Card identifiers are dropped on purpose: the engine never needs them.
import fs from "node:fs";

const [coffeePath, bakeryPath] = process.argv.slice(2);
if (!coffeePath || !bakeryPath) throw new Error("Pass the two raw CSV paths.");
const lines = (p) => fs.readFileSync(p, "utf8").trim().split(/\r?\n/).slice(1);

const coffee = lines(coffeePath).map((line) => {
  const [date, datetime, , , money, name] = line.split(",");
  return `${date},${Number(datetime.slice(11, 13))},${name},${Number(money)}`;
});
fs.writeFileSync("data/coffee-sales.csv", ["date,hour,product,price", ...coffee].join("\n") + "\n");

const pad = (n) => String(n).padStart(2, "0");
const bakery = lines(bakeryPath).map((line) => {
  const [ticket, item, when] = line.split(",");
  const [day, time] = when.split(" ");
  const [m, d, y] = day.split("/").map(Number);
  return `${y}-${pad(m)}-${pad(d)},${Number(time.split(":")[0])},${ticket},${item}`;
});
fs.writeFileSync("data/bakery-visits.csv", ["date,hour,ticket,product", ...bakery].join("\n") + "\n");
console.log(`coffee rows: ${coffee.length}, bakery rows: ${bakery.length}`);
