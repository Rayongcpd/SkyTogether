const MAX_PLACE_NAME_LEN = 64;

function cleanPart(raw) {
  return String(raw ?? "").trim();
}

function truncatePlaceName(raw) {
  return cleanPart(raw).slice(0, MAX_PLACE_NAME_LEN);
}

/**
 * Format a compact Thai/English neighborhood/district/province label from an OSM Nominatim reverse-geocode payload.
 */
export function formatPlaceNameFromNominatim(data) {
  if (!data || typeof data !== "object") return "";
  const addr = data.address && typeof data.address === "object" ? data.address : null;

  if (addr) {
    const areaCandidates = [
      addr.suburb,
      addr.neighbourhood,
      addr.quarter,
      addr.village,
      addr.town,
      addr.city_district,
      addr.district,
      addr.county,
      addr.municipality
    ];
    const regionCandidates = [addr.province, addr.state, addr.city];

    const area = areaCandidates.map(cleanPart).find(Boolean) ?? "";
    const region = regionCandidates.map(cleanPart).find(Boolean) ?? "";

    if (area && region) {
      const areaLower = area.toLowerCase();
      const regionLower = region.toLowerCase();
      if (areaLower === regionLower) {
        return truncatePlaceName(area);
      }
      return truncatePlaceName(`${area}, ${region}`);
    }
    if (area) return truncatePlaceName(area);
    if (region) return truncatePlaceName(region);
  }

  const displayName = cleanPart(data.display_name);
  if (!displayName) return "";
  const parts = displayName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 2);
  return truncatePlaceName(parts.join(", "));
}

/**
 * Free server-side reverse geocoder powered by OpenStreetMap Nominatim with grid-cell caching and in-flight dedup.
 */
export function createReverseGeocoder(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const cacheTtlMs = options.cacheTtlMs ?? 24 * 60 * 60 * 1000;
  const timeoutMs = options.timeoutMs ?? 3500;
  const maxCacheSize = options.maxCacheSize ?? 500;
  const userAgent = options.userAgent ?? "SkyTogether/1.0 (https://skytogether.onrender.com)";

  /** @type {Map<string, { value: string, expiresAt: number }>} */
  const cache = new Map();
  /** @type {Map<string, Promise<string>>} */
  const inflight = new Map();

  function setCache(key, value) {
    if (cache.size >= maxCacheSize) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, { value, expiresAt: Date.now() + cacheTtlMs });
  }

  async function reverseGeocode(lat, lng) {
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return "";
    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return "";
    if (typeof fetchImpl !== "function") return "";

    const key = `${latNum.toFixed(3)},${lngNum.toFixed(3)}`;
    const now = Date.now();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    if (cached) cache.delete(key);

    const existingPromise = inflight.get(key);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      if (timer && typeof timer.unref === "function") timer.unref();
      try {
        const url =
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
          `&lat=${encodeURIComponent(latNum)}` +
          `&lon=${encodeURIComponent(lngNum)}` +
          `&zoom=14&addressdetails=1&accept-language=th,en`;
        const res = await fetchImpl(url, {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/json"
          },
          ...(controller ? { signal: controller.signal } : {})
        });
        if (!res || !res.ok) return "";
        const data = await res.json();
        const placeName = formatPlaceNameFromNominatim(data);
        if (placeName) {
          setCache(key, placeName);
        }
        return placeName;
      } catch {
        return "";
      } finally {
        if (timer) clearTimeout(timer);
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  return { reverseGeocode };
}
