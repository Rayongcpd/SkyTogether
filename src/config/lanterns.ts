import type { LanternTint } from "../types";

export const VALID_LANTERN_TINTS: readonly LanternTint[] = [
  "gold",
  "rose",
  "jade",
  "lotus",
  "heart",
  "star",
  "moon",
  "shark"
];

const VALID_LANTERN_TINT_SET = new Set<string>(VALID_LANTERN_TINTS);

export function isLanternTint(value: unknown): value is LanternTint {
  return typeof value === "string" && VALID_LANTERN_TINT_SET.has(value);
}

export const LANTERN_TINT_LABELS: Record<LanternTint, string> = {
  gold: "ยี่เป็งทอง",
  rose: "โรสโกลด์",
  jade: "หยกมรกต",
  lotus: "ดอกบัว",
  heart: "หัวใจชมพู",
  star: "โคมดาว",
  moon: "จันทร์เสี้ยว",
  shark: "น้องฉลาม 🦈"
};
