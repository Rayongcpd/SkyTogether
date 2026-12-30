import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatStatusTimestampTh } from "../config/statuses";
import {
  buildCurvedArcPoints,
  formatClockHm,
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
  historyCount: HTMLElement;
  panelLive: HTMLElement;
  panelHistory: HTMLElement;
  canvas: HTMLElement;
  distancePill: HTMLButtonElement;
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
  return `
    <div class="sky-popup">
      <div class="sky-popup-head">
        <span class="sky-popup-name">${name}</span>
        <span class="sky-popup-pill ${loc.online ? "online" : "offline"}">${presenceLabel}</span>
      </div>
      ${statusLine}
      <div class="sky-popup-place">📍 ${place}</div>
      ${weatherLine}
      <div class="sky-popup-meta">${timeText}${accuracyLine}</div>
    </div>
  `;
}

function buildHistoryPopupHtml(entry: LocationHistoryEntry, isSelf: boolean): string {
  const name = escapeHtml(entry.name + (isSelf ? " (ฉัน)" : ""));
  const place = escapeHtml(entry.placeName || formatCoords(entry.lat, entry.lng));
  const formatted = formatStatusTimestampTh(entry.recordedAt);
  const fullTime = escapeHtml(formatted.full || formatted.primary);
  return `
    <div class="sky-popup">
      <div class="sky-popup-head">
        <span class="sky-popup-name">${name}</span>
        <span class="sky-popup-pill history">ประวัติ</span>
      </div>
      <div class="sky-popup-place">📍 ${place}</div>
      <div class="sky-popup-meta">${fullTime}</div>
    </div>
  `;
}

