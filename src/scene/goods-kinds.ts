/** What a shop sells, which decides what stands on its shelves. */
export const GOODS_KINDS = ["bakery", "meals", "ices", "tea", "bottles", "food", "books", "clothes", "plants", "boxes", "gifts"] as const;
export type GoodsKind = (typeof GOODS_KINDS)[number];

/** What goes on display for a product, judged by its name. */
const BY_NAME: [RegExp, string][] = [
  [/croissant|pastr|danish|empanada/i, "croissant"],
  [/carrot|banana bread|brownie|muffin|loaf cake/i, "carrot_cake"],
  [/cake|tart|pie\b|cheesecake|do(ugh)?nut|cookie|ensaymada/i, "strawberry_chocolate_cake"],
  [/loaf|bread|bun|roll|bagel|burger|sandwich|toast|pandesal|baguette/i, "hamburger_buns"],
  [/wine|beer|spirit|bottle|soda|cola/i, "wine_bottles_01"],
];
export const displayModel = (name: string, fallback: string) => BY_NAME.find(([r]) => r.test(name))?.[1] ?? fallback;

export const COLORS = {
  books: ["#7d2f2a", "#24465e", "#c9a24a", "#2f5a45", "#d8cdb6", "#4b3a5c", "#a85a34", "#33383c", "#8fa3a6"],
  clothes: ["#2d3b4f", "#e6dfd2", "#8a4b3a", "#5d6b57", "#c7b299", "#1f2428", "#9aa7b1", "#b98a5a"],
  ices: ["#f3e3c3", "#6b4330", "#eab0b5", "#b9d6a8", "#e6c070", "#f6f1e6", "#8c4a5e", "#c98a56"],
  jars: ["#b8793a", "#d9b25f", "#8f3d2e", "#6f7d45", "#3b2a22", "#c9a07a"],
  gifts: ["#b3473c", "#2f5d62", "#dfc27a", "#7a8f6a", "#e9ddc9", "#4a5a80"],
  tins: ["#e9e4d8", "#b3473c", "#34566b", "#d4a03c", "#4c6b4f", "#3a3d40"],
  flowers: ["#d9546a", "#f2d15c", "#efe9f2", "#a86bb0", "#e88a4f", "#f3b7c3"],
} as const;
export const pick = (list: readonly string[], i: number) => list[((i * 7) % list.length + list.length) % list.length]!;
