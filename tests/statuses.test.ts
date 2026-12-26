import { describe, expect, it } from "vitest";
import {
  formatRelativeTimeTh,
  formatStatusClockShortTh,
  formatStatusTimestampTh,
  hasConfirmedIdentity,
  isValidNickname,
  isValidNumericPin,
  isValidPin,
  sanitizeNumericPin,
  sanitizePin
} from "../src/config/statuses";

const localMs = (year: number, monthIndex: number, day: number, hour: number, minute: number) =>
  new Date(year, monthIndex, day, hour, minute).getTime();

describe("formatRelativeTimeTh", () => {
  it("formats sub-minute, minute, hour, and day offsets in Thai", () => {
    const now = localMs(2026, 11, 26, 14, 34);
    expect(formatRelativeTimeTh(now - 20_000, now)).toBe("เมื่อสักครู่");
    expect(formatRelativeTimeTh(now - 24 * 60_000, now)).toBe("24 นาทีที่แล้ว");
    expect(formatRelativeTimeTh(now - 69 * 60_000, now)).toBe("1 ชม. ที่แล้ว");
    expect(formatRelativeTimeTh(now - 26 * 60 * 60_000, now)).toBe("1 วันที่แล้ว");
  });
});

describe("formatStatusTimestampTh", () => {
  it("shows HH:mm with เมื่อสักครู่ for less than 1 minute", () => {
    const now = localMs(2026, 11, 26, 14, 34);
    const ts = localMs(2026, 11, 26, 14, 34);
    expect(formatStatusTimestampTh(ts, now)).toEqual({
      primary: "14:34",
      relative: "เมื่อสักครู่",
      full: "26 ธ.ค. 2569 เวลา 14:34"
    });
  });

  it("shows HH:mm with minutes ago for less than 60 minutes, including across midnight", () => {
    const sameDayNow = localMs(2026, 11, 26, 14, 34);
    expect(formatStatusTimestampTh(localMs(2026, 11, 26, 14, 10), sameDayNow)).toEqual({
      primary: "14:10",
      relative: "24 นาทีที่แล้ว",
      full: "26 ธ.ค. 2569 เวลา 14:10"
    });

    const afterMidnightNow = localMs(2026, 11, 27, 0, 15);
    expect(formatStatusTimestampTh(localMs(2026, 11, 26, 23, 45), afterMidnightNow)).toEqual({
      primary: "23:45",
      relative: "30 นาทีที่แล้ว",
      full: "26 ธ.ค. 2569 เวลา 23:45"
    });
  });

  it("shows HH:mm with hours ago on the same calendar day", () => {
    const now = localMs(2026, 11, 26, 14, 34);
    expect(formatStatusTimestampTh(localMs(2026, 11, 26, 13, 25), now)).toEqual({
      primary: "13:25",
      relative: "1 ชม. ที่แล้ว",
      full: "26 ธ.ค. 2569 เวลา 13:25"
    });
  });

  it("shows เมื่อวาน HH:mm for yesterday once 60+ minutes have passed", () => {
    const now = localMs(2026, 11, 26, 14, 34);
    expect(formatStatusTimestampTh(localMs(2026, 11, 25, 22, 15), now)).toEqual({
      primary: "เมื่อวาน 22:15",
      relative: null,
      full: "25 ธ.ค. 2569 เวลา 22:15"
    });
  });

  it("shows Thai short date and time for entries older than yesterday", () => {
    const now = localMs(2026, 11, 26, 14, 34);
    expect(formatStatusTimestampTh(localMs(2026, 11, 24, 22, 15), now)).toEqual({
      primary: "24 ธ.ค. 22:15",
      relative: null,
      full: "24 ธ.ค. 2569 เวลา 22:15"
    });
  });

  it("zero-pads midnight hours as 00:xx instead of 24:xx", () => {
    const now = localMs(2026, 11, 26, 2, 10);
    expect(formatStatusTimestampTh(localMs(2026, 11, 26, 0, 5), now)).toEqual({
      primary: "00:05",
      relative: "2 ชม. ที่แล้ว",
      full: "26 ธ.ค. 2569 เวลา 00:05"
    });
  });

  it("returns empty display safely for invalid timestamps", () => {
    expect(formatStatusTimestampTh(Number.NaN, Date.now())).toEqual({
      primary: "",
      relative: null,
      full: ""
    });
  });
});