export function createRoomMapController(elements: RoomMapElements): RoomMapController {
  const weatherClient = createWeatherClient();
  let map: L.Map | null = null;
  let arcLayer: L.LayerGroup | null = null;
  let historyDotsLayer: L.LayerGroup | null = null;
  let memberMarkersLayer: L.LayerGroup | null = null;
  let hasAutoFitted = false;
  let selectedProfileId: string | null = null;
  let subView: "live" | "history" = "live";
  let arcVisible = false;
  let focusedHistoryEntry: LocationHistoryEntry | null = null;
  let latestState: RoomState | null = null;
  const colorMap = new Map<string, string>();
  const memberMarkerMap = new Map<string, L.Marker>();
  const historyMarkerMap = new Map<string, L.CircleMarker>();
  const expandedGroupIds = new Set<string>();

  function clearFocusedHistory(): void {
    focusedHistoryEntry = null;
    historyDotsLayer?.clearLayers();
    historyMarkerMap.clear();
    map?.closePopup();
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
      attributionControl: true
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      className: "sky-osm-tiles",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);

    arcLayer = L.layerGroup().addTo(map);
    historyDotsLayer = L.layerGroup().addTo(map);
    memberMarkersLayer = L.layerGroup().addTo(map);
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
      L.polyline(points, {
        color: "#ffc864",
        weight: 5,
        opacity: 0.16,
        interactive: false
      }).addTo(arcLayer);
      L.polyline(points, {
        color: "#ffd98a",
        weight: 1.8,
        opacity: 0.78,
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

      const card = document.createElement("button");
      card.type = "button";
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
      const time = document.createElement("div");
      time.className = "map-member-time";
      time.textContent = formatShortTime(loc.updatedAt);

      card.appendChild(top);
      card.appendChild(place);
      if (weather) {
        const weatherEl = document.createElement("div");
        weatherEl.className = "map-member-weather";
        weatherEl.textContent = formatWeatherBadgeTh(weather);
        card.appendChild(weatherEl);
      }
      card.appendChild(time);

      card.addEventListener("click", () => {
        clearFocusedHistory();
        if (!map) return;
        const nextZoom = Math.max(map.getZoom(), 14);
        map.flyTo([loc.lat, loc.lng], nextZoom, { duration: 0.45 });
        const marker = memberMarkerMap.get(loc.profileId);
        if (marker) {
          window.setTimeout(() => marker.openPopup(), 260);
        }
      });

      elements.memberCards.appendChild(card);
    });
  }

  function renderHistoryFilters(state: RoomState): void {
    elements.historyFilters.innerHTML = "";
    const people = new Map<string, string>();
    for (const loc of state.locations) {
      people.set(loc.profileId, loc.name);
    }
    for (const entry of state.locationHistory) {
      if (!people.has(entry.profileId)) {
        people.set(entry.profileId, entry.name);
      }
    }

    if (selectedProfileId && !people.has(selectedProfileId)) {
      selectedProfileId = null;
    }

    if (people.size <= 1) {
      return;
    }

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = `map-filter-chip${selectedProfileId === null ? " active" : ""}`;
    allBtn.textContent = "ทั้งหมด";
    allBtn.addEventListener("click", () => {
      selectedProfileId = null;
      if (latestState) renderAll(latestState);
    });
    elements.historyFilters.appendChild(allBtn);

    const sortedPeople = Array.from(people.entries()).sort(([idA], [idB]) => {
      const aSelf = Boolean(state.profileId && idA === state.profileId);
      const bSelf = Boolean(state.profileId && idB === state.profileId);
      if (aSelf !== bSelf) return aSelf ? 1 : -1;
      return 0;
    });

    sortedPeople.forEach(([profileId, name]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `map-filter-chip${selectedProfileId === profileId ? " active" : ""}`;
      const isSelf = Boolean(state.profileId && profileId === state.profileId);
      btn.textContent = name + (isSelf ? " (ฉัน)" : "");
      btn.addEventListener("click", () => {
        selectedProfileId = profileId;
        if (latestState) renderAll(latestState);
      });
      elements.historyFilters.appendChild(btn);
    });
  }

  function flyToHistoryEntry(entry: LocationHistoryEntry): void {
    focusedHistoryEntry = entry;
    setSubView("live", () => {
      if (!map) return;
      const nextZoom = Math.max(map.getZoom(), 14);
      map.flyTo([entry.lat, entry.lng], nextZoom, { duration: 0.45 });
      const marker = historyMarkerMap.get(entry.id);
      if (marker) {
        window.setTimeout(() => marker.openPopup(), 260);
      }
    });
  }

  function renderHistoryList(state: RoomState, dayGroups: LocationHistoryDayGroup[]): void {
    elements.historyList.innerHTML = "";
    if (!dayGroups.length) {
      const empty = document.createElement("div");
      empty.className = "map-empty-note";
      empty.textContent = "ยังไม่มีประวัติการเข้าเว็บที่บันทึกไว้";
      elements.historyList.appendChild(empty);
      return;
    }

    dayGroups.forEach((dayGroup) => {
      const groupEl = document.createElement("div");
      groupEl.className = "map-history-day-group";

      const header = document.createElement("div");
      header.className = "map-history-day-header";

      const dayLabel = document.createElement("span");
      dayLabel.className = "map-history-day-label";
      dayLabel.textContent = dayGroup.dayLabel;
      header.appendChild(dayLabel);

      const dayCount = document.createElement("span");
      dayCount.className = "map-history-day-count";
      dayCount.textContent = `${dayGroup.visits.length} รายการ`;
      header.appendChild(dayCount);

      groupEl.appendChild(header);

      const timeline = document.createElement("div");
      timeline.className = "map-history-timeline";

      dayGroup.visits.forEach((visit) => {
        const isSelf = Boolean(state.profileId && visit.profileId === state.profileId);
        const color = getProfileColor(visit.profileId, state.profileId, colorMap);
        const timeRange = formatVisitTimeRange(visit.firstAt, visit.lastAt);
        const newestFormatted = formatStatusTimestampTh(visit.lastAt);

        const node = document.createElement("div");
        node.className = "map-history-node";

        const dot = document.createElement("span");
        dot.className = "map-history-dot";
        dot.style.background = color;
        node.appendChild(dot);

        const card = document.createElement("div");
        card.className = "map-history-card";

        const mainBtn = document.createElement("button");
        mainBtn.type = "button";
        mainBtn.className = "map-history-card-main";

        const topRow = document.createElement("div");
        topRow.className = "map-history-top";

        const place = document.createElement("span");
        place.className = "map-history-place";
        place.textContent = visit.placeName || formatCoords(visit.lat, visit.lng);
        topRow.appendChild(place);

        const time = document.createElement("time");
        time.className = "map-history-time";
        time.dateTime = new Date(visit.lastAt).toISOString();
        time.title = newestFormatted.full;
        time.textContent = timeRange;
        topRow.appendChild(time);

        const metaRow = document.createElement("div");
        metaRow.className = "map-history-meta-row";

        const name = document.createElement("span");
        name.className = "map-history-name";
        name.textContent = visit.name + (isSelf ? " (ฉัน)" : "");
        metaRow.appendChild(name);

        const chevron = document.createElement("span");
        chevron.className = "map-history-go";
        chevron.setAttribute("aria-hidden", "true");
        chevron.textContent = "›";
        metaRow.appendChild(chevron);

        mainBtn.appendChild(topRow);
        mainBtn.appendChild(metaRow);
        mainBtn.addEventListener("click", () => {
          const targetEntry = visit.entries[0];
          if (targetEntry) flyToHistoryEntry(targetEntry);
        });
        card.appendChild(mainBtn);

        if (visit.count > 1) {
          const isExpanded = expandedGroupIds.has(visit.id);
          const repeatRow = document.createElement("div");
          repeatRow.className = "map-history-repeat-row";

          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = `map-history-repeat-btn${isExpanded ? " expanded" : ""}`;
          toggleBtn.setAttribute("aria-expanded", String(isExpanded));
          toggleBtn.textContent = `เข้า ${visit.count} ครั้ง ${isExpanded ? "▴" : "▾"}`;
          toggleBtn.addEventListener("click", () => {
            if (expandedGroupIds.has(visit.id)) {
              expandedGroupIds.delete(visit.id);
            } else {
              expandedGroupIds.add(visit.id);
            }
            if (latestState) {
              const filtered = selectedProfileId
                ? latestState.locationHistory.filter((item) => item.profileId === selectedProfileId)
                : latestState.locationHistory;
              renderHistoryList(latestState, groupLocationHistory(filtered));
            }
          });
          repeatRow.appendChild(toggleBtn);

          if (isExpanded) {
            const chips = document.createElement("div");
            chips.className = "map-history-times-chips";
            visit.entries.forEach((entry) => {
              const chip = document.createElement("button");
              chip.type = "button";
              chip.className = "map-history-time-chip";
              chip.title = formatStatusTimestampTh(entry.recordedAt).full;
              chip.textContent = formatClockHm(entry.recordedAt);
              chip.addEventListener("click", () => flyToHistoryEntry(entry));
              chips.appendChild(chip);
            });
            repeatRow.appendChild(chips);
          }

          card.appendChild(repeatRow);
        }

        node.appendChild(card);
        timeline.appendChild(node);
      });

      groupEl.appendChild(timeline);
      elements.historyList.appendChild(groupEl);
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
      dot.on("popupclose", () => {
        if (focusedHistoryEntry?.id === entry.id) {
          focusedHistoryEntry = null;
          historyDotsLayer?.clearLayers();
          historyMarkerMap.clear();
        }
      });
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
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: true });
  }

  function renderAll(state: RoomState): void {
    latestState = state;
    const allDayGroups = groupLocationHistory(state.locationHistory);
    const totalGroupedCount = allDayGroups.reduce((sum, d) => sum + d.visits.length, 0);
    elements.historyCount.textContent = totalGroupedCount > 0 ? `(${totalGroupedCount})` : "";
    const filteredHistory = selectedProfileId
      ? state.locationHistory.filter((item) => item.profileId === selectedProfileId)
      : state.locationHistory;
    const filteredDayGroups = selectedProfileId
      ? groupLocationHistory(filteredHistory)
      : allDayGroups;
    renderMemberCards(state);
    renderHistoryFilters(state);
    renderHistoryList(state, filteredDayGroups);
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
      expandedGroupIds.clear();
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
      elements.historyCount.textContent = "";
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
      arcLayer = null;
      historyDotsLayer = null;
      memberMarkersLayer = null;
    }
  };
}
