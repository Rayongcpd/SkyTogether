import { describe, expect, it } from "vitest";
import { DESTINATIONS, getDestination } from "../src/config/destinations";
import { PALETTES, resolvePalette, SHAPES, SOLID_PALETTES } from "../src/config/fireworks";

describe("destinations & fireworks config", () => {
  it("defines 13 unique destinations with valid IANA timezones", () => {
    expect(DESTINATIONS).toHaveLength(13);
    const ids = new Set(DESTINATIONS.map((d) => d.id));
    expect(ids.size).toBe(13);
    expect(ids.has("bangkok")).toBe(true);
    expect(ids.has("chiangmai")).toBe(true);
    expect(ids.has("taipei")).toBe(true);
    expect(ids.has("singapore")).toBe(true);
    expect(ids.has("hongkong")).toBe(true);
    expect(ids.has("iceland")).toBe(true);

    for (const d of DESTINATIONS) {
      expect(d.sky).toHaveLength(4);
      expect(d.water.colors).toHaveLength(4);
      expect(() =>
        new Intl.DateTimeFormat("th-TH", { timeZone: d.timezone, hour: "2-digit" }).format(new Date())
      ).not.toThrow();
      expect(getDestination(d.id).id).toBe(d.id);
    }
  });

  it("includes expanded realistic firework shapes and palettes", () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(10);
    expect(SHAPES.some((s) => s.id === "shark")).toBe(true);
    expect(PALETTES.some((p) => p.id === "mix")).toBe(true);
    expect(SOLID_PALETTES.length).toBe(PALETTES.length - 1);

    const gold = resolvePalette("gold");
    expect(gold.id).toBe("gold");
    expect(gold.rgb).toBeTruthy();

    const mixed = resolvePalette("mix");
    expect(mixed.id).not.toBe("mix");
  });
});
