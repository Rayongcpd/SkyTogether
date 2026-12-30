const MAX_PLACE_NAME_LEN = 64;

function cleanPart(raw) {
  return String(raw ?? "").trim();
}

function truncatePlaceName(raw) {
  return cleanPart(raw).slice(0, MAX_PLACE_NAME_LEN);
}

function stripProvincePrefix(raw) {
  return cleanPart(raw).replace(/^(จังหวัด|จ\.)\s*/i, "").trim().toLowerCase();
}

function combineAreaRegion(area, region) {
  const cleanArea = cleanPart(area);
  const cleanRegion = cleanPart(region);

  if (cleanArea && cleanRegion) {
    const areaKey = stripProvincePrefix(cleanArea);
    const regionKey = stripProvincePrefix(cleanRegion);
    if (areaKey && areaKey === regionKey) {
      return truncatePlaceName(
        cleanRegion.length >= cleanArea.length ? cleanRegion : cleanArea
      );
    }
    return truncatePlaceName(`${cleanArea}, ${cleanRegion}`);
  }
  if (cleanArea) return truncatePlaceName(cleanArea);
  if (cleanRegion) return truncatePlaceName(cleanRegion);
  return "";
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

    const combined = combineAreaRegion(area, region);
    if (combined) return combined;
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
 * Format a compact Thai/English locality/province label from a BigDataCloud reverse-geocode payload.
 */
export function formatPlaceNameFromBigDataCloud(data) {
  if (!data || typeof data !== "object") return "";
  const area = cleanPart(data.locality) || cleanPart(data.city);
  const region = cleanPart(data.principalSubdivision) || cleanPart(data.city);
  return combineAreaRegion(area, region);
}

/**
 * Free server-side reverse geocoder powered by OpenStreetMap Nominatim with BigDataCloud fallback,
 * grid-cell caching, and in-flight deduplication.
 */
export function createReverseGeocoder(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const cacheTtlMs = options.cacheTtlMs ?? 24 * 60 * 60 * 1000;
  const timeoutMs = options.timeoutMs ?? 6000;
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

  async function fetchJsonWithTimeout(url, headers = {}) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    if (timer && typeof timer.unref === "function") timer.unref();
    try {
      const res = await fetchImpl(url, {
        headers: {
          Accept: "application/json",
          ...headers
        },
        ...(controller ? { signal: controller.signal } : {})
      });
      if (!res || !res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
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
      try {
        const nominatimUrl =
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
          `&lat=${encodeURIComponent(latNum)}` +
          `&lon=${encodeURIComponent(lngNum)}` +
          `&zoom=14&addressdetails=1&accept-language=th,en`;
        const nominatimData = await fetchJsonWithTimeout(nominatimUrl, {
          "User-Agent": userAgent
        });
        let placeName = formatPlaceNameFromNominatim(nominatimData);

        if (!placeName) {
          const bdcUrl =
            `https://api.bigdatacloud.net/data/reverse-geocode-client` +
            `?latitude=${encodeURIComponent(latNum)}` +
            `&longitude=${encodeURIComponent(lngNum)}` +
            `&localityLanguage=th`;
          const bdcData = await fetchJsonWithTimeout(bdcUrl);
          placeName = formatPlaceNameFromBigDataCloud(bdcData);
        }

        if (placeName) {
          setCache(key, placeName);
        }
        return placeName;
      } finally {
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  return { reverseGeocode };
}
