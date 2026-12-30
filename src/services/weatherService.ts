export interface LocalWeather {
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
  emoji: string;
  labelTh: string;
}

export interface WeatherClientOptions {
  fetchImpl?: typeof fetch;
  cacheTtlMs?: number;
  timeoutMs?: number;
}

export interface WeatherClient {
  getCached(lat: number, lng: number): LocalWeather | null;
  fetchWeather(lat: number, lng: number): Promise<LocalWeather | null>;
}

/**
 * Map a WMO weather code (Open-Meteo) to a compact Thai description and emoji.
 */
export function describeWmoWeatherTh(
  code: number,
  isDay: boolean
): { emoji: string; labelTh: string } {
  if (code === 0) {
    return isDay
      ? { emoji: "☀️", labelTh: "ท้องฟ้าแจ่มใส" }
      : { emoji: "🌙", labelTh: "ท้องฟ้าโปร่ง" };
  }
  if (code === 1 || code === 2) {
    return isDay
      ? { emoji: "🌤️", labelTh: "มีเมฆบางส่วน" }
      : { emoji: "☁️", labelTh: "มีเมฆบางส่วน" };
  }
  if (code === 3) {
    return { emoji: "☁️", labelTh: "มีเมฆมาก" };
  }
  if (code === 45 || code === 48) {
    return { emoji: "🌫️", labelTh: "มีหมอก" };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return { emoji: "🌦️", labelTh: "ฝนปรอย ๆ" };
  }
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return { emoji: "🌧️", labelTh: "มีฝนตก" };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return { emoji: "❄️", labelTh: "หิมะตก" };
  }
  if ([95, 96, 99].includes(code)) {
    return { emoji: "⛈️", labelTh: "ฝนฟ้าคะนอง" };
  }
  return { emoji: isDay ? "🌤️" : "🌙", labelTh: "" };
}

export function formatWeatherBadgeTh(weather: LocalWeather): string {
  const temp = `${Math.round(weather.temperatureC)}°C`;
  return weather.labelTh ? `${weather.emoji} ${temp} · ${weather.labelTh}` : `${weather.emoji} ${temp}`;
}

/**
 * Lightweight keyless weather client powered by Open-Meteo with 15-minute grid caching.
 */
export function createWeatherClient(options: WeatherClientOptions = {}): WeatherClient {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const cacheTtlMs = options.cacheTtlMs ?? 15 * 60 * 1000;
  const timeoutMs = options.timeoutMs ?? 5000;

  const cache = new Map<string, { value: LocalWeather; expiresAt: number }>();
  const inflight = new Map<string, Promise<LocalWeather | null>>();

  function keyFor(lat: number, lng: number): string {
    return `${lat.toFixed(2)},${lng.toFixed(2)}`;
  }

  function getCached(lat: number, lng: number): LocalWeather | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const key = keyFor(lat, lng);
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  async function fetchWeather(lat: number, lng: number): Promise<LocalWeather | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (typeof fetchImpl !== "function") return null;

    const cached = getCached(lat, lng);
    if (cached) return cached;

    const key = keyFor(lat, lng);
    const existing = inflight.get(key);
    if (existing) return existing;

    const promise = (async (): Promise<LocalWeather | null> => {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const url =
          `https://api.open-meteo.com/v1/forecast` +
          `?latitude=${encodeURIComponent(lat)}` +
          `&longitude=${encodeURIComponent(lng)}` +
          `&current=temperature_2m,weather_code,is_day&timezone=auto`;
        const res = await fetchImpl(url, {
          headers: { Accept: "application/json" },
          ...(controller ? { signal: controller.signal } : {})
        });
        if (!res || !res.ok) return null;
        const data = (await res.json()) as {
          current?: { temperature_2m?: unknown; weather_code?: unknown; is_day?: unknown };
        };
        const temp = Number(data?.current?.temperature_2m);
        const code = Number(data?.current?.weather_code);
        if (!Number.isFinite(temp) || !Number.isFinite(code)) return null;
        const isDay = Number(data?.current?.is_day) === 1;
        const { emoji, labelTh } = describeWmoWeatherTh(code, isDay);
        const weather: LocalWeather = {
          temperatureC: temp,
          weatherCode: code,
          isDay,
          emoji,
          labelTh
        };
        cache.set(key, { value: weather, expiresAt: Date.now() + cacheTtlMs });
        return weather;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  return { getCached, fetchWeather };
}
