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
  { emoji: "😴", text: "พักผ่อนนะ" }
];

const LEADING_EMOJI_RE = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u;

export function parseCustomStatusInput(raw: string): { emoji: string; text: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { emoji: "✨", text: "" };
  const match = cleaned.match(LEADING_EMOJI_RE);
  if (match && match[2]?.trim()) {
    return {
      emoji: match[1].slice(0, 8),
      text: match[2].trim().slice(0, 40)
    };
  }
  return { emoji: "✨", text: cleaned.slice(0, 40) };
}

export const PIN_LENGTH = 4;

export function sanitizePin(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, PIN_LENGTH);
}

export function isValidPin(raw: string): boolean {
  const trimmed = raw.trim().toUpperCase();
  return /^[A-Z0-9]{4}$/.test(trimmed);
}

export function sanitizeNumericPin(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, PIN_LENGTH);
}

export function isValidNumericPin(raw: string): boolean {
  return /^\d{4}$/.test(raw.trim());
}

export function isValidNickname(raw: string): boolean {
  return raw.trim().length > 0;
}

export function hasConfirmedIdentity(state: {
  nickname: string | null;
  pin: string | null;
  confirmed: string | null;
}): boolean {
  return (
    state.confirmed === "1" &&
    isValidNickname(state.nickname ?? "") &&
    isValidPin(state.pin ?? "")
  );
}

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

export interface StatusTimestampDisplay {
  primary: string;
  relative: string | null;
  full: string;
}

const TH_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค."
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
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

export function formatStatusTimestampTh(
  ts: number,
  now: number = Date.now()
): StatusTimestampDisplay {
  if (!Number.isFinite(ts)) {
    return { primary: "", relative: null, full: "" };
  }
  const date = new Date(ts);
  const nowDate = new Date(now);
  const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const full = `${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]} ${date.getFullYear() + 543} เวลา ${hhmm}`;

  const diffMs = Math.max(0, now - ts);
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHr = Math.floor(diffMin / 60);
  const dayDiff = Math.round((startOfLocalDay(nowDate) - startOfLocalDay(date)) / 86_400_000);

  if (diffMin < 1) {
    return { primary: hhmm, relative: "เมื่อสักครู่", full };
  }
  if (diffMin < 60) {
    return { primary: hhmm, relative: `${diffMin} นาทีที่แล้ว`, full };
  }
  if (dayDiff === 0) {
    return { primary: hhmm, relative: `${diffHr} ชม. ที่แล้ว`, full };
  }
  if (dayDiff === 1) {
    return { primary: `เมื่อวาน ${hhmm}`, relative: null, full };
  }
  return {
    primary: `${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]} ${hhmm}`,
    relative: null,
    full
  };
}

export function formatStatusClockShortTh(
  ts: number,
  now: number = Date.now()
): { label: string; full: string } {
  if (!Number.isFinite(ts)) {
    return { label: "", full: "" };
  }
  const date = new Date(ts);
  const nowDate = new Date(now);
  const hhmmDot = `${pad2(date.getHours())}.${pad2(date.getMinutes())}`;
  const full = `ตั้งเมื่อ ${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]} ${date.getFullYear() + 543} เวลา ${hhmmDot}`;
  const dayDiff = Math.round((startOfLocalDay(nowDate) - startOfLocalDay(date)) / 86_400_000);

  if (dayDiff === 0) {
    return { label: hhmmDot, full };
  }
  if (dayDiff === 1) {
    return { label: `เมื่อวาน ${hhmmDot}`, full };
  }
  return {
    label: `${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]} ${hhmmDot}`,
    full
  };
}
