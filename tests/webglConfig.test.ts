import { describe, expect, it } from "vitest";
import { getWebGLQualityProfile, parseHexColor, parseRgbString } from "../src/engine/webgl/config";

describe("WebGL engine config helpers", () => {
  it("parses comma-separated RGB strings into normalized 0..1 tuples", () => {
    const [r, g, b] = parseRgbString("255, 128, 0");
    expect(r).toBeCloseTo(1, 3);
    expect(g).toBeCloseTo(128 / 255, 3);
    expect(b).toBeCloseTo(0, 3);

    // Falls back cleanly on invalid input
    const fallback = parseRgbString("not-a-color");
    expect(fallback).toHaveLength(3);
    fallback.forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    });
  });

  it("parses 6-char and 3-char hex colors into normalized 0..1 tuples", () => {
    const [r6, g6, b6] = parseHexColor("#0b1e34");
    expect(r6).toBeCloseTo(0x0b / 255, 3);
    expect(g6).toBeCloseTo(0x1e / 255, 3);
    expect(b6).toBeCloseTo(0x34 / 255, 3);

    const [r3, g3, b3] = parseHexColor("#fff");
    expect(r3).toBeCloseTo(1, 3);
    expect(g3).toBeCloseTo(1, 3);
    expect(b3).toBeCloseTo(1, 3);

    expect(parseHexColor("xyz")).toEqual([0, 0, 0]);
  });

  it("returns progressively lighter quality profiles from high to low", () => {
    const high = getWebGLQualityProfile("high");
    const med = getWebGLQualityProfile("medium");
    const low = getWebGLQualityProfile("low");

    expect(high.bloomEnabled).toBe(true);
    expect(med.bloomEnabled).toBe(true);
    expect(low.bloomEnabled).toBe(false);

    expect(high.reflectionScale).toBeGreaterThan(med.reflectionScale);
    expect(med.reflectionScale).toBeGreaterThan(low.reflectionScale);

    expect(high.waveOctaves).toBeGreaterThan(med.waveOctaves);
    expect(med.waveOctaves).toBeGreaterThan(low.waveOctaves);
  });
});
