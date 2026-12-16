/** How a shop looks. It is stored with the shop and can be suggested by a language model, so it knows nothing about drawing. */

/** What a shop sells, which decides what stands on its shelves. */
export const GOODS_KINDS = [
  "bakery",
  "meals",
  "ices",
  "tea",
  "bottles",
  "food",
  "books",
  "clothes",
  "plants",
  "boxes",
  "gifts",
] as const;
export type GoodsKind = (typeof GOODS_KINDS)[number];
export type Service = "counter" | "aisles" | "chairs";

export interface ShopStyle {
  service: Service;
  floor: "herringbone_parquet" | "laminate_floor_02" | "floor_tiles_06";
  backWall: "long_white_tiles" | "beige_wall_001" | "whitewashed_brick" | "oak_veneer_01";
  wallTint: string;
  counter: "oak_veneer_01" | "natural_walnut_veneer" | "marble_01";
  greenery: number;
  /** Left out, it is baked goods behind a counter and food on shelves. */
  goods?: GoodsKind;
}

/** The looks of the three sample shops. */
export const STYLES: Record<string, ShopStyle> = {
  cafe: {
    service: "counter",
    floor: "herringbone_parquet",
    backWall: "long_white_tiles",
    wallTint: "#e4ddcf",
    counter: "natural_walnut_veneer",
    greenery: 3,
  },
  grocery: {
    service: "aisles",
    floor: "floor_tiles_06",
    backWall: "whitewashed_brick",
    wallTint: "#eef0ec",
    counter: "oak_veneer_01",
    greenery: 1,
  },
  salon: {
    service: "chairs",
    floor: "laminate_floor_02",
    backWall: "beige_wall_001",
    wallTint: "#e5d8d1",
    counter: "marble_01",
    greenery: 2,
  },
};
