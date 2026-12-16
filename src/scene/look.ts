/** How a person looks, decided by one number. The 3D street and the floor plan both dress people from it. */
export const HAIR_PARTS = ["hairShort", "hairParted", "hairCurly", "hairBob", "hairLong", "hairBun", "scarf"] as const;

export interface Look {
  scale: number;
  skin: string;
  hair: string;
  hairStyle: (typeof HAIR_PARTS)[number];
  top: string;
  jacket: string | null;
  legs: string;
  shoes: string;
  skirt: boolean;
  sleeves: boolean;
  bag: boolean;
  phone: boolean;
  broad: number;
}

const SKIN = ["#ecc5aa", "#dcae8e", "#c49473", "#a67757", "#83583e", "#5c4132"];
const HAIR = ["#1d1512", "#2a1c15", "#1a1413", "#4a3020", "#7a5433", "#a9875a", "#8d8781", "#5b2a1a"];
const DARK_HAIR = ["#1d1512", "#2a1c15", "#1a1413", "#33211a", "#1d1512", "#6f6a66"];
const TOPS = [
  "#c8ccc9",
  "#3c4a5a",
  "#7d3f3a",
  "#d9c7a0",
  "#4f6152",
  "#9aa7b4",
  "#2c2c30",
  "#b9714a",
  "#e8e5de",
  "#6a5570",
  "#89a0a0",
  "#c49a3a",
];
const JACKETS = ["#2b3440", "#5d5142", "#3f4a3c", "#7a6a55", "#33302f", "#5a3b34", "#8a8f94"];
const LEGS = ["#2b3038", "#3d4b5e", "#5a5348", "#22242a", "#8a7d68", "#4a5568"];
const SHOES = ["#1f1b19", "#4b3325", "#d8d6d1", "#2e3238"];
const pick = <T>(list: readonly T[], n: number) => list[n % list.length] as T;

export function lookFor(seed: number): Look {
  const b = (i: number) => (seed >>> (i * 4)) & 15;
  const soft = b(2) >= 7;
  const hairStyle = soft
    ? pick(
        ["hairBob", "hairLong", "hairBun", "hairLong", "hairBob", "hairCurly", "hairBun", "scarf", "hairLong"] as const,
        b(2) - 7 + b(7),
      )
    : pick(["hairShort", "hairParted", "hairShort", "hairCurly", "hairParted"] as const, b(2));
  const skirt = soft && b(7) % 4 === 0;
  return {
    scale: (soft ? 0.91 : 0.97) + (b(0) / 15) * 0.1,
    skin: pick(SKIN, b(1)),
    hair: hairStyle === "scarf" ? pick(TOPS, b(3) + 3) : pick(b(1) % SKIN.length < 2 ? HAIR : DARK_HAIR, b(3)),
    hairStyle,
    top: pick(TOPS, b(4) + b(1)),
    jacket: hairStyle !== "scarf" && (b(5) + b(0)) % 5 < 2 ? pick(JACKETS, b(3) + b(6)) : null,
    legs: pick(LEGS, b(5)),
    shoes: pick(SHOES, b(6)),
    skirt,
    sleeves: b(5) % 3 !== 0 || hairStyle === "scarf",
    bag: soft && b(6) % 2 === 0,
    phone: (b(6) + b(4)) % 4 === 0,
    broad: soft ? 0.93 : 1.06,
  };
}