describe("formatStatusClockShortTh", () => {
  it("formats same-day, midnight, yesterday, older, and invalid timestamps", () => {
    const now = localMs(2026, 11, 26, 15, 40);

    expect(formatStatusClockShortTh(localMs(2026, 11, 26, 13, 30), now)).toEqual({
      label: "13.30",
      full: "ตั้งเมื่อ 26 ธ.ค. 2569 เวลา 13.30"
    });

    expect(formatStatusClockShortTh(localMs(2026, 11, 26, 0, 5), now)).toEqual({
      label: "00.05",
      full: "ตั้งเมื่อ 26 ธ.ค. 2569 เวลา 00.05"
    });

    expect(formatStatusClockShortTh(localMs(2026, 11, 25, 22, 15), now)).toEqual({
      label: "เมื่อวาน 22.15",
      full: "ตั้งเมื่อ 25 ธ.ค. 2569 เวลา 22.15"
    });

    expect(formatStatusClockShortTh(localMs(2026, 11, 24, 22, 15), now)).toEqual({
      label: "24 ธ.ค. 22.15",
      full: "ตั้งเมื่อ 24 ธ.ค. 2569 เวลา 22.15"
    });

    expect(formatStatusClockShortTh(Number.NaN, now)).toEqual({
      label: "",
      full: ""
    });
  });
});

describe("4-char PIN and identity validation helpers", () => {
  it("sanitizes PIN input to uppercase alphanumeric max 4 chars", () => {
    expect(sanitizePin(" 25-26 ")).toBe("2526");
    expect(sanitizePin("ph0199")).toBe("PH01");
    expect(sanitizePin("a!b@c#d$")).toBe("ABCD");
    expect(sanitizePin("  12  ")).toBe("12");
  });

  it("validates exact 4-character alphanumeric PINs", () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("ph01")).toBe(true);
    expect(isValidPin(" AB9Z ")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("12345")).toBe(false);
    expect(isValidPin("12-3")).toBe(false);
    expect(isValidPin("กขคง")).toBe(false);
    expect(isValidPin("")).toBe(false);
  });

  it("validates non-empty nicknames", () => {
    expect(isValidNickname("M.Pharan")).toBe(true);
    expect(isValidNickname("  ฟ้า ")).toBe(true);
    expect(isValidNickname("")).toBe(false);
    expect(isValidNickname("   ")).toBe(false);
  });

  it("requires confirmed flag, valid nickname, and valid 4-char PIN", () => {
    expect(hasConfirmedIdentity({ nickname: "M.Pharan", pin: "2526", confirmed: "1" })).toBe(true);
    expect(hasConfirmedIdentity({ nickname: "P.Pharan", pin: "ph01", confirmed: "1" })).toBe(true);
    expect(hasConfirmedIdentity({ nickname: "M.Pharan", pin: "2526", confirmed: null })).toBe(false);
    expect(hasConfirmedIdentity({ nickname: "M.Pharan", pin: "2526", confirmed: "0" })).toBe(false);
    expect(hasConfirmedIdentity({ nickname: "   ", pin: "2526", confirmed: "1" })).toBe(false);
    expect(hasConfirmedIdentity({ nickname: "M.Pharan", pin: "252", confirmed: "1" })).toBe(false);
    expect(hasConfirmedIdentity({ nickname: "M.Pharan", pin: "25267", confirmed: "1" })).toBe(false);
  });

  it("sanitizes and validates 4-digit numeric PINs", () => {
    expect(sanitizeNumericPin("25a2b699")).toBe("2526");
    expect(sanitizeNumericPin("  0-1-2-3 ")).toBe("0123");
    expect(sanitizeNumericPin("abcd")).toBe("");
    expect(isValidNumericPin("0000")).toBe(true);
    expect(isValidNumericPin("2526")).toBe(true);
    expect(isValidNumericPin("25a6")).toBe(false);
    expect(isValidNumericPin("123")).toBe(false);
    expect(isValidNumericPin("12345")).toBe(false);
  });
});
