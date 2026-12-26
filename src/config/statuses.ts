export interface StatusPreset {
  emoji: string;
  text: string;
}

export const STATUS_PRESETS: StatusPreset[] = [
  { emoji: "🏠", text: "ถึงบ้านแล้ว" },
  { emoji: "🚗", text: "กำลังเดินทาง" },
  { emoji: "🌤️", text: "ออกไปข้างนอกนะ" },
  { emoji: "🌊", text: "ออกไปดูทะเล" },
  { emoji: "🍽️", text: "กำลังกินข้าว" },
  { emoji: "🎆", text: "กำลังดูพลุอยู่" },
  { emoji: "💼", text: "ทำงาน / เรียนอยู่" },
  { emoji: "😴", text: "ง่วงแล้ว พักผ่อนนะ" }
];

export const STATUS_EMOJIS = ["✨", "🏠", "🚗", "🌤️", "🌊", "🍽️", "🎆", "💼", "😴", "🦈", "❤️"];

const PROFILE_KEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function sanitizeProfileKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 16);
}

export function generateProfileKey(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += PROFILE_KEY_CHARS[(Math.random() * PROFILE_KEY_CHARS.length) | 0];
  }
  return out;
}

export function formatRelativeTimeTh(ts: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, now - ts);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "เมื่อสักครู่";
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชม. ที่แล้ว`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} วันที่แล้ว`;
}
