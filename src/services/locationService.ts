export type BrowserLocationResult =
  | { ok: true; lat: number; lng: number; accuracy: number | null }
  | { ok: false; code: "unavailable" | "denied" | "timeout" | "error"; message: string };

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceTh(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) return `${Math.round(meters)} ม.`;
  if (meters < 10_000) return `${(meters / 1000).toFixed(1)} กม.`;
  return `${Math.round(meters / 1000)} กม.`;
}

function getCurrentPositionPromise(
  geo: Geolocation,
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    geo.getCurrentPosition(resolve, reject, options);
  });
}

function mapGeoError(err: unknown): BrowserLocationResult {
  const code =
    err && typeof err === "object" && "code" in err ? Number((err as { code?: unknown }).code) : 0;
  if (code === 1) {
    return {
      ok: false,
      code: "denied",
      message: "ยังไม่ได้อนุญาต GPS — กดอัปเดตพิกัดเพื่อแชร์"
    };
  }
  if (code === 3) {
    return {
      ok: false,
      code: "timeout",
      message: "จับพิกัด GPS ช้าเกินไป ลองกดอัปเดตอีกครั้ง"
    };
  }
  return {
    ok: false,
    code: "error",
    message: "ไม่สามารถดึงพิกัดได้ในขณะนี้"
  };
}

/**
 * Request the browser's current GPS coordinates.
 * Tries high-accuracy first and falls back once to standard accuracy on timeout/unavailable.
 */
export async function requestBrowserLocation(geoImpl?: Geolocation): Promise<BrowserLocationResult> {
  const geo =
    geoImpl ?? (typeof navigator !== "undefined" ? navigator.geolocation : undefined);
  if (!geo || typeof geo.getCurrentPosition !== "function") {
    return {
      ok: false,
      code: "unavailable",
      message: "เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS"
    };
  }

  try {
    const pos = await getCurrentPositionPromise(geo, {
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 60_000
    });
    const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
    return {
      ok: true,
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy
    };
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err ? Number((err as { code?: unknown }).code) : 0;
    if (code === 2 || code === 3) {
      try {
        const fallbackPos = await getCurrentPositionPromise(geo, {
          enableHighAccuracy: false,
          timeout: 8_000,
          maximumAge: 120_000
        });
        const accuracy = Number.isFinite(fallbackPos.coords.accuracy)
          ? fallbackPos.coords.accuracy
          : null;
        return {
          ok: true,
          lat: fallbackPos.coords.latitude,
          lng: fallbackPos.coords.longitude,
          accuracy
        };
      } catch (fallbackErr) {
        return mapGeoError(fallbackErr);
      }
    }
    return mapGeoError(err);
  }
}
