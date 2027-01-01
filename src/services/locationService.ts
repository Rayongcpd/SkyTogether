import type { LocationHistoryEntry } from "../types";

export type BrowserLocationResult =
  | { ok: true; lat: number; lng: number; accuracy: number | null }
  | { ok: false; code: "unavailable" | "denied" | "timeout" | "error"; message: string };

export interface GroupedLocationVisit {
  id: string;
  profileId: string;
  name: string;
  lat: number;
  lng: number;
  placeName: string;
  firstAt: number;
  lastAt: number;
  count: number;
  entries: LocationHistoryEntry[];
}

export interface LocationHistoryDayGroup {
  dayKey: string;
  dayLabel: string;
  visits: GroupedLocationVisit[];
}

const TH_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค."
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getLocalDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDayLabelTh(date: Date, now: number): string {
  const nowDate = new Date(now);
  const diffDays = Math.round((startOfLocalDay(nowDate) - startOfLocalDay(date)) / 86_400_000);
  if (diffDays === 0) return "วันนี้";
  if (diffDays === 1) return "เมื่อวาน";
  return `${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]}`;
}

export function formatClockHm(ts: number): string {
  if (!Number.isFinite(ts)) return "";
  const date = new Date(ts);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatVisitTimeRange(firstAt: number, lastAt: number): string {
  const first = formatClockHm(firstAt);
  const last = formatClockHm(lastAt);
  if (!first) return last;
  if (!last || first === last) return first;
  return `${first}–${last}`;
}

export function formatCompactPlaceLabel(placeName: string): string {
  return placeName.trim().replace(/,\s*จังหวัด/g, ", ");
}

const SAME_STAY_DISTANCE_METERS = 500;

function isSameStay(prev: GroupedLocationVisit, entry: LocationHistoryEntry): boolean {
  const prevPlace = prev.placeName.trim().toLowerCase();
  const nextPlace = entry.placeName.trim().toLowerCase();
  if (prevPlace && nextPlace && prevPlace === nextPlace) {
    return true;
  }
  return haversineMeters(prev.lat, prev.lng, entry.lat, entry.lng) <= SAME_STAY_DISTANCE_METERS;
}

/**
 * Group raw visit history records by calendar day and merge consecutive visits
 * by the same member at the same place into a single clean stay card.
 */
export function groupLocationHistory(
  entries: LocationHistoryEntry[],
  now: number = Date.now()
): LocationHistoryDayGroup[] {
  if (!Array.isArray(entries) || entries.length === 0) return [];

  const sorted = [...entries].sort((a, b) => b.recordedAt - a.recordedAt);
  const groups: LocationHistoryDayGroup[] = [];
  const groupByDay = new Map<string, LocationHistoryDayGroup>();
  const activeByDayAndProfile = new Map<string, Map<string, GroupedLocationVisit>>();

  for (const entry of sorted) {
    const date = new Date(entry.recordedAt);
    const dayKey = getLocalDayKey(date);

    let dayGroup = groupByDay.get(dayKey);
    if (!dayGroup) {
      dayGroup = {
        dayKey,
        dayLabel: formatDayLabelTh(date, now),
        visits: []
      };
      groupByDay.set(dayKey, dayGroup);
      groups.push(dayGroup);
    }

    let activeByProfile = activeByDayAndProfile.get(dayKey);
    if (!activeByProfile) {
      activeByProfile = new Map<string, GroupedLocationVisit>();
      activeByDayAndProfile.set(dayKey, activeByProfile);
    }

    const prev = activeByProfile.get(entry.profileId);
    if (prev && isSameStay(prev, entry)) {
      prev.count += 1;
      prev.firstAt = Math.min(prev.firstAt, entry.recordedAt);
      prev.lastAt = Math.max(prev.lastAt, entry.recordedAt);
      prev.entries.push(entry);
      if (!prev.placeName && entry.placeName) {
        prev.placeName = entry.placeName;
      }
      continue;
    }

    const visit: GroupedLocationVisit = {
      id: entry.id,
      profileId: entry.profileId,
      name: entry.name,
      lat: entry.lat,
      lng: entry.lng,
      placeName: entry.placeName,
      firstAt: entry.recordedAt,
      lastAt: entry.recordedAt,
      count: 1,
      entries: [entry]
    };
    activeByProfile.set(entry.profileId, visit);
    dayGroup.visits.push(visit);
  }

  return groups;
}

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
  return `${Math.round(meters / 1000).toLocaleString("en-US")} กม.`;
}

/**
 * Generate points along a smooth quadratic Bézier arc between two coordinates.
 */
export function buildCurvedArcPoints(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  segments = 28
): Array<[number, number]> {
  const safeSegments = Math.max(2, Math.floor(segments));
  const midLat = (lat1 + lat2) * 0.5;
  const midLng = (lng1 + lng2) * 0.5;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const chordLen = Math.hypot(dLat, dLng);

  if (chordLen < 1e-6) {
    return [
      [lat1, lng1],
      [lat2, lng2]
    ];
  }

  let nx = -dLat / chordLen;
  let ny = dLng / chordLen;
  // Bias the arc gently eastward/upward for a pleasing curve on north-south and east-west spans
  if (ny < 0 || (Math.abs(ny) < 1e-4 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }

  const offset = Math.min(chordLen * 0.18, 6);
  const ctrlLat = Math.max(-85, Math.min(85, midLat + ny * offset));
  const ctrlLng = midLng + nx * offset;

  const points: Array<[number, number]> = [];
  for (let i = 0; i <= safeSegments; i++) {
    const t = i / safeSegments;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * ctrlLat + t * t * lat2;
    const lng = inv * inv * lng1 + 2 * inv * t * ctrlLng + t * t * lng2;
    points.push([Math.max(-85, Math.min(85, lat)), lng]);
  }
  points[0] = [lat1, lng1];
  points[points.length - 1] = [lat2, lng2];
  return points;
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
 * Build a keyless Google Maps URL that drops a pin at the given coordinates.
 */
export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/**
 * Build a keyless Google Maps URL centered on the given viewport and zoom level.
 */
export function buildGoogleMapsViewportUrl(
  lat: number,
  lng: number,
  zoom: number,
  satellite = false
): string {
  const clampedZoom = Math.min(21, Math.max(1, Math.round(zoom)));
  const basemapParam = satellite ? "&basemap=satellite" : "";
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${lat.toFixed(6)},${lng.toFixed(6)}&zoom=${clampedZoom}${basemapParam}`;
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
