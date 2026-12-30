import { describe, expect, it, vi } from "vitest";
// @ts-expect-error ESM server helper without separate .d.ts
import { createReverseGeocoder, formatPlaceNameFromNominatim } from "../server/geocode.mjs";
import { formatDistanceTh, haversineMeters, requestBrowserLocation } from "../src/services/locationService";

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

    expect(formatPlaceNameFromNominatim(null)).toBe("");
  });

  it("caches reverse geocoding per grid cell and degrades gracefully on error", async () => {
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
});
