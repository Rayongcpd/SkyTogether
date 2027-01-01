import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatStatusTimestampTh } from "../config/statuses";
import {
  buildCurvedArcPoints,
  buildGoogleMapsPinUrl,
  buildGoogleMapsViewportUrl,
  formatClockHm,
  formatCompactPlaceLabel,
  formatDistanceTh,
  formatVisitTimeRange,
  groupLocationHistory,
  haversineMeters,
  type LocationHistoryDayGroup
} from "../services/locationService";
import {
  createWeatherClient,
  formatWeatherBadgeTh,
  type LocalWeather
} from "../services/weatherService";
import type { LocationHistoryEntry, MemberLocation, MemberStatus, RoomState } from "../types";

export type GpsStatusKind = "idle" | "loading" | "ok" | "error";

export interface RoomMapElements {
  tabLive: HTMLButtonElement;
  tabHistory: HTMLButtonElement;
  panelLive: HTMLElement;
  panelHistory: HTMLElement;
  canvas: HTMLElement;
  distancePill: HTMLButtonElement;
  themeToggleBtn: HTMLButtonElement;
  openGoogleBtn: HTMLAnchorElement;
  gpsStatus: HTMLElement;
  refreshBtn: HTMLButtonElement;
  fitBtn: HTMLButtonElement;
  memberCards: HTMLElement;
  historyFilters: HTMLElement;
  historyList: HTMLElement;
}

export interface RoomMapController {
  show(state: RoomState): void;
  update(state: RoomState): void;
  fitAll(): void;
  setGpsStatus(kind: GpsStatusKind, text: string): void;
  reset(): void;
  dispose(): void;
}

const MAP_THEME_STORAGE_KEY = "skytogether-map-theme";
type MapTheme = "light" | "dark" | "hybrid";
const MAP_THEME_ORDER: MapTheme[] = ["light", "dark", "hybrid"];

const MAP_THEME_META: Record<MapTheme, { label: string; title: string; ariaLabel: string }> = {
  light: {
    label: "☀️ สว่าง",
    title: "แตะเพื่อสลับเป็นโหมดมืด",
    ariaLabel: "โหมดแผนที่: สว่าง แตะเพื่อสลับเป็นโหมดมืด"
  },
  dark: {
    label: "🌙 มืด",
    title: "แตะเพื่อสลับเป็นโหมดดาวเทียม (Hybrid)",
    ariaLabel: "โหมดแผนที่: มืด แตะเพื่อสลับเป็นโหมดดาวเทียม"
  },
  hybrid: {
    label: "🛰️ ดาวเทียม",
    title: "แตะเพื่อสลับเป็นโหมดสว่าง",
    ariaLabel: "โหมดแผนที่: ดาวเทียม แตะเพื่อสลับเป็นโหมดสว่าง"
  }
};

