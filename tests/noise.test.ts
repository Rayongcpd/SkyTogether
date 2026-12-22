import { describe, expect, it } from "vitest";
import { clamp, fbm1D, fbm2D, lerp, makeSeededRandom, smoothstep, valueNoise1D, valueNoise2D } from "../src/engine/noise";

describe("noise & math helpers", () => {
  it("clamps, lerps, and smoothsteps correctly", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-2, 0, 10)).toBe(0);
    expect(clamp(12, 0, 10)).toBe(10);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });

  it("produces deterministic values from makeSeededRandom", () => {
    const a = makeSeededRandom(42);
    const b = makeSeededRandom(42);
    const seqA = Array.from({ length: 8 }, () => a());
    const seqB = Array.from({ length: 8 }, () => b());
    expect(seqA).toEqual(seqB);
    seqA.forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    });
  });

  it("keeps 1D/2D value noise and fBM bounded in [0, 1]", () => {
    for (let i = 0; i < 40; i++) {
      const x = i * 0.37;
      const y = i * 0.19;
      expect(valueNoise1D(x)).toBeGreaterThanOrEqual(0);
      expect(valueNoise1D(x)).toBeLessThanOrEqual(1);
      expect(fbm1D(x, 4)).toBeGreaterThanOrEqual(0);
      expect(fbm1D(x, 4)).toBeLessThanOrEqual(1);
      expect(valueNoise2D(x, y)).toBeGreaterThanOrEqual(0);
      expect(valueNoise2D(x, y)).toBeLessThanOrEqual(1);
      expect(fbm2D(x, y, 4)).toBeGreaterThanOrEqual(0);
      expect(fbm2D(x, y, 4)).toBeLessThanOrEqual(1);
    }
  });
});
