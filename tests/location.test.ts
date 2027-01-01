import { describe, expect, it, vi } from "vitest";
// @ts-expect-error ESM server helper without separate .d.ts
import { createReverseGeocoder, formatPlaceNameFromBigDataCloud, formatPlaceNameFromNominatim } from "../server/geocode.mjs";
import {
  buildCurvedArcPoints,
  buildGoogleMapsPinUrl,
  buildGoogleMapsViewportUrl,
  formatCompactPlaceLabel,
  formatDistanceTh,
  formatVisitTimeRange,
  groupLocationHistory,
  haversineMeters,
  requestBrowserLocation
} from "../src/services/locationService";
import {
  createWeatherClient,
  describeWmoWeatherTh,
  formatWeatherBadgeTh
} from "../src/services/weatherService";

describe("location helpers and reverse geocoder", () => {
  it("formats compact place names from Nominatim payloads", () => {
    expect(
      formatPlaceNameFromNominatim({
        address: { suburb: "จตุจักร", province: "กรุงเทพมหานคร" }
      })
    ).toBe("จตุจักร, กรุงเทพมหานคร");

    expect(
      formatPlaceNameFromNominatim({
        address: { town: "เมืองระยอง", state: "ระยอง" }
      })
    ).toBe("เมืองระยอง, ระยอง");

    expect(
      formatPlaceNameFromNominatim({
        address: { city: "กรุงเทพมหานคร", province: "กรุงเทพมหานคร" }
      })
    ).toBe("กรุงเทพมหานคร");

    expect(
      formatPlaceNameFromNominatim({
        display_name: "ป่าตอง, กะทู้, ภูเก็ต, ประเทศไทย"
      })
    ).toBe("ป่าตอง, กะทู้");

    expect(
      formatPlaceNameFromNominatim({
        address: { town: "สุโขทัย", province: "จังหวัดสุโขทัย" }
      })
    ).toBe("จังหวัดสุโขทัย");

    expect(
      formatPlaceNameFromBigDataCloud({
        locality: "ตำบลบ่อยาง",
        principalSubdivision: "จังหวัดสงขลา"
      })
    ).toBe("ตำบลบ่อยาง, จังหวัดสงขลา");

    expect(formatPlaceNameFromNominatim(null)).toBe("");
  });

  it("caches reverse geocoding per grid cell, falls back to BigDataCloud, and degrades gracefully on error", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ address: { suburb: "พระนคร", province: "กรุงเทพมหานคร" } }),
        { status: 200 }
      )
    );
    const geocoder = createReverseGeocoder({ fetchImpl: fetchMock });

    const first = await geocoder.reverseGeocode(13.75631, 100.50181);
    const second = await geocoder.reverseGeocode(13.75634, 100.50184);
    expect(first).toBe("พระนคร, กรุงเทพมหานคร");
    expect(second).toBe("พระนคร, กรุงเทพมหานคร");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const fallbackFetch = vi.fn(async (url: string) => {
      if (url.includes("nominatim.openstreetmap.org")) {
        return new Response("rate limited", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          locality: "ตำบลบ่อยาง",
          principalSubdivision: "จังหวัดสงขลา"
        }),
        { status: 200 }
      );
    });
    const fallbackGeocoder = createReverseGeocoder({ fetchImpl: fallbackFetch });
    expect(await fallbackGeocoder.reverseGeocode(7.206, 100.5919)).toBe(
      "ตำบลบ่อยาง, จังหวัดสงขลา"
    );
    expect(await fallbackGeocoder.reverseGeocode(7.2061, 100.5919)).toBe(
      "ตำบลบ่อยาง, จังหวัดสงขลา"
    );
    expect(fallbackFetch).toHaveBeenCalledTimes(2);

    const failingFetch = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const failingGeocoder = createReverseGeocoder({ fetchImpl: failingFetch });
    expect(await failingGeocoder.reverseGeocode(13.75, 100.5)).toBe("");
  });

  it("computes haversine distances and formats Thai units", () => {
    const dist = haversineMeters(13.7563, 100.5018, 13.7563, 100.5018);
    expect(dist).toBe(0);

    const bkkToRayong = haversineMeters(13.7563, 100.5018, 12.6814, 101.2816);
    expect(bkkToRayong).toBeGreaterThan(140_000);
    expect(bkkToRayong).toBeLessThan(155_000);

    expect(formatDistanceTh(420)).toBe("420 ม.");
    expect(formatDistanceTh(2450)).toBe("2.5 กม.");
    expect(formatDistanceTh(146_000)).toBe("146 กม.");
    expect(formatDistanceTh(1_094_000)).toBe("1,094 กม.");

    const arc = buildCurvedArcPoints(17.006, 99.826, 7.206, 100.5919, 10);
    expect(arc).toHaveLength(11);
    expect(arc[0]).toEqual([17.006, 99.826]);
    expect(arc[10]).toEqual([7.206, 100.5919]);
    const midChordLng = (99.826 + 100.5919) * 0.5;
    expect(arc[5][1]).not.toBeCloseTo(midChordLng, 2);
  });

  it("maps WMO weather codes to Thai descriptions and caches Open-Meteo responses", async () => {
    expect(describeWmoWeatherTh(0, true)).toEqual({ emoji: "☀️", labelTh: "ท้องฟ้าแจ่มใส" });
    expect(describeWmoWeatherTh(0, false)).toEqual({ emoji: "🌙", labelTh: "ท้องฟ้าโปร่ง" });
    expect(describeWmoWeatherTh(63, false)).toEqual({ emoji: "🌧️", labelTh: "มีฝนตก" });
    expect(describeWmoWeatherTh(95, true)).toEqual({ emoji: "⛈️", labelTh: "ฝนฟ้าคะนอง" });
    expect(describeWmoWeatherTh(45, true)).toEqual({ emoji: "🌫️", labelTh: "มีหมอก" });

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ current: { temperature_2m: 25.4, weather_code: 0, is_day: 0 } }),
        { status: 200 }
      )
    );
    const client = createWeatherClient({ fetchImpl: fetchMock });
    const w1 = await client.fetchWeather(17.006, 99.826);
    const w2 = await client.fetchWeather(17.007, 99.827);
    expect(w1).not.toBeNull();
    expect(w2).toEqual(w1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(formatWeatherBadgeTh(w1!)).toBe("🌙 25°C · ท้องฟ้าโปร่ง");
    expect(client.getCached(17.006, 99.826)).toEqual(w1);

    const failClient = createWeatherClient({
      fetchImpl: vi.fn(async () => new Response("err", { status: 500 }))
    });
    expect(await failClient.fetchWeather(7.206, 100.5919)).toBeNull();
  });

  it("falls back to standard accuracy on GPS timeout and maps denied error", async () => {
    let calls = 0;
    const mockGeo = {
      getCurrentPosition(
        ok: PositionCallback,
        err: PositionErrorCallback | null | undefined,
        opts?: PositionOptions
      ) {
        calls++;
        if (opts?.enableHighAccuracy) {
          err?.({ code: 3, message: "timeout" } as GeolocationPositionError);
        } else {
          ok({
            coords: { latitude: 13.75, longitude: 100.5, accuracy: 80 }
          } as GeolocationPosition);
        }
      }
    } as unknown as Geolocation;

    const result = await requestBrowserLocation(mockGeo);
    expect(calls).toBe(2);
    expect(result).toEqual({ ok: true, lat: 13.75, lng: 100.5, accuracy: 80 });

    const deniedGeo = {
      getCurrentPosition(_ok: PositionCallback, err: PositionErrorCallback | null | undefined) {
        err?.({ code: 1, message: "denied" } as GeolocationPositionError);
      }
    } as unknown as Geolocation;
    const denied = await requestBrowserLocation(deniedGeo);
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.code).toBe("denied");
    }
  });

  it("groups repeated same-place visits per day and formats time ranges", () => {
    const now = new Date(2026, 11, 30, 21, 50, 0).getTime();
    const t = (day: number, hour: number, min: number) =>
      new Date(2026, 11, day, hour, min, 0).getTime();

    expect(formatVisitTimeRange(t(30, 21, 27), t(30, 21, 27))).toBe("21:27");
    expect(formatVisitTimeRange(t(30, 21, 27), t(30, 21, 40))).toBe("21:27–21:40");
    expect(formatCompactPlaceLabel("บ้านน้ำเรื่อง, จังหวัดสุโขทัย")).toBe("บ้านน้ำเรื่อง, สุโขทัย");
    expect(formatCompactPlaceLabel("จังหวัดสุโขทัย")).toBe("จังหวัดสุโขทัย");

    const groups = groupLocationHistory(
      [
        {
          id: "p1-b",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.006,
          lng: 99.826,
          accuracy: 20,
          placeName: "สุโขทัย, จังหวัดสุโขทัย",
          recordedAt: t(30, 21, 40)
        },
        {
          id: "p2-a",
          profileId: "p2",
          name: "M.Pharan",
          lat: 13.7563,
          lng: 100.5018,
          accuracy: 25,
          placeName: "พระนคร, กรุงเทพมหานคร",
          recordedAt: t(30, 21, 32)
        },
        {
          id: "p1-a",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.0062,
          lng: 99.8261,
          accuracy: 18,
          placeName: "สุโขทัย, จังหวัดสุโขทัย",
          recordedAt: t(30, 21, 27)
        },
        {
          id: "p1-same-name-far-b",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.12,
          lng: 99.71,
          accuracy: 20,
          placeName: "บ้านน้ำเรื่อง, จังหวัดสุโขทัย",
          recordedAt: t(30, 18, 25)
        },
        {
          id: "p1-same-name-far-a",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.15,
          lng: 99.75,
          accuracy: 20,
          placeName: "บ้านน้ำเรื่อง, จังหวัดสุโขทัย",
          recordedAt: t(30, 18, 10)
        },
        {
          id: "p1-moved",
          profileId: "p1",
          name: "P.Pharan",
          lat: 16.8211,
          lng: 100.2659,
          accuracy: 30,
          placeName: "เมืองพิษณุโลก, พิษณุโลก",
          recordedAt: t(30, 17, 10)
        },
        {
          id: "p1-yest",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.006,
          lng: 99.826,
          accuracy: 22,
          placeName: "สุโขทัย, จังหวัดสุโขทัย",
          recordedAt: t(29, 20, 0)
        },
        {
          id: "p1-older",
          profileId: "p1",
          name: "P.Pharan",
          lat: 17.006,
          lng: 99.826,
          accuracy: 22,
          placeName: "สุโขทัย, จังหวัดสุโขทัย",
          recordedAt: t(28, 9, 15)
        }
      ],
      now
    );

    expect(groups.map((g) => g.dayLabel)).toEqual(["วันนี้", "เมื่อวาน", "28 ธ.ค."]);
    expect(groups[0].visits).toHaveLength(4);
    expect(groups[0].visits[0]).toMatchObject({
      profileId: "p1",
      count: 2,
      firstAt: t(30, 21, 27),
      lastAt: t(30, 21, 40)
    });
    expect(groups[0].visits[0].entries.map((e) => e.id)).toEqual(["p1-b", "p1-a"]);
    expect(groups[0].visits[1]).toMatchObject({ profileId: "p2", count: 1 });
    expect(groups[0].visits[2]).toMatchObject({
      profileId: "p1",
      placeName: "บ้านน้ำเรื่อง, จังหวัดสุโขทัย",
      count: 2
    });
    expect(groups[0].visits[3]).toMatchObject({
      profileId: "p1",
      placeName: "เมืองพิษณุโลก, พิษณุโลก",
      count: 1
    });
  });

  it("builds keyless Google Maps pin and viewport URLs", () => {
    expect(buildGoogleMapsPinUrl(17.0061234, 99.8269876)).toBe(
      "https://www.google.com/maps/search/?api=1&query=17.006123,99.826988"
    );

    expect(buildGoogleMapsViewportUrl(13.7563, 100.5018, 14.4)).toBe(
      "https://www.google.com/maps/@?api=1&map_action=map&center=13.756300,100.501800&zoom=14"
    );

    expect(buildGoogleMapsViewportUrl(13.7563, 100.5018, 25, true)).toBe(
      "https://www.google.com/maps/@?api=1&map_action=map&center=13.756300,100.501800&zoom=21&basemap=satellite"
    );

    expect(buildGoogleMapsViewportUrl(13.7563, 100.5018, 0, false)).toBe(
      "https://www.google.com/maps/@?api=1&map_action=map&center=13.756300,100.501800&zoom=1"
    );
  });
});
