import { describe, expect, it } from "vitest";
import {
  clampPillCenterX,
  LanternsEngine,
  wrapLanternLabel
} from "../src/engine/lanternsEngine";
import {
  isLanternTint,
  LANTERN_TINT_LABELS,
  VALID_LANTERN_TINTS
} from "../src/config/lanterns";
import { computeKeyboardViewportMetrics } from "../src/ui/hud";

describe("Lanterns helpers & interactions", () => {
  it("wraps short and long lantern labels into at most 2 crisp lines", () => {
    const seg = new Intl.Segmenter("th", { granularity: "grapheme" });
    const graphemeCount = (s: string) => [...seg.segment(s)].length;

    expect(wrapLanternLabel("สวัสดีปีใหม่", 24)).toEqual(["สวัสดีปีใหม่"]);

    const wrappedSpaces = wrapLanternLabel("Host: ขอให้มีความสุขมากๆ นะทุกคน", 20);
    expect(wrappedSpaces.length).toBe(2);
    expect(graphemeCount(wrappedSpaces[0])).toBeLessThanOrEqual(20);
    expect(graphemeCount(wrappedSpaces[1])).toBeLessThanOrEqual(20);

    expect(wrapLanternLabel("Host: ขอให้มีความสุขมากๆ นะทุกคน", 24)).toEqual([
      "Host: ขอให้มีความสุขมากๆ",
      "นะทุกคน"
    ]);

    // Continuous Thai string without spaces wraps cleanly and truncates overflow with ellipsis
    const continuous = "กขคงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ".repeat(2);
    const wrappedContinuous = wrapLanternLabel(continuous, 20);
    expect(wrappedContinuous.length).toBe(2);
    expect(graphemeCount(wrappedContinuous[0])).toBeLessThanOrEqual(20);
    expect(wrappedContinuous[1].endsWith("…")).toBe(true);
    expect(graphemeCount(wrappedContinuous[1])).toBeLessThanOrEqual(20);
  });

  it("never splits Thai combining vowels, tone marks, or leading vowels across lines", () => {
    const samples = [
      "ฟ้า: ขอให้มีความสุขตลอดปีนี้และปีหน้า",
      "สุขสันต์วันปีใหม่ขอให้เป็นปีที่ใจดีกับเธอนะ",
      "P.Pharan: คิดถึงมากๆเลยนะดูแลตัวเองด้วยนะ",
      "กําลังคิดถึงอยู่นะกําลังส่งโคมลอยขึ้นฟ้า",
      "ปี่".repeat(20)
    ];

    const combiningOrAmStart = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0E33]/;
    const leadingVowelEnd = /[เแโใไ]$/;

    for (const sample of samples) {
      for (const limit of [8, 10, 12, 16, 20, 24]) {
        const lines = wrapLanternLabel(sample, limit);
        expect(lines.length).toBeGreaterThanOrEqual(1);
        expect(lines.length).toBeLessThanOrEqual(2);
        expect(leadingVowelEnd.test(lines[0])).toBe(false);
        if (lines.length === 2) {
          expect(combiningOrAmStart.test(lines[1])).toBe(false);
          if (lines[1].endsWith("…")) {
            const beforeEllipsis = lines[1].slice(0, -1);
            expect(leadingVowelEnd.test(beforeEllipsis)).toBe(false);
          }
        }
      }
    }
  });

  it("keeps trailing dependent vowels, repeat mark, and sender colon attached", () => {
    const thaiNonStart = /^[ะาำๅๆฯ:;.,!?]/;
    const samples = [
      "มิน: ขอให้มีความสุขมากๆ นะทุกคนตลอดปีนี้เลย",
      "ฟ้า: รักนะคิดถึงนะเป็นห่วงนะดูแลตัวเองด้วยนะ"
    ];

    for (const sample of samples) {
      for (let limit = 6; limit <= 26; limit++) {
        const lines = wrapLanternLabel(sample, limit);
        if (lines.length === 2) {
          expect(thaiNonStart.test(lines[1])).toBe(false);
        }
      }
    }
  });

  it("counts Thai grapheme clusters instead of raw UTF-16 code units", () => {
    // 10 grapheme clusters ("ปี่" x 10) despite 30 UTF-16 code units
    const msg = "ปี่".repeat(10);
    expect(wrapLanternLabel(msg, 12)).toEqual([msg]);

    // 22 grapheme clusters fit on 2 lines without premature truncation at limit 14
    const twoLine = "ปี่".repeat(22);
    const wrapped = wrapLanternLabel(twoLine, 14);
    expect(wrapped.length).toBe(2);
    expect(wrapped[1].endsWith("…")).toBe(false);
    expect(wrapped.join("")).toBe(twoLine);
  });

  it("never splits emoji surrogate pairs when wrapping or truncating", () => {
    const msg = "สุขสันต์วันปีใหม่ขอให้ใจดีมากๆนะ 🦈✨💛🎉";
    const loneSurrogateRe = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

    for (const limit of [8, 12, 16, 20, 24]) {
      const lines = wrapLanternLabel(msg, limit);
      for (const line of lines) {
        expect(loneSurrogateRe.test(line)).toBe(false);
      }
    }
  });

  it("clamps message pill center X inside narrow mobile viewports", () => {
    expect(clampPillCenterX(20, 180, 375, 14)).toBe(104); // 14 + 90
    expect(clampPillCenterX(360, 180, 375, 14)).toBe(271); // 375 - 14 - 90
    expect(clampPillCenterX(185, 180, 375, 14)).toBe(185);
    expect(clampPillCenterX(50, 420, 375, 14)).toBe(187.5);
  });

  it("adopts pendingLocal lanterns smoothly when server returns saved record", () => {
    const engine = new LanternsEngine();
    engine.init(400, 500);

    engine.spawnWish("ขอให้มีความสุขทุกวัน", "มิน", "rose", {
      persistent: true,
      pendingLocal: true,
      xNorm: 0.5,
      startY: 460
    });

    // Advance slightly so age > 0 and y rises
    engine.update(0.5);
    const lightsBefore = engine.getWaterLights(0);
    expect(lightsBefore).toHaveLength(1);
    const xBefore = lightsBefore[0].x;

    // Server confirms the same lantern with an id
    engine.syncPersistentLanterns([
      {
        id: "srv-1",
        text: "ขอให้มีความสุขทุกวัน",
        tint: "rose",
        senderName: "มิน",
        createdAt: Date.now()
      }
    ]);

    // Still exactly 1 lantern in the sky, adopted in place (not duplicated or teleported)
    const lightsAfter = engine.getWaterLights(0);
    expect(lightsAfter).toHaveLength(1);
    expect(lightsAfter[0].x).toBeCloseTo(xBefore, 1);

    // Can now spotlight it by server id
    expect(engine.spotlightLantern("srv-1")).toBe(true);
    expect(engine.spotlightLantern("unknown-id")).toBe(false);
  });

  it("detects taps on floating wish lanterns and ignores misses", () => {
    const engine = new LanternsEngine();
    engine.init(400, 500);

    engine.spawnWish("คิดถึงนะ", "ฟ้า", "shark", {
      id: "l-1",
      persistent: true,
      xNorm: 0.5,
      startY: 260
    });

    const [light] = engine.getWaterLights(0);
    expect(engine.handleTap(20, 20, 0)).toBeNull();
    const hit = engine.handleTap(light.x, 260, 0);
    expect(hit).toEqual({
      id: "l-1",
      text: "คิดถึงนะ",
      senderName: "ฟ้า",
      tint: "shark"
    });
  });

  it("supports all 8 lantern styles for spawning, water lights, and tap interaction", () => {
    expect(VALID_LANTERN_TINTS).toEqual([
      "gold",
      "rose",
      "jade",
      "lotus",
      "heart",
      "star",
      "moon",
      "shark"
    ]);
    expect(isLanternTint("lotus")).toBe(true);
    expect(isLanternTint("heart")).toBe(true);
    expect(isLanternTint("star")).toBe(true);
    expect(isLanternTint("moon")).toBe(true);
    expect(isLanternTint("unknown")).toBe(false);

    for (const tint of VALID_LANTERN_TINTS) {
      expect(LANTERN_TINT_LABELS[tint]).toBeTruthy();

      const engine = new LanternsEngine();
      engine.init(400, 500);
      engine.spawnWish(`โคม ${tint}`, "มิน", tint, {
        id: `style-${tint}`,
        persistent: true,
        xNorm: 0.5,
        startY: 260
      });

      const lights = engine.getWaterLights(0);
      expect(lights).toHaveLength(1);
      expect(lights[0].rgb).toMatch(/^\d+,\s*\d+,\s*\d+$/);

      const hit = engine.handleTap(lights[0].x, 260, 0);
      expect(hit).toEqual({
        id: `style-${tint}`,
        text: `โคม ${tint}`,
        senderName: "มิน",
        tint
      });
    }
  });

  it("computes mobile keyboard viewport metrics accurately across iOS, Android, and pinch zoom", () => {
    // No keyboard open
    expect(computeKeyboardViewportMetrics(800, 800, 0, 1)).toEqual({
      keyboardHeight: 0,
      isKbOpen: false,
      kbOffset: 0,
      visibleHeight: 800,
      offsetTop: 0
    });

    // iOS keyboard open with offsetTop = 0
    expect(computeKeyboardViewportMetrics(750, 410, 0, 1)).toEqual({
      keyboardHeight: 340,
      isKbOpen: true,
      kbOffset: 340,
      visibleHeight: 410,
      offsetTop: 0
    });

    // iOS keyboard open with partial offsetTop where kbOffset (60) <= 80 but keyboardHeight (340) > 80
    expect(computeKeyboardViewportMetrics(750, 410, 280, 1)).toEqual({
      keyboardHeight: 340,
      isKbOpen: true,
      kbOffset: 60,
      visibleHeight: 410,
      offsetTop: 280
    });

    // iOS keyboard open scrolled to bottom
    expect(computeKeyboardViewportMetrics(750, 410, 340, 1)).toEqual({
      keyboardHeight: 340,
      isKbOpen: true,
      kbOffset: 0,
      visibleHeight: 410,
      offsetTop: 340
    });

    // Android resizes-content mode (layout viewport resized with keyboard)
    expect(computeKeyboardViewportMetrics(410, 410, 0, 1)).toEqual({
      keyboardHeight: 0,
      isKbOpen: false,
      kbOffset: 0,
      visibleHeight: 410,
      offsetTop: 0
    });

    // Pinch zoom should not be treated as an open keyboard
    expect(computeKeyboardViewportMetrics(800, 533, 100, 1.5)).toEqual({
      keyboardHeight: 267,
      isKbOpen: false,
      kbOffset: 0,
      visibleHeight: 800,
      offsetTop: 0
    });
  });
});
