import { describe, expect, it } from "vitest";
import { SenderActivityTracker } from "../src/engine/senderActivity";

describe("SenderActivityTracker", () => {
  it("ignores empty and whitespace-only sender names", () => {
    const tracker = new SenderActivityTracker();
    expect(tracker.recordLaunch("", "255, 202, 98", 1000)).toEqual({
      showSkyTag: false,
      collapsed: false,
      justCollapsed: false,
      count: 0
    });
    expect(tracker.recordLaunch("   ", "255, 202, 98", 1000)).toEqual({
      showSkyTag: false,
      collapsed: false,
      justCollapsed: false,
      count: 0
    });
    expect(tracker.getVisibleCollapsed(1000)).toEqual([]);
    expect(tracker.getNextExpiryMs(1000)).toBeNull();
  });

  it("shows sky tag on first slow shot and does not collapse it", () => {
    const tracker = new SenderActivityTracker();
    const d = tracker.recordLaunch("มิน", "255, 202, 98", 1000);
    expect(d).toEqual({
      showSkyTag: true,
      collapsed: false,
      justCollapsed: false,
      count: 1
    });
    expect(tracker.getVisibleCollapsed(1000)).toEqual([]);
    expect(tracker.getNextExpiryMs(1000)).toBeNull();
  });

  it("collapses on 2nd rapid shot and increments count + updates color on subsequent shots", () => {
    const tracker = new SenderActivityTracker({ collapseWindowMs: 3200, idleTtlMs: 3800 });

    const d1 = tracker.recordLaunch("มิน", "255, 202, 98", 1000);
    expect(d1.showSkyTag).toBe(true);
    expect(d1.collapsed).toBe(false);

    const d2 = tracker.recordLaunch("มิน", "255, 124, 158", 2200);
    expect(d2).toEqual({
      showSkyTag: false,
      collapsed: true,
      justCollapsed: true,
      count: 2
    });

    const d3 = tracker.recordLaunch("มิน", "102, 192, 255", 3000);
    expect(d3).toEqual({
      showSkyTag: false,
      collapsed: true,
      justCollapsed: false,
      count: 3
    });

    const visible = tracker.getVisibleCollapsed(3000);
    expect(visible).toEqual([
      {
        name: "มิน",
        rgb: "102, 192, 255",
        count: 3,
        lastLaunchAt: 3000,
        collapsed: true
      }
    ]);
  });

  it("resets back to sky tag when gap exceeds collapseWindowMs", () => {
    const tracker = new SenderActivityTracker({ collapseWindowMs: 3200, idleTtlMs: 3800 });

    tracker.recordLaunch("บอล", "255, 202, 98", 1000);
    // Within idleTtlMs (3800) but past collapseWindowMs (3200)
    const d2 = tracker.recordLaunch("บอล", "68, 244, 180", 4500);
    expect(d2).toEqual({
      showSkyTag: true,
      collapsed: false,
      justCollapsed: false,
      count: 1
    });
    expect(tracker.getVisibleCollapsed(4500)).toEqual([]);
  });

  it("expires entries after idleTtlMs and reports accurate next expiry", () => {
    const tracker = new SenderActivityTracker({ collapseWindowMs: 3200, idleTtlMs: 3800 });

    tracker.recordLaunch("ฟ้า", "255, 202, 98", 1000);
    tracker.recordLaunch("ฟ้า", "255, 124, 158", 1500);

    expect(tracker.getNextExpiryMs(2000)).toBe(3300);
    expect(tracker.getVisibleCollapsed(5299)).toHaveLength(1);
    expect(tracker.getVisibleCollapsed(5301)).toHaveLength(0);
    expect(tracker.getNextExpiryMs(5301)).toBeNull();
  });

  it("sorts visible collapsed pills newest-first, enforces maxVisible, and clears cleanly", () => {
    const tracker = new SenderActivityTracker({ maxVisible: 2, collapseWindowMs: 3200, idleTtlMs: 3800 });

    tracker.recordLaunch("A", "255, 0, 0", 100);
    tracker.recordLaunch("A", "255, 0, 0", 200);

    tracker.recordLaunch("B", "0, 255, 0", 300);
    tracker.recordLaunch("B", "0, 255, 0", 400);

    tracker.recordLaunch("C", "0, 0, 255", 500);
    tracker.recordLaunch("C", "0, 0, 255", 600);

    const visible = tracker.getVisibleCollapsed(700);
    expect(visible.map((e) => e.name)).toEqual(["C", "B"]);

    // Returning shallow copies must not mutate internal state
    visible[0].count = 999;
    expect(tracker.getVisibleCollapsed(700)[0].count).toBe(2);

    // Clear removes all state
    tracker.clear();
    expect(tracker.getVisibleCollapsed(700)).toEqual([]);
    expect(tracker.getNextExpiryMs(700)).toBeNull();
  });

  it("trims and caps sender names to 18 characters", () => {
    const tracker = new SenderActivityTracker();
    const longName = "  ชื่อยาวมากๆ12345678901234567890  ";
    tracker.recordLaunch(longName, "255, 202, 98", 1000);
    const d2 = tracker.recordLaunch(longName, "255, 202, 98", 1500);
    expect(d2.collapsed).toBe(true);
    expect(tracker.getVisibleCollapsed(1500)[0].name).toBe(longName.trim().slice(0, 18));
  });
});