const DEFAULT_CENTER: [number, number] = [13.7563, 100.5018];
const DEFAULT_ZOOM = 6;
const MEMBER_COLORS = [
  "#ffc864", // gold (self preferred)
  "#48f5b5", // mint
  "#7eb6ff", // sky blue
  "#ff8fb1", // rose
  "#c69cff", // amethyst
  "#ffd199", // peach
  "#73e6ff"  // cyan
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

function formatShortTime(ts: number): string {
  const formatted = formatStatusTimestampTh(ts);
  if (formatted.relative) return `${formatted.relative} · ${formatted.primary}`;
  return formatted.primary || "";
}

function getProfileColor(
  profileId: string,
  selfProfileId: string | null,
  colorMap: Map<string, string>
): string {
  if (selfProfileId && profileId === selfProfileId) {
    return MEMBER_COLORS[0];
  }
  const existing = colorMap.get(profileId);
  if (existing) return existing;
  const idx = 1 + (colorMap.size % (MEMBER_COLORS.length - 1));
  const color = MEMBER_COLORS[idx];
  colorMap.set(profileId, color);
  return color;
}

const GOOGLE_MAPS_PIN_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path fill="#ea4335" d="M12 2.5C8.41 2.5 5.5 5.41 5.5 9c0 4.88 6.5 12.5 6.5 12.5S18.5 13.88 18.5 9c0-3.59-2.91-6.5-6.5-6.5z"/>' +
  '<circle cx="12" cy="9" r="2.5" fill="#ffffff"/>' +
  "</svg>";

function buildGoogleMapsLinkHtml(lat: number, lng: number, label: string): string {
  const url = escapeHtml(buildGoogleMapsPinUrl(lat, lng));
  const safeLabel = escapeHtml(label);
  return `<a class="map-gmaps-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${safeLabel}" title="เปิดใน Google Maps">${GOOGLE_MAPS_PIN_SVG}</a>`;
}

function buildMemberPopupHtml(
  loc: MemberLocation,
  status: MemberStatus | undefined,
  weather: LocalWeather | null,
  isSelf: boolean
): string {
  const name = escapeHtml(loc.name + (isSelf ? " (ฉัน)" : ""));
  const presenceLabel = loc.online ? "ออนไลน์" : "ออฟไลน์";
  const place = escapeHtml(loc.placeName || formatCoords(loc.lat, loc.lng));
  const timeText = escapeHtml(formatShortTime(loc.updatedAt));
  const statusLine = status?.text
    ? `<div class="sky-popup-status">${escapeHtml(`${status.emoji} ${status.text}`)}</div>`
    : "";
  const weatherLine = weather
    ? `<div class="sky-popup-weather">${escapeHtml(formatWeatherBadgeTh(weather))}</div>`
    : "";
  const accuracyLine =
    typeof loc.accuracy === "number" && loc.accuracy > 0
      ? `<span class="sky-popup-acc">±${Math.round(loc.accuracy)} ม.</span>`
      : "";
  const gmapsLink = buildGoogleMapsLinkHtml(
    loc.lat,
    loc.lng,
    `เปิดตำแหน่งของ ${loc.name} ใน Google Maps`
  );
  return `
    <div class="sky-popup">
      <div class="sky-popup-head">
        <span class="sky-popup-name">${name}</span>
        <span class="sky-popup-pill ${loc.online ? "online" : "offline"}">${presenceLabel}</span>
      </div>
      ${statusLine}
      <div class="sky-popup-place">📍 ${place}</div>
      ${weatherLine}
      <div class="sky-popup-meta"><span>${timeText}</span><span class="sky-popup-meta-right">${accuracyLine}${gmapsLink}</span></div>
    </div>
  `;
}

function buildHistoryPopupHtml(entry: LocationHistoryEntry, isSelf: boolean): string {
  const name = escapeHtml(entry.name + (isSelf ? " (ฉัน)" : ""));
  const place = escapeHtml(entry.placeName || formatCoords(entry.lat, entry.lng));
  const formatted = formatStatusTimestampTh(entry.recordedAt);
  const fullTime = escapeHtml(formatted.full || formatted.primary);
  const gmapsLink = buildGoogleMapsLinkHtml(
    entry.lat,
    entry.lng,
    `เปิดประวัติตำแหน่งของ ${entry.name} ใน Google Maps`
  );
  return `
    <div class="sky-popup">
      <div class="sky-popup-head">
        <span class="sky-popup-name">${name}</span>
        <span class="sky-popup-pill history">ประวัติ</span>
      </div>
      <div class="sky-popup-place">📍 ${place}</div>
      <div class="sky-popup-meta"><span>${fullTime}</span>${gmapsLink}</div>
    </div>
  `;
}

export function createRoomMapController(elements: RoomMapElements): RoomMapController {
  const weatherClient = createWeatherClient();
  let map: L.Map | null = null;
  let osmTileLayer: L.TileLayer | null = null;
  let hybridTileGroup: L.LayerGroup | null = null;
  let arcLayer: L.LayerGroup | null = null;
  let historyDotsLayer: L.LayerGroup | null = null;
  let memberMarkersLayer: L.LayerGroup | null = null;
  let hasAutoFitted = false;
  let selectedProfileId: string | null = null;
  let subView: "live" | "history" = "live";
  let arcVisible = false;
  let mapTheme: MapTheme = "light";
  try {
    const savedTheme = localStorage.getItem(MAP_THEME_STORAGE_KEY);
    if (savedTheme === "dark" || savedTheme === "light" || savedTheme === "hybrid") {
      mapTheme = savedTheme;
    }
  } catch {
    // Ignore storage access errors
  }
  let focusedHistoryEntry: LocationHistoryEntry | null = null;
  let latestState: RoomState | null = null;
  const colorMap = new Map<string, string>();
  const memberMarkerMap = new Map<string, L.Marker>();
  const historyMarkerMap = new Map<string, L.CircleMarker>();
  const openDayKeys = new Set<string>();
  const closedDayKeys = new Set<string>();
  const expandedLimitDays = new Set<string>();
  const expandedVisitIds = new Set<string>();
  const DAY_INITIAL_ROWS = 5;

  function syncTileLayers(): void {
    if (!map) return;
    if (mapTheme === "hybrid") {
      if (osmTileLayer && map.hasLayer(osmTileLayer)) {
        map.removeLayer(osmTileLayer);
      }
      if (!hybridTileGroup) {
        hybridTileGroup = L.layerGroup([
          L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            {
              maxZoom: 19,
              maxNativeZoom: 17,
              attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>'
            }
          ),
          L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
            {
              maxZoom: 19,
              opacity: 0.78
            }
          ),
          L.tileLayer(
            "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            {
              maxZoom: 19,
              opacity: 0.95
            }
          )
        ]);
      }
      if (!map.hasLayer(hybridTileGroup)) {
        hybridTileGroup.addTo(map);
      }
      return;
    }

    if (hybridTileGroup && map.hasLayer(hybridTileGroup)) {
      map.removeLayer(hybridTileGroup);
    }
    if (!osmTileLayer) {
      osmTileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        className: "sky-osm-tiles",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      });
    }
    if (!map.hasLayer(osmTileLayer)) {
      osmTileLayer.addTo(map);
    }
  }

  function syncOpenGoogleHref(): void {
    if (focusedHistoryEntry) {
      elements.openGoogleBtn.href = buildGoogleMapsPinUrl(
        focusedHistoryEntry.lat,
        focusedHistoryEntry.lng
      );
      return;
    }
    if (map) {
      const center = map.getCenter();
      elements.openGoogleBtn.href = buildGoogleMapsViewportUrl(
        center.lat,
        center.lng,
        map.getZoom(),
        mapTheme === "hybrid"
      );
      return;
    }
    elements.openGoogleBtn.href = buildGoogleMapsViewportUrl(
      DEFAULT_CENTER[0],
      DEFAULT_CENTER[1],
      DEFAULT_ZOOM,
      mapTheme === "hybrid"
    );
  }

  function applyMapTheme(theme: MapTheme, persist = true): void {
    mapTheme = theme;
    const meta = MAP_THEME_META[theme];
    elements.canvas.classList.toggle("is-light", theme === "light");
    elements.canvas.classList.toggle("is-dark", theme === "dark");
    elements.canvas.classList.toggle("is-hybrid", theme === "hybrid");
    elements.themeToggleBtn.textContent = meta.label;
    elements.themeToggleBtn.dataset.theme = theme;
    elements.themeToggleBtn.setAttribute("aria-label", meta.ariaLabel);
    elements.themeToggleBtn.removeAttribute("aria-pressed");
    elements.themeToggleBtn.title = meta.title;
    syncTileLayers();
    syncOpenGoogleHref();
    if (persist) {
      try {
        localStorage.setItem(MAP_THEME_STORAGE_KEY, theme);
      } catch {
        // Ignore storage write errors
      }
    }
    if (latestState) {
      renderDistanceAndArc(latestState);
    }
  }

  applyMapTheme(mapTheme, false);
  elements.themeToggleBtn.addEventListener("click", () => {
    const nextIndex = (MAP_THEME_ORDER.indexOf(mapTheme) + 1) % MAP_THEME_ORDER.length;
    applyMapTheme(MAP_THEME_ORDER[nextIndex]);
  });
  elements.openGoogleBtn.addEventListener("click", syncOpenGoogleHref);

  function clearFocusedHistory(): void {
    focusedHistoryEntry = null;
    historyDotsLayer?.clearLayers();
    historyMarkerMap.clear();
    map?.closePopup();
    syncOpenGoogleHref();
  }

  function setSubView(view: "live" | "history", onLiveReady?: () => void): void {
    subView = view;
    const isLive = view === "live";
    elements.tabLive.classList.toggle("active", isLive);
    elements.tabLive.setAttribute("aria-selected", String(isLive));
    elements.tabHistory.classList.toggle("active", !isLive);
    elements.tabHistory.setAttribute("aria-selected", String(!isLive));
    elements.panelLive.style.display = isLive ? "flex" : "none";
    elements.panelHistory.style.display = isLive ? "none" : "flex";

    if (isLive) {
      ensureMap();
      if (latestState) {
        renderMapLayers(latestState);
      }
      window.requestAnimationFrame(() => {
        if (!map) return;
        map.invalidateSize();
        onLiveReady?.();
      });
    }
  }

  elements.tabLive.addEventListener("click", () => {
    clearFocusedHistory();
    setSubView("live", () => {
      if (latestState) fitAllInternal(latestState);
    });
  });
  elements.tabHistory.addEventListener("click", () => {
    clearFocusedHistory();
    setSubView("history");
  });

  function ensureMap(): L.Map {
    if (map) return map;
    map = L.map(elements.canvas, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: true,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      inertia: true,
      inertiaDeceleration: 2400
    });

    syncTileLayers();

    arcLayer = L.layerGroup().addTo(map);
    historyDotsLayer = L.layerGroup().addTo(map);
    memberMarkersLayer = L.layerGroup().addTo(map);
    map.on("moveend zoomend", syncOpenGoogleHref);
    syncOpenGoogleHref();
    return map;
  }

  function findDistancePair(state: RoomState): [MemberLocation, MemberLocation] | null {
    if (state.locations.length < 2) return null;
    if (state.profileId) {
      const selfLoc = state.locations.find((loc) => loc.profileId === state.profileId);
      const otherLoc = state.locations.find((loc) => loc.profileId !== state.profileId);
      if (selfLoc && otherLoc) return [selfLoc, otherLoc];
    }
    return [state.locations[0], state.locations[1]];
  }

  function renderDistanceAndArc(state: RoomState): void {
    arcLayer?.clearLayers();
    const pair = findDistancePair(state);
    if (!pair) {
      elements.distancePill.style.display = "none";
      return;
    }
    const [a, b] = pair;
    const distMeters = haversineMeters(a.lat, a.lng, b.lat, b.lng);
    const distText = formatDistanceTh(distMeters);
    elements.distancePill.textContent = arcVisible
      ? `✨ ห่างกัน ${distText}`
      : `ห่างกัน ${distText}`;
    elements.distancePill.classList.toggle("active", arcVisible);
    elements.distancePill.setAttribute("aria-pressed", String(arcVisible));
    elements.distancePill.title = arcVisible
      ? "แตะเพื่อซ่อนเส้นเชื่อมสีทอง"
      : "แตะเพื่อแสดงเส้นเชื่อมสีทอง";
    elements.distancePill.style.display = "inline-flex";

    if (arcVisible && map && arcLayer && distMeters >= 200) {
      const points = buildCurvedArcPoints(a.lat, a.lng, b.lat, b.lng);
      const isLight = mapTheme === "light";
      L.polyline(points, {
        color: isLight ? "#b86b00" : "#ffc864",
        weight: 5,
        opacity: isLight ? 0.22 : 0.16,
        interactive: false
      }).addTo(arcLayer);
      L.polyline(points, {
        color: isLight ? "#d97706" : "#ffd98a",
        weight: 1.8,
        opacity: isLight ? 0.88 : 0.78,
        dashArray: "5 7",
        interactive: false
      }).addTo(arcLayer);
    }
  }

  function refreshWeatherForLocations(state: RoomState): void {
    if (state.locations.length === 0) return;
    for (const loc of state.locations) {
      if (weatherClient.getCached(loc.lat, loc.lng)) continue;
      const targetProfileId = loc.profileId;
      void weatherClient.fetchWeather(loc.lat, loc.lng).then((weather) => {
        if (!weather || !latestState) return;
        renderMemberCards(latestState);
        const marker = memberMarkerMap.get(targetProfileId);
        const liveLoc = latestState.locations.find((item) => item.profileId === targetProfileId);
        if (marker && liveLoc) {
          const isSelf = Boolean(latestState.profileId && liveLoc.profileId === latestState.profileId);
          const status = latestState.statuses.find((s) => s.profileId === liveLoc.profileId);
          marker.setPopupContent(buildMemberPopupHtml(liveLoc, status, weather, isSelf));
        }
      });
    }
  }

  function renderMemberCards(state: RoomState): void {
    elements.memberCards.innerHTML = "";
    if (!state.locations.length) {
      const empty = document.createElement("div");
      empty.className = "map-empty-note";
      empty.textContent = "ยังไม่มีพิกัดสมาชิกในห้อง กดอนุญาต GPS หรือกด \"อัปเดตพิกัด\" เพื่อปักหมุด";
      elements.memberCards.appendChild(empty);
      return;
    }

    state.locations.forEach((loc) => {
      const isSelf = Boolean(state.profileId && loc.profileId === state.profileId);
      const color = getProfileColor(loc.profileId, state.profileId, colorMap);

      const card = document.createElement("div");
      card.setAttribute("role", "button");
      card.tabIndex = 0;
      card.className = `map-member-card${isSelf ? " is-self" : ""}${loc.online ? " is-online" : ""}`;

      const top = document.createElement("div");
      top.className = "map-member-card-top";

      const dot = document.createElement("span");
      dot.className = "map-member-dot";
      dot.style.background = color;
      top.appendChild(dot);

      const name = document.createElement("span");
      name.className = "map-member-name";
      name.textContent = loc.name + (isSelf ? " (ฉัน)" : "");
      top.appendChild(name);

      const stateTag = document.createElement("span");
      stateTag.className = `map-member-state ${loc.online ? "online" : "offline"}`;
      stateTag.textContent = loc.online ? "ออนไลน์" : "ออฟไลน์";
      top.appendChild(stateTag);

      const place = document.createElement("div");
      place.className = "map-member-place";
      place.textContent = loc.placeName || formatCoords(loc.lat, loc.lng);

      const weather = weatherClient.getCached(loc.lat, loc.lng);
      const foot = document.createElement("div");
      foot.className = "map-member-foot";

      const time = document.createElement("div");
      time.className = "map-member-time";
      time.textContent = formatShortTime(loc.updatedAt);

      const gmapsLink = document.createElement("a");
      gmapsLink.className = "map-gmaps-link";
      gmapsLink.href = buildGoogleMapsPinUrl(loc.lat, loc.lng);
      gmapsLink.target = "_blank";
      gmapsLink.rel = "noopener noreferrer";
      gmapsLink.setAttribute("aria-label", `เปิดตำแหน่งของ ${loc.name} ใน Google Maps`);
      gmapsLink.title = "เปิดใน Google Maps";
      gmapsLink.innerHTML = GOOGLE_MAPS_PIN_SVG;
      gmapsLink.addEventListener("click", (e) => {
        e.stopPropagation();
      });

      foot.appendChild(time);
      foot.appendChild(gmapsLink);

      card.appendChild(top);
      card.appendChild(place);
      if (weather) {
        const weatherEl = document.createElement("div");
        weatherEl.className = "map-member-weather";
        weatherEl.textContent = formatWeatherBadgeTh(weather);
        card.appendChild(weatherEl);
      }
      card.appendChild(foot);

      const focusMember = (): void => {
        clearFocusedHistory();
        if (!map) return;
        const nextZoom = Math.max(map.getZoom(), 14);
        map.flyTo([loc.lat, loc.lng], nextZoom, { duration: 0.55, easeLinearity: 0.22 });
      };

      card.addEventListener("click", focusMember);
      card.addEventListener("keydown", (e) => {
        if ((e.target as HTMLElement | null)?.closest(".map-gmaps-link")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          focusMember();
        }
      });

      elements.memberCards.appendChild(card);
    });
  }

  function renderHistoryFilters(state: RoomState): void {
    elements.historyFilters.innerHTML = "";
    const people = new Map<string, string>();
    for (const entry of state.locationHistory) {
      if (!people.has(entry.profileId)) {
        people.set(entry.profileId, entry.name);
      }
    }
    if (people.size === 0) {
      for (const loc of state.locations) {
        people.set(loc.profileId, loc.name);
      }
    }

    const sortedPeople = Array.from(people.entries()).sort(([idA], [idB]) => {
      const aSelf = Boolean(state.profileId && idA === state.profileId);
      const bSelf = Boolean(state.profileId && idB === state.profileId);
      if (aSelf !== bSelf) return aSelf ? 1 : -1;
      return 0;
    });

    if (sortedPeople.length === 0) {
      selectedProfileId = null;
      return;
    }

    if (!selectedProfileId || !people.has(selectedProfileId)) {
      selectedProfileId = sortedPeople[0][0];
    }

    if (sortedPeople.length <= 1) {
      return;
    }

    sortedPeople.forEach(([profileId, name]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `map-filter-chip${selectedProfileId === profileId ? " active" : ""}`;

      const dot = document.createElement("span");
      dot.className = "map-filter-dot";
      dot.style.background = getProfileColor(profileId, state.profileId, colorMap);
      btn.appendChild(dot);

      const isSelf = Boolean(state.profileId && profileId === state.profileId);
      const label = document.createElement("span");
      label.textContent = name + (isSelf ? " (ฉัน)" : "");
      btn.appendChild(label);

      btn.addEventListener("click", () => {
        if (selectedProfileId === profileId) return;
        selectedProfileId = profileId;
        openDayKeys.clear();
        closedDayKeys.clear();
        expandedLimitDays.clear();
        expandedVisitIds.clear();
        if (latestState) renderAll(latestState);
      });
      elements.historyFilters.appendChild(btn);
    });
  }

  function flyToHistoryEntry(entry: LocationHistoryEntry): void {
    focusedHistoryEntry = entry;
    syncOpenGoogleHref();
    setSubView("live", () => {
      if (!map) return;
      const nextZoom = Math.max(map.getZoom(), 14);
      map.flyTo([entry.lat, entry.lng], nextZoom, { duration: 0.55, easeLinearity: 0.22 });
    });
  }

  function renderHistoryList(dayGroups: LocationHistoryDayGroup[]): void {
    elements.historyList.innerHTML = "";
    if (!dayGroups.length) {
      const empty = document.createElement("div");
      empty.className = "map-empty-note";
      empty.textContent = "ยังไม่มีประวัติการเข้าเว็บที่บันทึกไว้";
      elements.historyList.appendChild(empty);
      return;
    }

    dayGroups.forEach((dayGroup, idx) => {
      const isDefaultOpen = idx === 0;
      const isOpen = isDefaultOpen
        ? !closedDayKeys.has(dayGroup.dayKey)
        : openDayKeys.has(dayGroup.dayKey);

      const section = document.createElement("div");
      section.className = "map-history-day";

      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "map-history-day-toggle";
      headerBtn.setAttribute("aria-expanded", String(isOpen));

      const dayLabel = document.createElement("span");
      dayLabel.className = "map-history-day-label";
      dayLabel.textContent = dayGroup.dayLabel;
      headerBtn.appendChild(dayLabel);

      const dayMeta = document.createElement("span");
      dayMeta.className = "map-history-day-meta";
      dayMeta.textContent = `${dayGroup.visits.length} แห่ง ${isOpen ? "▴" : "▾"}`;
      headerBtn.appendChild(dayMeta);

      headerBtn.addEventListener("click", () => {
        if (isDefaultOpen) {
          if (closedDayKeys.has(dayGroup.dayKey)) {
            closedDayKeys.delete(dayGroup.dayKey);
          } else {
            closedDayKeys.add(dayGroup.dayKey);
          }
        } else if (openDayKeys.has(dayGroup.dayKey)) {
          openDayKeys.delete(dayGroup.dayKey);
        } else {
          openDayKeys.add(dayGroup.dayKey);
        }
        renderHistoryList(dayGroups);
      });

      section.appendChild(headerBtn);

      if (isOpen) {
        const rowsWrap = document.createElement("div");
        rowsWrap.className = "map-history-rows";

        const showAll = expandedLimitDays.has(dayGroup.dayKey);
        const visibleVisits = showAll
          ? dayGroup.visits
          : dayGroup.visits.slice(0, DAY_INITIAL_ROWS);

        visibleVisits.forEach((visit) => {
          const isExpanded = visit.count > 1 && expandedVisitIds.has(visit.id);
          const wrap = document.createElement("div");
          wrap.className = "map-history-item-wrap";

          const row = document.createElement("div");
          row.className = "map-history-row";

          const mainBtn = document.createElement("button");
          mainBtn.type = "button";
          mainBtn.className = "map-history-row-main";

          const time = document.createElement("time");
          time.className = "map-history-row-time";
          time.dateTime = new Date(visit.lastAt).toISOString();
          time.title = formatStatusTimestampTh(visit.lastAt).full;
          time.textContent = formatVisitTimeRange(visit.firstAt, visit.lastAt);
          mainBtn.appendChild(time);

          const place = document.createElement("span");
          place.className = "map-history-row-place";
          const compactPlace = formatCompactPlaceLabel(visit.placeName);
          place.textContent = compactPlace || formatCoords(visit.lat, visit.lng);
          mainBtn.appendChild(place);

          mainBtn.addEventListener("click", () => {
            const targetEntry = visit.entries[0];
            if (targetEntry) flyToHistoryEntry(targetEntry);
          });
          row.appendChild(mainBtn);

          if (visit.count > 1) {
            const countBtn = document.createElement("button");
            countBtn.type = "button";
            countBtn.className = `map-history-row-count${isExpanded ? " expanded" : ""}`;
            countBtn.setAttribute("aria-expanded", String(isExpanded));
            countBtn.title = isExpanded ? "ซ่อนเวลาแต่ละครั้ง" : `ดูเวลาทั้ง ${visit.count} ครั้ง`;
            countBtn.textContent = `×${visit.count} ${isExpanded ? "▴" : "▾"}`;
            countBtn.addEventListener("click", () => {
              if (expandedVisitIds.has(visit.id)) {
                expandedVisitIds.delete(visit.id);
              } else {
                expandedVisitIds.add(visit.id);
              }
              renderHistoryList(dayGroups);
            });
            row.appendChild(countBtn);
          }

          const chevronBtn = document.createElement("button");
          chevronBtn.type = "button";
          chevronBtn.className = "map-history-go";
          chevronBtn.setAttribute("aria-label", "ดูตำแหน่งบนแผนที่");
          chevronBtn.textContent = "›";
          chevronBtn.addEventListener("click", () => {
            const targetEntry = visit.entries[0];
            if (targetEntry) flyToHistoryEntry(targetEntry);
          });
          row.appendChild(chevronBtn);

          wrap.appendChild(row);

          if (isExpanded) {
            const subTimes = document.createElement("div");
            subTimes.className = "map-history-subtimes";
            visit.entries.forEach((entry) => {
              const chip = document.createElement("button");
              chip.type = "button";
              chip.className = "map-history-time-chip";
              chip.title = formatStatusTimestampTh(entry.recordedAt).full;
              chip.textContent = formatClockHm(entry.recordedAt);
              chip.addEventListener("click", () => flyToHistoryEntry(entry));
              subTimes.appendChild(chip);
            });
            wrap.appendChild(subTimes);
          }

          rowsWrap.appendChild(wrap);
        });

        if (dayGroup.visits.length > DAY_INITIAL_ROWS && !showAll) {
          const moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "map-history-more-btn";
          moreBtn.textContent = `ดูเพิ่มอีก ${dayGroup.visits.length - DAY_INITIAL_ROWS} แห่ง`;
          moreBtn.addEventListener("click", () => {
            expandedLimitDays.add(dayGroup.dayKey);
            renderHistoryList(dayGroups);
          });
          rowsWrap.appendChild(moreBtn);
        }

        section.appendChild(rowsWrap);
      }

      elements.historyList.appendChild(section);
    });
  }

  function renderMapLayers(state: RoomState): void {
    if (!map || !historyDotsLayer || !memberMarkersLayer) return;

    historyDotsLayer.clearLayers();
    memberMarkersLayer.clearLayers();
    memberMarkerMap.clear();
    historyMarkerMap.clear();

    if (focusedHistoryEntry) {
      const entry = focusedHistoryEntry;
      const color = getProfileColor(entry.profileId, state.profileId, colorMap);
      const isSelf = Boolean(state.profileId && entry.profileId === state.profileId);
      const dot = L.circleMarker([entry.lat, entry.lng], {
        radius: 6,
        color: "#091322",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92
      });
      dot.bindPopup(buildHistoryPopupHtml(entry, isSelf));
      dot.addTo(historyDotsLayer!);
      historyMarkerMap.set(entry.id, dot);
    }

    const statusByProfile = new Map<string, MemberStatus>();
    for (const s of state.statuses) {
      statusByProfile.set(s.profileId, s);
    }

    for (const loc of state.locations) {
      const isSelf = Boolean(state.profileId && loc.profileId === state.profileId);
      const color = getProfileColor(loc.profileId, state.profileId, colorMap);
      const statusClass = isSelf ? "is-self" : loc.online ? "is-online" : "is-offline";
      const icon = L.divIcon({
        className: "sky-map-pin-wrap",
        html: `
          <div class="sky-map-pin ${statusClass}">
            <span class="sky-map-pin-label">${escapeHtml(loc.name)}</span>
            <span class="sky-map-pin-dot" style="background:${color};"></span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const marker = L.marker([loc.lat, loc.lng], {
        icon,
        zIndexOffset: isSelf ? 300 : loc.online ? 200 : 100
      });
      const weather = weatherClient.getCached(loc.lat, loc.lng);
      marker.bindPopup(
        buildMemberPopupHtml(loc, statusByProfile.get(loc.profileId), weather, isSelf)
      );
      marker.addTo(memberMarkersLayer!);
      memberMarkerMap.set(loc.profileId, marker);
    }

    renderDistanceAndArc(state);

    if (!hasAutoFitted && state.locations.length > 0) {
      fitAllInternal(state);
      hasAutoFitted = true;
    }
  }

  function fitAllInternal(state: RoomState): void {
    if (!map) return;
    const coords: [number, number][] = state.locations.map((loc) => [loc.lat, loc.lng]);

    if (coords.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      return;
    }
    if (coords.length === 1) {
      map.setView(coords[0], 14, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(coords);
    map.fitBounds(bounds, {
      padding: [36, 36],
      maxZoom: 15,
      animate: true,
      duration: 0.55,
      easeLinearity: 0.22
    });
  }

  function renderAll(state: RoomState): void {
    latestState = state;
    renderMemberCards(state);
    renderHistoryFilters(state);
    const filteredHistory = selectedProfileId
      ? state.locationHistory.filter((item) => item.profileId === selectedProfileId)
      : state.locationHistory;
    renderHistoryList(groupLocationHistory(filteredHistory));
    renderDistanceAndArc(state);
    if (map) {
      renderMapLayers(state);
    }
    refreshWeatherForLocations(state);
  }

  const fitAllAction = () => {
    if (!latestState) return;
    clearFocusedHistory();
    const runFit = () => {
      if (!latestState) return;
      fitAllInternal(latestState);
      hasAutoFitted = true;
    };
    if (subView !== "live") {
      setSubView("live", runFit);
      return;
    }
    ensureMap();
    runFit();
  };

  elements.distancePill.addEventListener("click", () => {
    arcVisible = !arcVisible;
    if (latestState) {
      renderDistanceAndArc(latestState);
    }
  });

  return {
    show(state) {
      if (subView === "live") {
        ensureMap();
        renderAll(state);
        window.requestAnimationFrame(() => {
          if (!map) return;
          map.invalidateSize();
          if (!hasAutoFitted && latestState && latestState.locations.length > 0) {
            fitAllInternal(latestState);
            hasAutoFitted = true;
          }
        });
      } else {
        renderAll(state);
      }
    },
    update(state) {
      renderAll(state);
    },
    fitAll: fitAllAction,
    setGpsStatus(kind, text) {
      elements.gpsStatus.textContent = text;
      elements.gpsStatus.classList.remove("loading", "ok", "error");
      if (kind !== "idle") {
        elements.gpsStatus.classList.add(kind);
      }
      elements.refreshBtn.disabled = kind === "loading";
    },
    reset() {
      hasAutoFitted = false;
      selectedProfileId = null;
      subView = "live";
      arcVisible = false;
      focusedHistoryEntry = null;
      latestState = null;
      colorMap.clear();
      memberMarkerMap.clear();
      historyMarkerMap.clear();
      openDayKeys.clear();
      closedDayKeys.clear();
      expandedLimitDays.clear();
      expandedVisitIds.clear();
      arcLayer?.clearLayers();
      historyDotsLayer?.clearLayers();
      memberMarkersLayer?.clearLayers();
      elements.distancePill.style.display = "none";
      elements.distancePill.classList.remove("active");
      elements.distancePill.setAttribute("aria-pressed", "false");
      elements.tabLive.classList.add("active");
      elements.tabLive.setAttribute("aria-selected", "true");
      elements.tabHistory.classList.remove("active");
      elements.tabHistory.setAttribute("aria-selected", "false");
      elements.panelLive.style.display = "flex";
      elements.panelHistory.style.display = "none";
      elements.memberCards.innerHTML = "";
      elements.historyFilters.innerHTML = "";
      elements.historyList.innerHTML = "";
      elements.gpsStatus.textContent = "รอรับพิกัด GPS...";
      elements.gpsStatus.classList.remove("loading", "ok", "error");
      elements.refreshBtn.disabled = false;
    },
    dispose() {
      if (map) {
        map.remove();
        map = null;
      }
      osmTileLayer = null;
      hybridTileGroup = null;
      arcLayer = null;
      historyDotsLayer = null;
      memberMarkersLayer = null;
    }
  };
}
