import { describe, expect, it } from "vitest";
import {
  clampPillCenterX,
  LanternsEngine,
  wrapLanternLabel
} from "../src/engine/lanternsEngine";
import {
  computeWhisperDurationMs,
  WhisperHistory
} from "../src/engine/whisperHistory";

describe("Lanterns helpers & interactions", () => {
  it("wraps short and long lantern labels into at most 2 crisp lines", () => {
    expect(wrapLanternLabel("สวัสดีปีใหม่", 24)).toEqual(["สวัสดีปีใหม่"]);

    const wrappedSpaces = wrapLanternLabel("Host: ขอให้มีความสุขมากๆ นะทุกคน", 20);
    expect(wrappedSpaces.length).toBe(2);
    expect(wrappedSpaces[0].length).toBeLessThanOrEqual(20);
    expect(wrappedSpaces[1].length).toBeLessThanOrEqual(20);

    // Continuous Thai string without spaces wraps cleanly and truncates overflow with ellipsis
    const continuous = "กขคงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ".repeat(2);
    const wrappedContinuous = wrapLanternLabel(continuous, 20);
    expect(wrappedContinuous.length).toBe(2);
    expect(wrappedContinuous[0].length).toBe(20);
    expect(wrappedContinuous[1].endsWith("…")).toBe(true);
    expect(wrappedContinuous[1].length).toBe(20);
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
});

describe("WhisperHistory & duration scaling", () => {
  it("scales whisper bubble duration smoothly between 5500ms and 8200ms", () => {
    expect(computeWhisperDurationMs("สวย")).toBe(5500);
    const medium = computeWhisperDurationMs("สวยมากเลยนะวันนี้ดูพลุด้วยกัน");
    expect(medium).toBeGreaterThan(5500);
    expect(medium).toBeLessThan(8200);
    expect(computeWhisperDurationMs("ก".repeat(100))).toBe(8200);
  });

  it("caps entries, truncates text to 60 chars, ignores blanks, and tracks unread count", () => {
    const history = new WhisperHistory(3);

    expect(history.record("   ", "มิน", false, false, 1000)).toBeNull();
    expect(history.getUnreadCount()).toBe(0);

    // Incoming while bar closed -> unread++
    const e1 = history.record(` ${"ก".repeat(75)} `, "มิน", false, false, 1001);
    expect(e1?.text.length).toBe(60);
    expect(history.getUnreadCount()).toBe(1);

    // Self message while closed -> does not increment unread
    history.record("สวยมาก", "ฉัน", true, false, 1002);
    expect(history.getUnreadCount()).toBe(1);

    // Incoming while bar open -> does not increment unread
    history.record("เห็นด้วยเลย", "ฟ้า", false, true, 1003);
    expect(history.getUnreadCount()).toBe(1);

    // Adding a 4th evicts the oldest (cap = 3)
    history.record("ฝันดีนะ", "มิน", false, false, 1004);
    expect(history.getUnreadCount()).toBe(2);
    expect(history.getEntries().map((e) => e.text)).toEqual([
      "สวยมาก",
      "เห็นด้วยเลย",
      "ฝันดีนะ"
    ]);

    history.markRead();
    expect(history.getUnreadCount()).toBe(0);

    // Removing a single entry works and returns false for unknown ids
    const middleId = history.getEntries()[1].id;
    expect(history.remove("non-existent-id")).toBe(false);
    expect(history.remove(middleId)).toBe(true);
    expect(history.getEntries().map((e) => e.text)).toEqual(["สวยมาก", "ฝันดีนะ"]);

    history.clear();
    expect(history.getEntries()).toHaveLength(0);
    expect(history.getUnreadCount()).toBe(0);
  });
});
