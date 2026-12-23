import type { PaletteConfig, ShapeConfig, SolidPaletteConfig } from "../types";

export const SHAPES: readonly ShapeConfig[] = [
  { id: "random", label: "สุ่ม" },
  { id: "chrysanthemum", label: "เบญจมาศ" },
  { id: "willow", label: "หลิวทอง" },
  { id: "peony", label: "โบตั๋น" },
  { id: "double", label: "สองชั้น" },
  { id: "palm", label: "ต้นปาล์ม" },
  { id: "crossette", label: "ครอสเซ็ต" },
  { id: "kamuro", label: "ม่านทอง" },
  { id: "ring", label: "วงแหวน" },
  { id: "heart", label: "หัวใจ" },
  { id: "shark", label: "ฉลาม 🦈" }
];

export const PALETTES: readonly PaletteConfig[] = [
  {
    id: "mix",
    label: "ผสมหลากสี",
    swatch: "conic-gradient(#ffc864, #ff6b8a, #3df2b0, #5fb8ff, #c084fc, #ff4f5e, #ffc864)"
  },
  {
    id: "gold",
    label: "ทองแชมเปญ",
    swatch: "#ffc864",
    core: "#fffdf2",
    rgb: "255, 202, 98",
    secondaryRgb: "255, 146, 52"
  },
  {
    id: "rose",
    label: "โรสโกลด์",
    swatch: "#ff7a98",
    core: "#fff6f8",
    rgb: "255, 124, 158",
    secondaryRgb: "255, 198, 134"
  },
  {
    id: "emerald",
    label: "มรกต",
    swatch: "#3df2b0",
    core: "#f2fffa",
    rgb: "68, 244, 180",
    secondaryRgb: "110, 224, 255"
  },
  {
    id: "sapphire",
    label: "ไพลิน",
    swatch: "#5fb8ff",
    core: "#f5fbff",
    rgb: "102, 192, 255",
    secondaryRgb: "178, 228, 255"
  },
  {
    id: "amethyst",
    label: "ม่วงอเมทิสต์",
    swatch: "#c084fc",
    core: "#fcf7ff",
    rgb: "194, 132, 255",
    secondaryRgb: "255, 142, 214"
  },
  {
    id: "crimson",
    label: "แดงทับทิม",
    swatch: "#ff4f5e",
    core: "#fff4f4",
    rgb: "255, 86, 102",
    secondaryRgb: "255, 168, 72"
  },
  {
    id: "silver",
    label: "เงินประกาย",
    swatch: "#e6eef8",
    core: "#ffffff",
    rgb: "224, 236, 255",
    secondaryRgb: "152, 192, 255"
  }
];

export const SOLID_PALETTES: readonly SolidPaletteConfig[] = PALETTES.filter(
  (p): p is SolidPaletteConfig => p.id !== "mix"
);

export function resolvePalette(paletteId: string | undefined): SolidPaletteConfig {
  if (!paletteId || paletteId === "mix") {
    return SOLID_PALETTES[(Math.random() * SOLID_PALETTES.length) | 0];
  }
  return SOLID_PALETTES.find((p) => p.id === paletteId) ?? SOLID_PALETTES[0];
}
