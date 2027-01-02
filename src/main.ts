import "./styles/main.css";
import type {
  AppSettings,
  ChoreographyPreset,
  DestinationId,
  FireworkShape,
  LanternTint,
  MusicTrackId,
  PaletteId,
  QualityLevel,
  SceneContext
} from "./types";
import { DESTINATIONS, getDestination } from "./config/destinations";
import { resolvePalette, SOLID_PALETTES } from "./config/fireworks";
import {
  isValidNickname,
  isValidNumericPin,
  parseCustomStatusInput,
  sanitizeNumericPin
} from "./config/statuses";
import { clamp, pick, rand } from "./engine/noise";
import { AudioEngine } from "./engine/audioEngine";
import { MusicEngine } from "./engine/musicEngine";
import { SkyRenderer } from "./engine/skyRenderer";
import { FireworksEngine } from "./engine/fireworksEngine";
import { SenderActivityTracker } from "./engine/senderActivity";
import { LanternsEngine } from "./engine/lanternsEngine";
import { SharkBuddyEngine } from "./engine/sharkBuddy";
import { WaterRenderer } from "./engine/waterRenderer";
import { WebGLEngine } from "./engine/webgl/webglEngine";
import { createSceneRegistry } from "./scenes";
import { requestBrowserLocation } from "./services/locationService";
import { RoomClient } from "./services/roomClient";
import { createRoomMapController } from "./ui/roomMap";
import {
  bindLanternTintSelector,
  buildDockControls,
  buildStatusPresetChips,
  clearLauncherActivity,
  computeKeyboardViewportMetrics,
  copyText,
  formatLocalTime,
  getHudElements,
  LANTERN_TINT_LABELS,
  renderLauncherActivity,
  renderSavedLanterns,
  showToast,
  syncDockActiveStates,
  syncProfilePinUI,
  syncRoomUI,
  syncSettingsUI,
  syncStatusControls,
  updateLocationHeader,
  type LocalStatusValue
} from "./ui/hud";

// ============================================================================
// 1. BOOTSTRAP ENGINES & STATE
// ============================================================================
const el = getHudElements();
const ctx = el.canvas.getContext("2d");
if (!ctx) throw new Error("Canvas 2D context unavailable");
const canvasCtx = ctx;

const oCtx = el.overlayCanvas.getContext("2d");
if (!oCtx) throw new Error("Overlay 2D context unavailable");
const overlayCtx = oCtx;

let webglEngine: WebGLEngine | null = null;

const audio = new AudioEngine();
const music = new MusicEngine(() => audio.ensureReady());
const sky = new SkyRenderer();
const water = new WaterRenderer();
const lanterns = new LanternsEngine();
const sharkBuddy = new SharkBuddyEngine();
const scenes = createSceneRegistry();
const fireworks = new FireworksEngine({
  onLaunch: (xNorm) => audio.playLaunch(xNorm),
  onBurst: (xNorm, intensity, yNorm = 0.4) =>
    audio.playBurst(xNorm, intensity, 0.14 + (1 - clamp(yNorm, 0, 1)) * 0.16),
  onCrackle: (xNorm) => audio.playCrackle(xNorm),
  onFinaleComplete: () => {
    audio.playFinaleApplause();
    sharkBuddy.reactToFinaleComplete();
  }
});

let settings: AppSettings = {
  quality: "high",
  ambience: true,
  parallax: true,
  screenShake: false,
  webgl: true,
  sharkBuddy: true
};

// Restore saved user settings safely
try {
  const saved = localStorage.getItem("skytogether-settings");
  if (saved) {
    const parsed = JSON.parse(saved) as Partial<AppSettings>;
    if (parsed.quality === "low" || parsed.quality === "medium" || parsed.quality === "high") {
      settings.quality = parsed.quality;
    }
    if (typeof parsed.ambience === "boolean") settings.ambience = parsed.ambience;
    if (typeof parsed.parallax === "boolean") settings.parallax = parsed.parallax;
    if (typeof parsed.screenShake === "boolean") settings.screenShake = parsed.screenShake;
    if (typeof parsed.webgl === "boolean") settings.webgl = parsed.webgl;
    if (typeof parsed.sharkBuddy === "boolean") settings.sharkBuddy = parsed.sharkBuddy;
  }
} catch {
  // Ignore storage restrictions
}

function isWebGLActive(): boolean {
  return Boolean(settings.webgl && webglEngine);
}

function syncCanvasVisibility(): void {
  const active = isWebGLActive();
  el.webglCanvas.style.display = active ? "block" : "none";
  el.overlayCanvas.style.display = active ? "block" : "none";
  el.canvas.style.display = active ? "none" : "block";
}

function ensureWebGL(): WebGLEngine | null {
  if (!settings.webgl) return null;
  if (!webglEngine) {
    webglEngine = WebGLEngine.create(el.webglCanvas);
    if (!webglEngine) {
      settings.webgl = false;
      saveSettings();
      syncSettingsUI(el, settings);
      showToast(el, "อุปกรณ์นี้ไม่รองรับ WebGL — ใช้โหมด Canvas 2D แทน");
    }
  }
  syncCanvasVisibility();
  return webglEngine;
}

ensureWebGL();

function saveSettings(): void {
  try {
    localStorage.setItem("skytogether-settings", JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

let width = 1280;
let height = 720;
let dpr = 1;
let horizonY = 490;
let timeSec = 0;
let lastFrameMs = performance.now();

let currentDestId: DestinationId = "rayong";
let selectedShape: FireworkShape = "random";
let selectedPalette: PaletteId = "mix";
let selectedLanternTint: LanternTint = "gold";
let clearLanternsConfirmTimer: number | null = null;
let lanternStylePickerOpen = false;
let lastLanternSendAt = 0;
let currentKbOffset = 0;
let currentVisibleHeight = 0;
let lanternSheetPressHoldUntil = 0;
let kbHoldTimer: number | null = null;
let pressHoldReleaseTimer: number | null = null;
let kbSettleTimers: number[] = [];

function isCompactMobile(): boolean {
  return (
    window.innerWidth <= 720 ||
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches)
  );
}

function setLanternStylePickerOpen(open: boolean): void {
  const effectiveOpen = Boolean(roomClient.getState().isSpecial) && open;
  lanternStylePickerOpen = effectiveOpen;
  el.lanternPopover.classList.toggle("style-picker-open", effectiveOpen);
  el.lanternStyleTriggerBtn.classList.toggle("active", effectiveOpen);
  el.lanternStyleTriggerBtn.setAttribute("aria-expanded", String(effectiveOpen));
}

function syncLanternComposeUI(): void {
  const raw = el.lanternInput.value;
  const len = raw.length;
  const isEmpty = raw.trim().length === 0;
  el.lanternCharCount.textContent = `${len}/48`;
  el.lanternCharCount.classList.toggle("near-limit", len >= 40);
  el.sendLanternBtn.disabled = false;
  el.sendLanternBtn.classList.toggle("is-empty", isEmpty);
  el.sendLanternBtn.setAttribute("aria-disabled", String(isEmpty));
  const tintLabel = LANTERN_TINT_LABELS[selectedLanternTint];
  el.lanternTintName.textContent = tintLabel;
  el.lanternStyleTriggerBtn.dataset.tint = selectedLanternTint;
  el.lanternStyleTriggerBtn.title = `แบบโคม: ${tintLabel}`;
  const activeSvg = el.lanternStyleArea.querySelector<SVGElement>(
    `.lantern-style-btn[data-tint="${selectedLanternTint}"] .lantern-style-icon`
  );
  if (activeSvg) {
    el.lanternStyleTriggerIcon.innerHTML = "";
    el.lanternStyleTriggerIcon.appendChild(activeSvg.cloneNode(true));
  }
}

function resetClearLanternsConfirm(): void {
  if (clearLanternsConfirmTimer !== null) {
    window.clearTimeout(clearLanternsConfirmTimer);
    clearLanternsConfirmTimer = null;
  }
  el.clearLanternsBtn.classList.remove("confirming");
  el.clearLanternsBtn.textContent = "ล้างทั้งหมด";
}

function setLanternSheetOpen(open: boolean): void {
  const isSpecial = Boolean(roomClient.getState().isSpecial);
  el.lanternPopover.classList.toggle("has-history", isSpecial);
  el.lanternPopover.classList.toggle("open", open);
  el.lanternBackdrop.classList.toggle("open", open);
  el.lanternBtn.classList.toggle("active", open);
  setLanternStylePickerOpen(false);
  if (open) {
    syncLanternComposeUI();
    el.savedLanternsList.scrollTop = 0;
    if (!isCompactMobile()) {
      el.lanternInput.focus();
    }
  } else {
    resetClearLanternsConfirm();
    clearKeyboardSettleChecks();
    if (pressHoldReleaseTimer !== null) {
      window.clearTimeout(pressHoldReleaseTimer);
      pressHoldReleaseTimer = null;
    }
    lanternSheetPressHoldUntil = 0;
    el.stage.classList.remove("lantern-input-focused");
    el.lanternInput.blur();
  }
  updateKeyboardOffset(!open);
}
let autoShowActive = false;
let nextAutoAt = 0;
let countdownActive = false;
let countdownTimers: number[] = [];
let soundEnabled = false;
let hasInteracted = false;

const CHOREOGRAPHY_LABELS: Record<ChoreographyPreset, string> = {
  romantic: "โรแมนติก",
  hanabi: "ฮานาบิ",
  festival: "เฉลิมฉลอง",
  shark: "น้องฉลาม"
};

// Smooth pointer parallax
let targetParallaxX = 0;
let targetParallaxY = 0;
let parallaxX = 0;
let parallaxY = 0;

// Drag-salvo throttling
let isPointerDown = false;
let lastDragLaunchMs = 0;

// ============================================================================
// 2. RESIZE & SCENE INITIALIZATION
// ============================================================================
let lastBuiltWidth = 0;
let lastBuiltHeight = 0;
let lastBuiltDpr = 0;
let lastBuiltQuality: QualityLevel | null = null;

function rebuildAll(force = false): void {
  const vv = window.visualViewport;
  const rawW = el.stage.clientWidth || vv?.width || window.innerWidth;
  const rawH = el.stage.clientHeight || vv?.height || window.innerHeight;
  const nextW = Math.max(320, Math.floor(rawW));
  const nextH = Math.max(260, Math.floor(rawH));
  const maxDpr = settings.quality === "high" ? 2 : settings.quality === "medium" ? 1.5 : 1;
  const nextDpr = Math.min(window.devicePixelRatio || 1, maxDpr);

  if (
    !force &&
    nextW === lastBuiltWidth &&
    nextH === lastBuiltHeight &&
    nextDpr === lastBuiltDpr &&
    settings.quality === lastBuiltQuality
  ) {
    return;
  }

  width = nextW;
  height = nextH;
  dpr = nextDpr;
  lastBuiltWidth = nextW;
  lastBuiltHeight = nextH;
  lastBuiltDpr = nextDpr;
  lastBuiltQuality = settings.quality;

  el.canvas.width = Math.floor(width * dpr);
  el.canvas.height = Math.floor(height * dpr);
  canvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  el.overlayCanvas.width = Math.floor(width * dpr);
  el.overlayCanvas.height = Math.floor(height * dpr);
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isPortraitMobile = width < 640 && height > width;
  horizonY = Math.round(height * (isPortraitMobile ? 0.62 : width < 640 ? 0.65 : 0.69));

  const engine = ensureWebGL();
  if (engine) {
    engine.configure(width, height, horizonY, settings.quality);
  }
  syncCanvasVisibility();

  sky.init(width, height, horizonY, settings.quality);
  water.init(width, horizonY, settings.quality);
  lanterns.init(width, horizonY);
  sharkBuddy.init(width, height, horizonY);
  fireworks.configure(width, height, horizonY, settings.quality);

  // Initialize currently active scene immediately; others on switch
  const sceneDpr = engine ? engine.getOffscreenDpr() : dpr;
  scenes[currentDestId].init(width, height, horizonY, sceneDpr, settings.quality);
}

function clearKeyboardSettleChecks(): void {
  for (const timer of kbSettleTimers) {
    window.clearTimeout(timer);
  }
  kbSettleTimers = [];
}

function scheduleKeyboardSettleChecks(): void {
  clearKeyboardSettleChecks();
  for (const delay of [60, 200, 450]) {
    kbSettleTimers.push(window.setTimeout(() => updateKeyboardOffset(), delay));
  }
}

function holdLanternSheetLayout(durationMs = 450): void {
  lanternSheetPressHoldUntil = Math.max(lanternSheetPressHoldUntil, performance.now() + durationMs);
  if (pressHoldReleaseTimer !== null) {
    window.clearTimeout(pressHoldReleaseTimer);
    pressHoldReleaseTimer = null;
  }
}

function scheduleReleaseLanternPressHold(delayMs = 140): void {
  if (pressHoldReleaseTimer !== null) {
    window.clearTimeout(pressHoldReleaseTimer);
  }
  pressHoldReleaseTimer = window.setTimeout(() => {
    pressHoldReleaseTimer = null;
    lanternSheetPressHoldUntil = 0;
    if (document.activeElement !== el.lanternInput) {
      el.stage.classList.remove("lantern-input-focused");
    }
    updateKeyboardOffset(true);
  }, delayMs);
}

function updateKeyboardOffset(force = false): void {
  if (el.lanternPopover.classList.contains("open") && window.scrollY !== 0) {
    window.scrollTo(0, 0);
  }
  const vv = window.visualViewport;
  const stageH = el.stage.getBoundingClientRect().height || window.innerHeight;
  const metrics = vv
    ? computeKeyboardViewportMetrics(stageH, vv.height, vv.offsetTop, vv.scale ?? 1)
    : computeKeyboardViewportMetrics(stageH, stageH, 0, 1);

  if (
    !force &&
    el.lanternPopover.classList.contains("open") &&
    performance.now() < lanternSheetPressHoldUntil &&
    (metrics.kbOffset < currentKbOffset ||
      (currentVisibleHeight > 0 && metrics.visibleHeight > currentVisibleHeight))
  ) {
    if (kbHoldTimer !== null) window.clearTimeout(kbHoldTimer);
    const delay = Math.max(0, Math.ceil(lanternSheetPressHoldUntil - performance.now()) + 10);
    kbHoldTimer = window.setTimeout(() => {
      kbHoldTimer = null;
      updateKeyboardOffset(true);
    }, delay);
    return;
  }

  if (kbHoldTimer !== null) {
    window.clearTimeout(kbHoldTimer);
    kbHoldTimer = null;
  }

  currentKbOffset = metrics.kbOffset;
  currentVisibleHeight = metrics.visibleHeight;
  el.stage.classList.toggle("kb-open", metrics.isKbOpen);
  el.stage.style.setProperty("--kb-offset", `${metrics.kbOffset}px`);
  el.stage.style.setProperty("--vv-top", `${metrics.offsetTop}px`);
  if (metrics.visibleHeight > 0) {
    el.stage.style.setProperty("--vv-height", `${metrics.visibleHeight}px`);
  }
}

const scheduleRebuild = () => {
  rebuildAll(false);
  updateKeyboardOffset();
};
window.addEventListener("resize", scheduleRebuild);
window.addEventListener("load", scheduleRebuild);
window.addEventListener("orientationchange", () => window.setTimeout(scheduleRebuild, 120));
window.visualViewport?.addEventListener("resize", () => updateKeyboardOffset());
window.visualViewport?.addEventListener("scroll", () => updateKeyboardOffset());
window.visualViewport?.addEventListener("resize", scheduleRebuild);
if (typeof ResizeObserver !== "undefined") {
  const stageResizeObserver = new ResizeObserver(scheduleRebuild);
  stageResizeObserver.observe(el.stage);
}

// ============================================================================
// 3. WATCH TOGETHER ROOM CLIENT
// ============================================================================
const NICKNAME_KEY = "skytogether-nickname";
const MY_STATUS_STORAGE = "skytogether-my-status";

let hasShownInitialLanternToast = false;
let prevRoomCode: string | null = null;
let prevMemberCount = 0;
const senderActivity = new SenderActivityTracker();
let launcherExpiryTimer: number | null = null;

function refreshLauncherActivityUI(): void {
  renderLauncherActivity(el.launcherActivity, senderActivity.getVisibleCollapsed());
  if (launcherExpiryTimer !== null) {
    window.clearTimeout(launcherExpiryTimer);
    launcherExpiryTimer = null;
  }
  const nextMs = senderActivity.getNextExpiryMs();
  if (nextMs !== null) {
    launcherExpiryTimer = window.setTimeout(refreshLauncherActivityUI, nextMs + 40);
  }
}
let hasCustomName = false;
let myLocalStatus: LocalStatusValue | null = null;

let pinGateRoomCode: string | null = null;
let pinGateDigits = "";
let pinGateBusy = false;
let pinGateMode: "login" | "register" = "login";
let pinShakeTimer: number | null = null;

try {
  const savedNick = localStorage.getItem(NICKNAME_KEY);
  if (savedNick && savedNick.trim() && savedNick.trim() !== "เพื่อน") {
    hasCustomName = true;
    el.displayNameInput.value = savedNick.trim().slice(0, 16);
    el.activeNameInput.value = savedNick.trim().slice(0, 16);
  }
} catch {
  // Ignore
}

try {
  const rawStatus = localStorage.getItem(MY_STATUS_STORAGE);
  if (rawStatus) {
    const parsed = JSON.parse(rawStatus) as Partial<LocalStatusValue>;
    if (typeof parsed.text === "string" && parsed.text.trim()) {
      myLocalStatus = {
        emoji: typeof parsed.emoji === "string" && parsed.emoji.trim() ? parsed.emoji : "✨",
        text: parsed.text.trim().slice(0, 40),
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now()
      };
    }
  }
} catch {
  // Ignore
}

function saveMyLocalStatus(next: LocalStatusValue | null): void {
  myLocalStatus = next;
  try {
    if (next) {
      localStorage.setItem(MY_STATUS_STORAGE, JSON.stringify(next));
    } else {
      localStorage.removeItem(MY_STATUS_STORAGE);
    }
  } catch {
    // Ignore
  }
}

function renderPinDots(state: "idle" | "error" = "idle"): void {
  const dots = el.pinDots.querySelectorAll<HTMLElement>(".pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("filled", state !== "error" && idx < pinGateDigits.length);
    dot.classList.toggle("error", state === "error");
  });
  el.pinCancelOrDeleteBtn.textContent = pinGateDigits.length > 0 ? "ลบ" : "ยกเลิก";
}

function setPinLoginStatus(text: string, isError = false): void {
  el.pinLoginStatus.textContent = text;
  el.pinLoginStatus.classList.toggle("error", isError);
}

function setPinGateMode(mode: "login" | "register", hint = ""): void {
  pinGateMode = mode;
  pinGateDigits = "";
  pinGateBusy = false;
  el.pinRegSubmitBtn.disabled = false;
  if (mode === "login") {
    el.pinLoginView.style.display = "flex";
    el.pinRegisterView.style.display = "none";
    el.pinDots.classList.remove("shake");
    renderPinDots("idle");
    setPinLoginStatus(hint, false);
  } else {
    el.pinLoginView.style.display = "none";
    el.pinRegisterView.style.display = "flex";
    el.pinRegError.textContent = hint;
    el.pinRegError.style.display = hint ? "block" : "none";
    el.pinRegPinInput.value = "";
    el.pinRegConfirmInput.value = "";
    if (!el.pinRegNameInput.value.trim() && hasCustomName) {
      el.pinRegNameInput.value = el.displayNameInput.value.trim();
    }
    window.setTimeout(() => {
      if (!el.pinRegNameInput.value.trim()) {
        el.pinRegNameInput.focus();
      } else {
        el.pinRegPinInput.focus();
      }
    }, 40);
  }
}

function openPinGate(roomCode: string, mode: "login" | "register" = "login", hint = ""): void {
  closeAllPopovers();
  el.roomModal.classList.remove("open");
  pinGateRoomCode = roomCode.trim().toUpperCase();
  el.pinGateRoomBadge.textContent = `★ ${pinGateRoomCode}`;
  el.pinRegRoomBadge.textContent = `★ ${pinGateRoomCode}`;
  setPinGateMode(mode, hint);
  el.pinGateOverlay.classList.add("open");
}

function closePinGate(): void {
  if (pinShakeTimer !== null) {
    window.clearTimeout(pinShakeTimer);
    pinShakeTimer = null;
  }
  el.pinGateOverlay.classList.remove("open");
  el.pinDots.classList.remove("shake");
  pinGateRoomCode = null;
  pinGateDigits = "";
  pinGateBusy = false;
  el.pinRegSubmitBtn.disabled = false;
}

function submitPinDigit(digit: string): void {
  if (pinGateBusy || pinGateMode !== "login" || !pinGateRoomCode) return;
  if (!/^\d$/.test(digit) || pinGateDigits.length >= 4) return;
  pinGateDigits += digit;
  setPinLoginStatus("", false);
  renderPinDots("idle");
  if (pinGateDigits.length === 4) {
    pinGateBusy = true;
    const targetCode = pinGateRoomCode;
    const enteredPin = pinGateDigits;
    setPinLoginStatus("กำลังตรวจสอบ...", false);
    roomClient.setProfileKey(enteredPin);
    void roomClient.joinRoom(targetCode, "เพื่อน", currentDestId, false, "login");
  }
}

function deletePinDigit(): void {
  if (pinGateBusy || pinGateMode !== "login") return;
  if (pinGateDigits.length > 0) {
    pinGateDigits = pinGateDigits.slice(0, -1);
    setPinLoginStatus("", false);
    renderPinDots("idle");
  } else {
    closePinGate();
  }
}

function getActiveSelfStatus(): LocalStatusValue | null {
  const room = roomClient.getState();
  if (room.profileId) {
    const mine = room.statuses.find((s) => s.profileId === room.profileId);
    if (mine) return { emoji: mine.emoji, text: mine.text, updatedAt: mine.updatedAt };
  }
  return myLocalStatus;
}

function refreshStatusViews(): void {
  const room = roomClient.getState();
  syncStatusControls(el, getActiveSelfStatus());
  syncRoomUI(el, room);
}

const roomMap = createRoomMapController({
  tabLive: el.tabMapLive,
  tabHistory: el.tabMapHistory,
  panelLive: el.panelMapLive,
  panelHistory: el.panelMapHistory,
  canvas: el.roomMapCanvas,
  distancePill: el.mapDistancePill,
  themeToggleBtn: el.mapThemeToggleBtn,
  gpsStatus: el.mapGpsStatus,
  refreshBtn: el.refreshLocationBtn,
  fitBtn: el.fitMapBoundsBtn,
  memberCards: el.mapMemberCards,
  historyFilters: el.mapHistoryFilters,
  historyList: el.mapHistoryList
});

let activeRoomTab: "status" | "map" | "manage" = "status";
let lastAutoGeoKey: string | null = null;
let lastAutoGeoAt = 0;
let isCapturingLocation = false;
const AUTO_GEO_COOLDOWN_MS = 2 * 60 * 1000;

async function captureAndSendLocation(manual = false): Promise<void> {
  const state = roomClient.getState();
  if (!state.code || isCapturingLocation) return;

  const isConnected = state.transport === "online" || state.transport === "local-tabs";
  if (!manual && !isConnected) {
    return;
  }

  const key = `${state.code}:${state.profileId ?? ""}`;
  if (!manual) {
    if (lastAutoGeoKey === key && Date.now() - lastAutoGeoAt < AUTO_GEO_COOLDOWN_MS) {
      return;
    }
  }

  isCapturingLocation = true;
  roomMap.setGpsStatus("loading", "กำลังจับพิกัด GPS...");
  try {
    const res = await requestBrowserLocation();
    const latestState = roomClient.getState();
    if (!latestState.code) return;
    const latestConnected =
      latestState.transport === "online" || latestState.transport === "local-tabs";
    if (res.ok) {
      if (!latestConnected) {
        roomMap.setGpsStatus("error", "กำลังเชื่อมต่อห้องใหม่ กรุณารอสักครู่...");
        if (manual) {
          showToast(el, "กำลังเชื่อมต่อห้องใหม่ กรุณารอสักครู่...");
        }
        return;
      }
      lastAutoGeoKey = `${latestState.code}:${latestState.profileId ?? ""}`;
      lastAutoGeoAt = Date.now();
      roomClient.updateLocation(res.lat, res.lng, res.accuracy);
      roomMap.setGpsStatus("ok", "📍 อัปเดตตำแหน่งแล้ว");
      if (manual) {
        showToast(el, "อัปเดตตำแหน่งบนแผนที่แล้ว 📍");
      }
    } else {
      lastAutoGeoKey = `${latestState.code}:${latestState.profileId ?? ""}`;
      lastAutoGeoAt = Date.now();
      roomMap.setGpsStatus("error", res.message);
      if (manual) {
        showToast(el, res.message);
      }
    }
  } finally {
    isCapturingLocation = false;
  }
}

function syncRoomUrlParam(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      if (url.searchParams.get("room") === code) return;
      url.searchParams.set("room", code);
    } else {
      if (!url.searchParams.has("room")) return;
      url.searchParams.delete("room");
    }
    window.history.replaceState({}, "", url.toString());
  } catch {
    // Ignore URL / history restrictions
  }
}

const roomClient = new RoomClient(
  {
    onStateChange: (state) => {
      syncRoomUI(el, state);
      roomMap.update(state);
      if (state.transport === "reconnecting" || state.transport === "none") {
        lastAutoGeoAt = 0;
      }
      const prevCode = prevRoomCode;
      if (state.code && state.code === prevCode) {
        if (state.members.length > prevMemberCount) {
          sharkBuddy.reactToMemberChange("join");
        } else if (state.members.length < prevMemberCount) {
          sharkBuddy.reactToMemberChange("leave");
        }
      }
      prevRoomCode = state.code;
      prevMemberCount = state.members.length;
      if (state.code) {
        syncRoomUrlParam(state.code);
        if (state.code !== prevCode) {
          el.joinCodeInput.value = "";
        }
        if (pinGateRoomCode && state.code === pinGateRoomCode) {
          closePinGate();
          syncProfilePinUI(el, roomClient.getProfileKey());
        }
      } else {
        if (prevCode) {
          syncRoomUrlParam(null);
          el.joinCodeInput.value = "";
        }
        hasShownInitialLanternToast = false;
        roomMap.reset();
        lastAutoGeoKey = null;
        lastAutoGeoAt = 0;
        senderActivity.clear();
        clearLauncherActivity(el.launcherActivity);
        if (launcherExpiryTimer !== null) {
          window.clearTimeout(launcherExpiryTimer);
          launcherExpiryTimer = null;
        }
      }
    },
    onStatusesUpdated: ({ statuses, updatedBy }) => {
      const myProfileId = roomClient.getState().profileId;
      if (myProfileId) {
        const mine = statuses.find((s) => s.profileId === myProfileId);
        if (mine) {
          saveMyLocalStatus({ emoji: mine.emoji, text: mine.text, updatedAt: mine.updatedAt });
        }
      }
      refreshStatusViews();
      if (updatedBy && updatedBy.profileId !== myProfileId) {
        showToast(el, `${updatedBy.emoji} ${updatedBy.name}: ${updatedBy.text}`);
      }
    },
    onLocationsUpdated: ({ updatedBy }) => {
      const state = roomClient.getState();
      roomMap.update(state);
      if (updatedBy && updatedBy.profileId !== state.profileId) {
        const suffix = updatedBy.placeName ? ` • ${updatedBy.placeName}` : "";
        showToast(el, `📍 ${updatedBy.name} อัปเดตตำแหน่ง${suffix}`);
      }
    },
    onProfileResolved: ({ profileId, resolvedName, switched }) => {
      if (resolvedName && (!hasCustomName || switched || roomClient.getState().isSpecial)) {
        el.displayNameInput.value = resolvedName;
        el.activeNameInput.value = resolvedName;
        hasCustomName = resolvedName !== "เพื่อน";
        if (hasCustomName && !roomClient.getState().isSpecial) {
          try {
            localStorage.setItem(NICKNAME_KEY, resolvedName);
          } catch {
            // Ignore
          }
        }
      }
      const existing = roomClient.getState().statuses.find((s) => s.profileId === profileId);
      if (existing) {
        saveMyLocalStatus({ emoji: existing.emoji, text: existing.text, updatedAt: existing.updatedAt });
      } else if (switched || roomClient.getState().isSpecial) {
        saveMyLocalStatus(null);
      } else if (myLocalStatus?.text) {
        roomClient.updateStatus(myLocalStatus.emoji, myLocalStatus.text);
      }
      if (pinGateRoomCode && roomClient.getState().code === pinGateRoomCode) {
        closePinGate();
      }
      syncProfilePinUI(el, roomClient.getProfileKey());
      refreshStatusViews();
      if (roomClient.getState().code) {
        void captureAndSendLocation(false);
      }
    },
    onPinError: ({ code, message }) => {
      pinGateBusy = false;
      el.pinRegSubmitBtn.disabled = false;
      if (pinGateMode === "login") {
        renderPinDots("error");
        el.pinDots.classList.remove("shake");
        void el.pinDots.offsetWidth;
        el.pinDots.classList.add("shake");
        const suffix =
          code === "PIN_NOT_FOUND" ? ' • หากเข้าครั้งแรก กด "สร้างโปรไฟล์ใหม่" ด้านล่าง' : "";
        setPinLoginStatus(`${message}${suffix}`, true);
        if (pinShakeTimer !== null) window.clearTimeout(pinShakeTimer);
        pinShakeTimer = window.setTimeout(() => {
          pinGateDigits = "";
          el.pinDots.classList.remove("shake");
          renderPinDots("idle");
        }, 450);
      } else {
        el.pinRegError.textContent = message;
        el.pinRegError.style.display = "block";
        el.pinRegPinInput.focus();
      }
    },
  onFirework: (payload) => {
    const resolvedPal = resolvePalette(payload.paletteId);
    const decision = senderActivity.recordLaunch(payload.senderName, resolvedPal.rgb);
    if (decision.collapsed) {
      fireworks.suppressSkyTagsForSender(payload.senderName);
    }
    fireworks.launch({
      x: payload.xNorm * width,
      y: payload.yNorm * horizonY,
      type: payload.shape as FireworkShape,
      paletteId: resolvedPal.id,
      senderName: payload.senderName,
      showSenderSkyTag: decision.showSkyTag
    });
    if (decision.collapsed) {
      refreshLauncherActivityUI();
    }
  },
  onFinale: (payload) => {
    fireworks.launchGrandFinale(payload.paletteId);
    sharkBuddy.reactToFinale();
    showToast(el, `${payload.senderName} เริ่มโชว์พลุชุดใหญ่!`);
  },
  onAutoShow: (payload) => {
    setAutoShow(payload.enabled, false, payload.byName);
  },
  onCountdown: (payload) => {
    startCountdown(payload.seconds, payload.paletteId, false, payload.senderName);
  },
  onTextFirework: (payload) => {
    fireworks.launchText(payload.text, {
      x: payload.xNorm * width,
      y: payload.yNorm * horizonY,
      paletteId: payload.paletteId,
      senderName: payload.senderName,
      showSenderSkyTag: false
    });
    showToast(el, `${payload.senderName} ยิงพลุตัวอักษร "${payload.text}"`);
  },
  onChoreography: (payload) => {
    fireworks.launchChoreography(payload.preset, payload.paletteId);
    showToast(el, `${payload.senderName} เริ่มชุดโชว์ "${CHOREOGRAPHY_LABELS[payload.preset]}"`);
  },
  onLantern: (payload) => {
    const isSpecial = Boolean(roomClient.getState().isSpecial);
    lanterns.spawnWish(payload.text, payload.senderName, payload.tint, {
      id: payload.id,
      persistent: isSpecial
    });
    sharkBuddy.reactToLantern();
    showToast(
      el,
      isSpecial
        ? `${payload.senderName} ปล่อยโคมข้อความฝากไว้บนท้องฟ้า`
        : `${payload.senderName} ปล่อยโคมข้อความขึ้นท้องฟ้า`
    );
  },
  onLanternsUpdated: (saved, initial, isSpecial) => {
    lanterns.syncPersistentLanterns(isSpecial ? saved : []);
    resetClearLanternsConfirm();
    renderSavedLanterns(
      el,
      saved,
      isSpecial,
      (id) => {
        roomClient.deleteLantern(id);
        showToast(el, "ลบโคมข้อความแล้ว");
      },
      (id) => {
        if (lanterns.spotlightLantern(id)) {
          audio.playLanternChime();
          setLanternSheetOpen(false);
        } else {
          showToast(el, "โคมนี้ยังไม่ได้ลอยขึ้นมาบนท้องฟ้า");
        }
      },
      getMyName()
    );
    if (isSpecial && initial && !hasShownInitialLanternToast && saved.length > 0) {
      hasShownInitialLanternToast = true;
      showToast(el, `มีโคมข้อความฝากไว้ ${saved.length} ดวงบนท้องฟ้า ✨`);
    }
  },
  onDestination: (payload) => {
    if (payload.destinationId !== currentDestId) {
      switchDestination(payload.destinationId, false);
      const dest = getDestination(payload.destinationId);
      showToast(el, `${payload.byName} เปลี่ยนวิวเป็น ${dest.th}`);
    }
  },
  onReaction: (payload) => {
    fireworks.spawnReaction(payload.emoji, payload.senderName, payload.xNorm);
    if (payload.emoji === "❤️" || payload.emoji === "shark:heart") {
      sharkBuddy.reactToHeart();
    } else if (payload.emoji === "shark:cheer") {
      sharkBuddy.reactToFinale();
    } else if (payload.emoji === "shark:toss") {
      sharkBuddy.reactToToss();
    } else if (payload.emoji === "shark:more") {
      sharkBuddy.reactToFinaleComplete();
    }
  },
  onToast: (msg) => showToast(el, msg)
  }
);

// ============================================================================
// 4. DESTINATION SWITCHING & ACTIONS
// ============================================================================
function switchDestination(destId: DestinationId, broadcast = true): void {
  if (destId === currentDestId) return;
  const dest = getDestination(destId);

  el.sceneFade.classList.add("active");
  window.setTimeout(() => {
    currentDestId = destId;
    const sceneDpr = isWebGLActive() && webglEngine ? webglEngine.getOffscreenDpr() : dpr;
    scenes[currentDestId].init(width, height, horizonY, sceneDpr, settings.quality);
    audio.setAmbientKind(dest.water.ambientSound);
    sharkBuddy.setScene(destId);
    updateLocationHeader(el, currentDestId);
    syncDockActiveStates(el, currentDestId, selectedShape, selectedPalette);
    el.sceneFade.classList.remove("active");
    if (destId === "london" && soundEnabled) {
      window.setTimeout(() => {
        if (currentDestId === "london" && soundEnabled) {
          audio.playBigBenChime();
          showToast(el, "เสียงระฆังบิ๊กเบนดังกังวาน 🔔");
        }
      }, 240);
    }
  }, 200);

  if (broadcast && roomClient.getState().code) {
    roomClient.sendDestination(destId);
  }
}

function launchAt(x: number, y: number): void {
  if (!hasInteracted) {
    hasInteracted = true;
    el.tapHint.classList.add("hidden");
  }
  const shapeToUse: FireworkShape =
    selectedShape === "random"
      ? pick(["chrysanthemum", "willow", "peony", "double", "palm", "crossette", "kamuro", "ring", "heart"])
      : selectedShape;
  const paletteToUse = selectedPalette === "mix" ? pick(SOLID_PALETTES).id : selectedPalette;

  const launched = fireworks.launch({ x, y, type: shapeToUse, paletteId: paletteToUse });
  if (shapeToUse === "heart" || shapeToUse === "shark") {
    sharkBuddy.reactToHeart();
  } else {
    sharkBuddy.reactToFirework(x, y);
  }
  if (roomClient.getState().code) {
    roomClient.sendFirework(launched.xNorm, launched.yNorm, launched.shape, launched.paletteId);
  }
}

function triggerGrandFinale(): void {
  fireworks.launchGrandFinale(selectedPalette);
  sharkBuddy.reactToFinale();
  if (roomClient.getState().code) {
    roomClient.sendFinale(selectedPalette);
  }
}

function closeAllPopovers(): void {
  el.moreMenuPopover.classList.remove("open");
  el.moreMenuBtn.classList.remove("active");
  el.moreMenuBtn.setAttribute("aria-expanded", "false");
  setLanternSheetOpen(false);
  el.settingsPopover.classList.remove("open");
  el.showStudioPopover.classList.remove("open");
  el.musicPopover.classList.remove("open");
  el.destPopover.classList.remove("open");
  el.destPickerBtn.classList.remove("open");
  el.fireworkPopover.classList.remove("open");
  el.fireworkPickerBtn.classList.remove("open");
  el.reactionPopover.classList.remove("open");
  el.reactionPickerBtn.classList.remove("open");
}

function syncMoreMenuIndicators(): void {
  const playing = music.isPlaying();
  el.soundStatusBadge.textContent = soundEnabled ? "เปิดอยู่" : "ปิดอยู่";
  el.soundStatusBadge.classList.toggle("on", soundEnabled);
  el.musicMenuMeta.textContent = playing ? "กำลังเล่น" : "›";
  el.musicMenuMeta.classList.toggle("on", playing);
  el.moreActiveDot.classList.toggle("visible", soundEnabled || playing);
}

function setActiveRoomTab(tab: "status" | "map" | "manage"): void {
  activeRoomTab = tab;
  const isStatus = tab === "status";
  const isMap = tab === "map";
  const isManage = tab === "manage";
  el.tabRoomStatus.classList.toggle("active", isStatus);
  el.tabRoomStatus.setAttribute("aria-selected", String(isStatus));
  el.tabRoomMap.classList.toggle("active", isMap);
  el.tabRoomMap.setAttribute("aria-selected", String(isMap));
  el.tabRoomManage.classList.toggle("active", isManage);
  el.tabRoomManage.setAttribute("aria-selected", String(isManage));
  el.panelRoomStatus.style.display = isStatus ? "flex" : "none";
  el.panelRoomMap.style.display = isMap ? "flex" : "none";
  el.panelRoomManage.style.display = isManage ? "flex" : "none";
  if (isMap) {
    roomMap.show(roomClient.getState());
  }
}

function openRoomModal(): void {
  closeAllPopovers();
  setActiveRoomTab(activeRoomTab === "map" ? "map" : "status");
  syncProfilePinUI(el, roomClient.getProfileKey());
  syncStatusControls(el, getActiveSelfStatus());
  syncRoomUI(el, roomClient.getState());
  el.roomModal.classList.add("open");
}

function applyMyStatus(emoji: string, text: string): void {
  const cleanText = text.trim().slice(0, 40);
  const cleanEmoji = emoji.trim().slice(0, 8) || "✨";
  if (!cleanText) {
    saveMyLocalStatus(null);
    if (roomClient.getState().code) {
      roomClient.updateStatus(cleanEmoji, "");
    }
    refreshStatusViews();
    showToast(el, "ล้างสถานะของคุณแล้ว");
    return;
  }
  const next: LocalStatusValue = { emoji: cleanEmoji, text: cleanText, updatedAt: Date.now() };
  saveMyLocalStatus(next);
  if (roomClient.getState().code) {
    roomClient.updateStatus(cleanEmoji, cleanText);
  }
  refreshStatusViews();
  showToast(el, `อัปเดตสถานะ: ${cleanEmoji} ${cleanText}`);
}

function clearCountdownTimers(): void {
  for (const t of countdownTimers) window.clearTimeout(t);
  countdownTimers = [];
}

function startCountdown(seconds = 5, paletteId: string = selectedPalette, broadcast = true, initiatorName = ""): void {
  if (countdownActive) {
    if (broadcast) showToast(el, "กำลังนับถอยหลังอยู่แล้ว");
    return;
  }

  const safeSec = clamp(Math.round(seconds), 3, 10);
  countdownActive = true;
  clearCountdownTimers();
  closeAllPopovers();
  sharkBuddy.reactToCountdown(safeSec);

  if (broadcast && roomClient.getState().code) {
    roomClient.sendCountdown(safeSec, paletteId);
  }

  el.countdownCaption.textContent = initiatorName
    ? `${initiatorName} เริ่มนับถอยหลัง!`
    : "เตรียมชมพลุชุดใหญ่พร้อมกัน";
  el.countdownOverlay.classList.add("active");

  const showValue = (label: string) => {
    el.countdownNumber.textContent = label;
    el.countdownNumber.classList.remove("pop");
    // Force reflow so keyframe replays crisply on each tick
    void el.countdownNumber.offsetWidth;
    el.countdownNumber.classList.add("pop");
  };

  for (let i = 0; i < safeSec; i++) {
    const remaining = safeSec - i;
    const tId = window.setTimeout(() => {
      showValue(String(remaining));
      audio.playCountdownTick(false);
    }, i * 1000);
    countdownTimers.push(tId);
  }

  const finaleId = window.setTimeout(() => {
    showValue("🎆");
    el.countdownCaption.textContent = "เริ่มโชว์พลุชุดใหญ่!";
    audio.playCountdownTick(true);
    // Launch locally only so peers don't re-broadcast duplicate finales
    fireworks.launchGrandFinale(paletteId);
    sharkBuddy.reactToFinale();
  }, safeSec * 1000);
  countdownTimers.push(finaleId);

  const hideId = window.setTimeout(() => {
    el.countdownOverlay.classList.remove("active");
    countdownActive = false;
    clearCountdownTimers();
  }, safeSec * 1000 + 1150);
  countdownTimers.push(hideId);
}

function setAutoShow(enabled: boolean, broadcast = true, byName?: string): void {
  autoShowActive = enabled;
  el.autoShowBtn.classList.toggle("active", autoShowActive);
  nextAutoAt = timeSec;

  if (broadcast && roomClient.getState().code) {
    roomClient.sendAutoShow(enabled);
  }

  if (enabled) {
    showToast(el, byName ? `${byName} เปิดโชว์พลุอัตโนมัติ` : "เปิดโชว์พลุอัตโนมัติแล้ว");
  } else {
    showToast(el, byName ? `${byName} ปิดโชว์พลุอัตโนมัติ` : "ปิดโชว์พลุอัตโนมัติแล้ว");
  }
}

function toggleAutoShow(): void {
  setAutoShow(!autoShowActive, true);
}

function handleSendTextFirework(): void {
  const raw = el.textFireworkInput.value.trim().slice(0, 8);
  if (!raw) {
    showToast(el, "พิมพ์ข้อความสั้นๆ ก่อนยิงพลุนะ");
    return;
  }
  const result = fireworks.launchText(raw, { paletteId: selectedPalette });
  if (!result) {
    showToast(el, "ไม่สามารถสร้างพลุจากข้อความนี้ได้");
    return;
  }
  if (roomClient.getState().code) {
    roomClient.sendTextFirework(result.text, result.xNorm, result.yNorm, result.paletteId);
  }
  el.textFireworkInput.value = "";
  el.showStudioPopover.classList.remove("open");
  showToast(el, `ยิงพลุตัวอักษร "${result.text}" แล้ว ✨`);
}

function triggerChoreography(preset: ChoreographyPreset): void {
  fireworks.launchChoreography(preset, selectedPalette);
  if (roomClient.getState().code) {
    roomClient.sendChoreography(preset, selectedPalette);
  }
  el.showStudioPopover.classList.remove("open");
  showToast(el, `เริ่มชุดโชว์ "${CHOREOGRAPHY_LABELS[preset]}" แล้ว ✨`);
}

function ensureSoundOnForMusic(): void {
  if (!soundEnabled) {
    soundEnabled = true;
    el.soundBtn.classList.add("active");
    el.soundIconOff.style.display = "none";
    el.soundIconOn.style.display = "block";
    audio.setEnabled(true);
    syncMoreMenuIndicators();
  }
}

function syncMusicUI(): void {
  const playing = music.isPlaying();
  el.musicPlayBtn.textContent = playing ? "⏸ หยุดเพลง" : "▶ เล่นเพลง";
  el.musicBtn.classList.toggle("active", playing);
  const track = music.getTrack();
  el.musicTrackGroup.querySelectorAll<HTMLButtonElement>(".preset-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.track === track);
  });
  const trackLabels: Record<MusicTrackId, string> = {
    lofi: "Lo-fi Piano",
    musicbox: "Music Box",
    ambient: "Ambient Pad",
    custom: music.getCustomFileName() || "ไฟล์เสียง"
  };
  el.musicStatusLabel.textContent = playing ? `กำลังเล่น • ${trackLabels[track]}` : "หยุดอยู่";
  el.toggleBeatSync.classList.toggle("active", music.isBeatSyncEnabled());
  sharkBuddy.setMusicPlaying(playing);
  syncMoreMenuIndicators();
}

const musicVizBars = Array.from(el.musicViz.querySelectorAll<HTMLElement>("span"));
let lastLondonChimeHour = "";

function toggleSound(): void {
  soundEnabled = !soundEnabled;
  el.soundBtn.classList.toggle("active", soundEnabled);
  el.soundIconOff.style.display = soundEnabled ? "none" : "block";
  el.soundIconOn.style.display = soundEnabled ? "block" : "none";
  audio.setEnabled(soundEnabled);
  syncMoreMenuIndicators();
  showToast(el, soundEnabled ? "เปิดเสียงพลุและบรรยากาศแล้ว" : "ปิดเสียงแล้ว");
}

function captureSnapshot(): void {
  el.moreMenuPopover.classList.remove("open");
  el.moreMenuBtn.classList.remove("active");
  el.moreMenuBtn.setAttribute("aria-expanded", "false");
  const dest = getDestination(currentDestId);
  const out = document.createElement("canvas");
  out.width = Math.floor(width * dpr);
  out.height = Math.floor(height * dpr);
  const octx = out.getContext("2d");
  if (!octx) return;

  if (isWebGLActive() && webglEngine) {
    // Re-render synchronously right before capture because preserveDrawingBuffer is false
    webglEngine.renderNow();
    octx.drawImage(el.webglCanvas, 0, 0, out.width, out.height);
    octx.drawImage(el.overlayCanvas, 0, 0, out.width, out.height);
  } else {
    octx.drawImage(el.canvas, 0, 0, out.width, out.height);
  }

  // Subtle photographic watermark stamp in bottom-left
  octx.save();
  octx.scale(dpr, dpr);
  const pad = 22;
  const label = `${dest.en} • ${formatLocalTime(dest.timezone)}`;
  octx.font = '500 13px "JetBrains Mono", monospace';
  octx.fillStyle = "rgba(255, 238, 200, 0.85)";
  octx.shadowColor = "rgba(0, 0, 0, 0.78)";
  octx.shadowBlur = 10;
  octx.fillText(label, pad, height - pad - 18);
  octx.font = '400 12px "Sarabun", "Noto Sans Thai", sans-serif';
  octx.fillStyle = "rgba(232, 240, 255, 0.72)";
  octx.fillText(`SkyTogether • ${dest.th}`, pad, height - pad);
  octx.restore();

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const link = document.createElement("a");
  link.download = `skytogether-${dest.id}-${stamp}.png`;
  link.href = out.toDataURL("image/png");
  link.click();
  sharkBuddy.reactToPhoto();
  showToast(el, "บันทึกภาพหน้าจอแล้ว");
}

// ============================================================================
// 5. MAIN ANIMATION LOOP
// ============================================================================
function renderFrame(nowMs: number): void {
  const dt = Math.min((nowMs - lastFrameMs) / 1000, 0.05);
  lastFrameMs = nowMs;

  if (!document.hidden) {
    timeSec += dt;

    // Smooth parallax interpolation
    const pGoalX = settings.parallax ? targetParallaxX : 0;
    const pGoalY = settings.parallax ? targetParallaxY : 0;
    parallaxX += (pGoalX - parallaxX) * Math.min(1, dt * 4.5);
    parallaxY += (pGoalY - parallaxY) * Math.min(1, dt * 4.5);

    const dest = getDestination(currentDestId);
    const scene = scenes[currentDestId];

    // Simulation updates
    sky.update(dt, timeSec, width, horizonY, dest);
    lanterns.update(dt);
    fireworks.update(dt);
    if (settings.sharkBuddy) {
      sharkBuddy.update(dt, timeSec);
    }

    // Music beat detection & mini spectrum visualizer
    const beat = music.update(dt);
    if (musicVizBars.length > 0) {
      for (let i = 0; i < musicVizBars.length; i++) {
        const hPx = music.isPlaying() ? Math.round(4 + (beat.bands[i] ?? 0) * 18) : 4;
        musicVizBars[i].style.height = `${hPx}px`;
      }
    }
    if (beat.isBeat && roomClient.isAutoShowDriver()) {
      const shapeToUse: FireworkShape =
        selectedShape === "random"
          ? pick(["chrysanthemum", "willow", "peony", "double", "palm", "crossette", "kamuro", "ring", "heart"])
          : selectedShape;
      const paletteToUse = selectedPalette === "mix" ? pick(SOLID_PALETTES).id : selectedPalette;
      const fireX = rand(width * 0.16, width * 0.84);
      const fireY = rand(height * 0.14, horizonY * 0.50);
      const launched = fireworks.launch({ x: fireX, y: fireY, type: shapeToUse, paletteId: paletteToUse });
      if (roomClient.getState().code) {
        roomClient.sendFirework(launched.xNorm, launched.yNorm, launched.shape, launched.paletteId);
      }
      if (beat.intensity > 0.82) {
        const mirrorX = clamp(width - fireX, width * 0.14, width * 0.86);
        const launched2 = fireworks.launch({
          x: mirrorX,
          y: rand(height * 0.14, horizonY * 0.48),
          type: shapeToUse,
          paletteId: paletteToUse
        });
        if (roomClient.getState().code) {
          roomClient.sendFirework(launched2.xNorm, launched2.yNorm, launched2.shape, launched2.paletteId);
        }
      }
    }

    if (autoShowActive && timeSec >= nextAutoAt) {
      if (roomClient.isAutoShowDriver()) {
        const shapeToUse: FireworkShape =
          selectedShape === "random"
            ? pick(["chrysanthemum", "willow", "peony", "double", "palm", "crossette", "kamuro", "ring", "heart"])
            : selectedShape;
        const paletteToUse = selectedPalette === "mix" ? pick(SOLID_PALETTES).id : selectedPalette;
        const launched = fireworks.launch({
          x: rand(width * 0.14, width * 0.86),
          y: rand(height * 0.12, horizonY * 0.50),
          type: shapeToUse,
          paletteId: paletteToUse
        });
        if (roomClient.getState().code) {
          roomClient.sendFirework(launched.xNorm, launched.yNorm, launched.shape, launched.paletteId);
        }
      }
      nextAutoAt = timeSec + rand(1.15, 2.30);
    }

    // Subtle camera shake on grand bursts
    const shakeMag = settings.screenShake ? fireworks.shakeAmount * 3.8 : 0;
    const sx = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

    if (webglEngine && settings.webgl) {
      const upperCtx = webglEngine.getUpperContext();
      const fgCtx = webglEngine.getForegroundContext();
      const offDpr = webglEngine.getOffscreenDpr();

      const upperSc: SceneContext = {
        ctx: upperCtx,
        width,
        height,
        horizonY,
        timeSec,
        dpr: offDpr,
        quality: settings.quality,
        parallaxX,
        parallaxY,
        skyFlash: fireworks.skyFlash,
        skyFlashRgb: fireworks.skyFlashRgb,
        skyFlashX: fireworks.skyFlashX,
        skyFlashY: fireworks.skyFlashY,
        lights: fireworks.getLights()
      };

      // 1. Sky, stars, moon, clouds & horizon landmarks to offscreen upper canvas
      upperCtx.clearRect(0, 0, width, horizonY);
      sky.drawSky(
        upperCtx,
        dest,
        width,
        height,
        horizonY,
        timeSec,
        parallaxX,
        parallaxY,
        fireworks.skyFlash,
        fireworks.skyFlashRgb,
        fireworks.skyFlashX,
        fireworks.skyFlashY,
        upperSc.lights
      );
      if (currentDestId === "rayong") {
        lanterns.drawAmbient(upperCtx, timeSec);
      }
      scene.drawHorizon(upperSc);

      // 2. Foreground boats / krathongs / palms / sakura branch (only upload when present)
      const hasForeground = Boolean(scene.drawForeground);
      if (scene.drawForeground) {
        fgCtx.clearRect(0, 0, width, height);
        scene.drawForeground({ ...upperSc, ctx: fgCtx });
      }

      // 3. Render Three.js HDR WebGL pipeline (GPU fireworks + reflectionRT + GLSL water + UnrealBloomPass)
      const moon = sky.getMoonPos(dest, width, height, horizonY);
      const waterLights = [
        ...scene.getWaterLights(upperSc),
        ...fireworks.getWaterLights(),
        ...lanterns.getWaterLights(timeSec)
      ];
      webglEngine.renderFrame({
        dest,
        timeSec,
        moonX: moon.x + parallaxX * 0.22,
        moonR: moon.r,
        waterLights,
        gpuState: fireworks.getGpuState(),
        hasForeground,
        shakeX: sx,
        shakeY: sy
      });

      // 4. Crisp un-bloomed Thai wish lanterns, tap ripples, sender tags & reactions on overlay canvas
      overlayCtx.clearRect(0, 0, width, height);
      overlayCtx.save();
      overlayCtx.translate(sx, sy);
      if (settings.sharkBuddy) {
        sharkBuddy.draw(overlayCtx, timeSec);
      }
      lanterns.drawWishes(overlayCtx, timeSec);
      fireworks.drawOverlays(overlayCtx, timeSec);
      overlayCtx.restore();
    } else {
      const sc: SceneContext = {
        ctx: canvasCtx,
        width,
        height,
        horizonY,
        timeSec,
        dpr,
        quality: settings.quality,
        parallaxX,
        parallaxY,
        skyFlash: fireworks.skyFlash,
        skyFlashRgb: fireworks.skyFlashRgb,
        skyFlashX: fireworks.skyFlashX,
        skyFlashY: fireworks.skyFlashY,
        lights: fireworks.getLights()
      };

      canvasCtx.save();
      canvasCtx.translate(sx, sy);

      // 1. Sky, stars, photographic moon & lit clouds
      sky.drawSky(
        canvasCtx,
        dest,
        width,
        height,
        horizonY,
        timeSec,
        parallaxX,
        parallaxY,
        fireworks.skyFlash,
        fireworks.skyFlashRgb,
        fireworks.skyFlashX,
        fireworks.skyFlashY,
        sc.lights
      );
      if (currentDestId === "rayong") {
        lanterns.drawAmbient(canvasCtx, timeSec);
      }

      // 2. Horizon landmark silhouette & animations (behind fireworks/water)
      scene.drawHorizon(sc);

      // 3. Fireworks, smoke & Wish Lanterns
      fireworks.draw(canvasCtx, timeSec);
      lanterns.drawWishes(canvasCtx, timeSec);

      // 4. Capture upper canvas for real inverted wave-displaced water reflections!
      water.captureScene(el.canvas, width, horizonY, dpr);

      // 5. Render realistic water with reflections + specular light columns
      const moon = sky.getMoonPos(dest, width, height, horizonY);
      const waterLights = [
        ...scene.getWaterLights(sc),
        ...fireworks.getWaterLights(),
        ...lanterns.getWaterLights(timeSec)
      ];
      water.draw(
        canvasCtx,
        dest,
        width,
        height,
        horizonY,
        timeSec,
        settings.quality,
        moon.x + parallaxX * 0.22,
        moon.r,
        waterLights
      );

      // 6. Optional foreground layer (Rayong boats/chedi/beach, Fuji sakura branch, Paris/Sydney/NY boats)
      if (scene.drawForeground) {
        scene.drawForeground(sc);
      }
      if (settings.sharkBuddy) {
        sharkBuddy.draw(canvasCtx, timeSec);
      }

      canvasCtx.restore();
    }
  }

  requestAnimationFrame(renderFrame);
}

// ============================================================================
// 6. EVENT WIRING
// ============================================================================
buildDockControls(
  el,
  (id) => {
    switchDestination(id, true);
    el.destPopover.classList.remove("open");
    el.destPickerBtn.classList.remove("open");
  },
  (shape) => {
    selectedShape = shape;
    syncDockActiveStates(el, currentDestId, selectedShape, selectedPalette);
  },
  (pal) => {
    selectedPalette = pal;
    syncDockActiveStates(el, currentDestId, selectedShape, selectedPalette);
  }
);

function toggleDockTray(btn: HTMLButtonElement, tray: HTMLElement): void {
  const willOpen = !tray.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    tray.classList.add("open");
    btn.classList.add("open");
  }
}

el.destPickerBtn.addEventListener("click", () => toggleDockTray(el.destPickerBtn, el.destPopover));
el.fireworkPickerBtn.addEventListener("click", () => toggleDockTray(el.fireworkPickerBtn, el.fireworkPopover));
el.reactionPickerBtn.addEventListener("click", () => toggleDockTray(el.reactionPickerBtn, el.reactionPopover));

buildStatusPresetChips(el, (emoji, text) => applyMyStatus(emoji, text));
syncProfilePinUI(el, roomClient.getProfileKey());
refreshStatusViews();

function handleSaveCustomStatus(): void {
  const { emoji, text } = parseCustomStatusInput(el.statusCustomInput.value);
  if (!text) return;
  applyMyStatus(emoji, text);
  el.statusCustomInput.value = "";
}

el.saveStatusBtn.addEventListener("click", handleSaveCustomStatus);
el.statusCustomInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSaveCustomStatus();
});
el.clearStatusBtn.addEventListener("click", () => {
  el.statusCustomInput.value = "";
  applyMyStatus("✨", "");
});

el.roomProfilePin.addEventListener("click", () => {
  const pin = roomClient.getProfileKey();
  copyText(pin);
  showToast(el, `คัดลอก PIN ${pin} แล้ว`);
});

el.switchPinOverlayBtn.addEventListener("click", () => {
  const code = roomClient.getState().code;
  if (!code) return;
  openPinGate(code, "login", "ป้อน PIN 4 หลักเพื่อสลับโปรไฟล์");
});

el.pinKeypad.querySelectorAll<HTMLButtonElement>(".pin-key[data-digit]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const digit = btn.dataset.digit ?? "";
    submitPinDigit(digit);
  });
});

el.pinGoRegisterBtn.addEventListener("click", () => {
  setPinGateMode("register");
});
el.pinCancelOrDeleteBtn.addEventListener("click", deletePinDigit);
el.pinBackToLoginBtn.addEventListener("click", () => {
  setPinGateMode("login");
});
el.pinRegCancelBtn.addEventListener("click", closePinGate);

function bindNumericPinInput(input: HTMLInputElement): void {
  input.addEventListener("input", () => {
    const clean = sanitizeNumericPin(input.value);
    if (input.value !== clean) input.value = clean;
  });
}

bindNumericPinInput(el.pinRegPinInput);
bindNumericPinInput(el.pinRegConfirmInput);

function handlePinRegisterSubmit(): void {
  if (pinGateBusy || !pinGateRoomCode) return;
  const name = el.pinRegNameInput.value.trim().slice(0, 16);
  const pin = sanitizeNumericPin(el.pinRegPinInput.value);
  const confirmPin = sanitizeNumericPin(el.pinRegConfirmInput.value);
  if (!isValidNickname(name)) {
    el.pinRegError.textContent = "กรุณากรอกชื่อเล่นของคุณ";
    el.pinRegError.style.display = "block";
    el.pinRegNameInput.focus();
    return;
  }
  if (!isValidNumericPin(pin)) {
    el.pinRegError.textContent = "กรุณากำหนดรหัส PIN ตัวเลขให้ครบ 4 หลัก";
    el.pinRegError.style.display = "block";
    el.pinRegPinInput.focus();
    return;
  }
  if (pin !== confirmPin) {
    el.pinRegError.textContent = "รหัส PIN ทั้ง 2 ช่องไม่ตรงกัน";
    el.pinRegError.style.display = "block";
    el.pinRegConfirmInput.focus();
    return;
  }
  el.pinRegError.style.display = "none";
  pinGateBusy = true;
  el.pinRegSubmitBtn.disabled = true;
  roomClient.setProfileKey(pin);
  void roomClient.joinRoom(pinGateRoomCode, name, currentDestId, true, "register");
}

el.pinRegSubmitBtn.addEventListener("click", handlePinRegisterSubmit);
el.pinRegNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") el.pinRegPinInput.focus();
});
el.pinRegPinInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") el.pinRegConfirmInput.focus();
});
el.pinRegConfirmInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handlePinRegisterSubmit();
});

syncDockActiveStates(el, currentDestId, selectedShape, selectedPalette);
syncSettingsUI(el, settings);
syncMoreMenuIndicators();
updateLocationHeader(el, currentDestId);
audio.setAmbientKind(getDestination(currentDestId).water.ambientSound);
audio.setAmbienceEnabled(settings.ambience);

// Keep live relative timestamps in the room modal updated every 30s
window.setInterval(() => {
  if (el.roomModal.classList.contains("open")) {
    syncRoomUI(el, roomClient.getState());
  }
}, 30_000);

// Keep live destination clock updated every second + London hourly Big Ben chime
window.setInterval(() => {
  const dest = getDestination(currentDestId);
  el.locClock.textContent = formatLocalTime(dest.timezone);

  if (currentDestId === "london" && soundEnabled) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(new Date());
      const [hh, mm, ss] = parts.split(":");
      if (mm === "00" && (ss === "00" || ss === "01") && lastLondonChimeHour !== hh) {
        lastLondonChimeHour = hh;
        audio.playBigBenChime();
        showToast(el, `เสียงระฆังบิ๊กเบนบอกเวลา ${hh}:00 น. 🔔`);
      }
    } catch {
      // Ignore timezone format error
    }
  }
}, 1000);

// Pointer fireworks & drag salvo (supports both Canvas 2D and WebGL canvas)
function handleCanvasPointerDown(e: PointerEvent): void {
  const target = e.currentTarget as HTMLCanvasElement;
  const rect = target.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const rawY = e.clientY - rect.top;

  // Close open popovers/sheets cleanly without firing an accidental firework
  if (
    el.lanternPopover.classList.contains("open") ||
    el.settingsPopover.classList.contains("open") ||
    el.showStudioPopover.classList.contains("open") ||
    el.musicPopover.classList.contains("open") ||
    el.moreMenuPopover.classList.contains("open") ||
    el.destPopover.classList.contains("open") ||
    el.fireworkPopover.classList.contains("open") ||
    el.reactionPopover.classList.contains("open")
  ) {
    closeAllPopovers();
    return;
  }

  // Allow tapping / petting the interactive Shark Buddy without firing a firework
  if (settings.sharkBuddy && sharkBuddy.handleTap(x, rawY)) {
    return;
  }

  // Allow tapping floating wish lanterns to boost their glow & play a soft chime
  if (lanterns.handleTap(x, rawY, timeSec)) {
    audio.playLanternChime();
    return;
  }

  isPointerDown = true;
  const y = Math.min(rawY, horizonY * 0.72);
  launchAt(x, y);
  lastDragLaunchMs = performance.now();
}

el.canvas.addEventListener("pointerdown", handleCanvasPointerDown);
el.webglCanvas.addEventListener("pointerdown", handleCanvasPointerDown);

el.stage.addEventListener("pointermove", (e) => {
  const rect = el.stage.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
  const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
  targetParallaxX = clamp(-nx * 18, -12, 12);
  targetParallaxY = clamp(-ny * 8, -5, 5);

  if (isPointerDown && (e.target === el.canvas || e.target === el.webglCanvas)) {
    const now = performance.now();
    if (now - lastDragLaunchMs > 170) {
      const x = e.clientX - rect.left;
      const y = Math.min(e.clientY - rect.top, horizonY * 0.72);
      launchAt(x, y);
      lastDragLaunchMs = now;
    }
  }
});

window.addEventListener("pointerup", () => {
  isPointerDown = false;
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    fireworks.clearPending();
  } else {
    lastFrameMs = performance.now();
    const room = roomClient.getState();
    if (room.code && (room.transport === "online" || room.transport === "local-tabs")) {
      void captureAndSendLocation(false);
    }
  }
});

// Top HUD & Popovers
el.autoShowBtn.addEventListener("click", toggleAutoShow);
el.countdownBtn.addEventListener("click", () => startCountdown(5, selectedPalette, true));
el.finaleBtn.addEventListener("click", triggerGrandFinale);
el.soundBtn.addEventListener("click", toggleSound);
el.snapshotBtn.addEventListener("click", captureSnapshot);

el.cinemaBtn.addEventListener("click", () => {
  el.stage.classList.add("cinema-hidden");
  closeAllPopovers();
});

el.cinemaRestoreBtn.addEventListener("click", () => {
  el.stage.classList.remove("cinema-hidden");
});

el.moreMenuBtn.addEventListener("click", () => {
  const willOpen = !el.moreMenuPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    syncMoreMenuIndicators();
    el.moreMenuPopover.classList.add("open");
    el.moreMenuBtn.classList.add("active");
    el.moreMenuBtn.setAttribute("aria-expanded", "true");
  }
});

el.closeMoreMenuBtn.addEventListener("click", () => {
  el.moreMenuPopover.classList.remove("open");
  el.moreMenuBtn.classList.remove("active");
  el.moreMenuBtn.setAttribute("aria-expanded", "false");
});

el.lanternBtn.addEventListener("click", () => {
  const willOpen = !el.lanternPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    setLanternSheetOpen(true);
  }
});

el.closeLanternBtn.addEventListener("click", () => setLanternSheetOpen(false));
el.lanternBackdrop.addEventListener("click", () => setLanternSheetOpen(false));
el.lanternStyleTriggerBtn.addEventListener("mousedown", (e) => {
  e.preventDefault();
});
el.lanternStyleTriggerBtn.addEventListener("click", () => {
  setLanternStylePickerOpen(!lanternStylePickerOpen);
});

el.showStudioBtn.addEventListener("click", () => {
  const willOpen = !el.showStudioPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    el.showStudioPopover.classList.add("open");
    el.textFireworkInput.focus();
  }
});

el.closeShowStudioBtn.addEventListener("click", () => el.showStudioPopover.classList.remove("open"));

// Music & Beat-Sync Popover
el.musicBtn.addEventListener("click", () => {
  const willOpen = !el.musicPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    syncMusicUI();
    el.musicPopover.classList.add("open");
  }
});
el.closeMusicBtn.addEventListener("click", () => el.musicPopover.classList.remove("open"));

el.musicPlayBtn.addEventListener("click", () => {
  ensureSoundOnForMusic();
  const playing = music.toggle();
  syncMusicUI();
  showToast(el, playing ? "เริ่มเล่นเพลงและซิงก์พลุแล้ว 🎵" : "หยุดเพลงชั่วคราว");
});

el.musicTrackGroup.querySelectorAll<HTMLButtonElement>(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const track = (btn.dataset.track as MusicTrackId) || "lofi";
    ensureSoundOnForMusic();
    music.play(track);
    syncMusicUI();
  });
});

el.musicUploadBtn.addEventListener("click", () => el.musicFileInput.click());
el.musicFileInput.addEventListener("change", () => {
  const file = el.musicFileInput.files?.[0];
  if (!file) return;
  ensureSoundOnForMusic();
  const name = music.loadCustomFile(file);
  el.musicFileName.textContent = `ไฟล์: ${name}`;
  syncMusicUI();
  showToast(el, `กำลังเล่น "${name}" พร้อมซิงก์พลุ 🎵`);
});

el.toggleBeatSync.addEventListener("click", () => {
  music.setBeatSync(!music.isBeatSyncEnabled());
  syncMusicUI();
});

el.musicVolumeSlider.addEventListener("input", () => {
  music.setVolume(Number(el.musicVolumeSlider.value) / 100);
});

el.textFireworkChips.querySelectorAll<HTMLButtonElement>(".chip-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    el.textFireworkInput.value = chip.dataset.text || "";
    el.textFireworkInput.focus();
  });
});

el.sendTextFireworkBtn.addEventListener("click", handleSendTextFirework);
el.textFireworkInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSendTextFirework();
});

el.choreographyGroup.querySelectorAll<HTMLButtonElement>(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = (btn.dataset.preset as ChoreographyPreset) || "romantic";
    triggerChoreography(preset);
  });
});

el.studioCountdownBtn.addEventListener("click", () => startCountdown(5, selectedPalette, true));

bindLanternTintSelector((tint) => {
  selectedLanternTint = tint;
  syncLanternComposeUI();
  if (lanternStylePickerOpen) {
    setLanternStylePickerOpen(false);
  }
});

function getMyName(): string {
  return el.activeNameInput.value.trim() || el.displayNameInput.value.trim() || "เพื่อน";
}

function handleSendLantern(): void {
  if (!el.lanternPopover.classList.contains("open")) return;
  const text = el.lanternInput.value.trim();
  if (!text) {
    if (performance.now() - lastLanternSendAt < 350) return;
    showToast(el, "พิมพ์ข้อความสั้นๆ ก่อนปล่อยโคมนะ");
    return;
  }
  lastLanternSendAt = performance.now();
  const roomState = roomClient.getState();
  const isSpecial = Boolean(roomState.isSpecial);
  const sender = roomState.code ? getMyName() : "";
  lanterns.spawnWish(text, sender, selectedLanternTint, {
    persistent: isSpecial,
    pendingLocal: isSpecial
  });
  audio.playLanternRelease();
  sharkBuddy.reactToLantern();
  if (roomState.code) {
    roomClient.sendLantern(text, selectedLanternTint);
  }
  el.lanternInput.value = "";
  syncLanternComposeUI();
  setLanternStylePickerOpen(false);
  if (isSpecial) {
    el.savedLanternsList.scrollTop = 0;
  } else {
    setLanternSheetOpen(false);
  }
}

el.lanternForm.addEventListener("submit", (e) => {
  e.preventDefault();
  handleSendLantern();
});

// Prevent sheet buttons from blurring input & collapsing keyboard mid-tap
el.lanternPopover.addEventListener(
  "pointerdown",
  (e) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest("button");
    if (btn && btn !== el.closeLanternBtn) {
      holdLanternSheetLayout(450);
    }
  },
  true
);

const releaseLanternPressHold = () => {
  if (lanternSheetPressHoldUntil <= 0) return;
  scheduleReleaseLanternPressHold(140);
};
window.addEventListener("pointerup", releaseLanternPressHold);
window.addEventListener("pointercancel", releaseLanternPressHold);

el.sendLanternBtn.addEventListener("mousedown", (e) => {
  e.preventDefault();
});

// Direct first-tap touch handler so sending works reliably while keyboard is open
// Uses only touch-to-touch delta to avoid iOS Safari visualViewport coordinate mismatch
let sendBtnTouch: { id: number; x: number; y: number } | null = null;
el.sendLanternBtn.addEventListener(
  "touchstart",
  (e) => {
    syncLanternComposeUI();
    const t = e.changedTouches[0];
    if (!t) {
      sendBtnTouch = null;
      return;
    }
    sendBtnTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
    holdLanternSheetLayout(450);
  },
  { passive: true }
);
el.sendLanternBtn.addEventListener("touchcancel", () => {
  sendBtnTouch = null;
});
el.sendLanternBtn.addEventListener(
  "touchend",
  (e) => {
    const start = sendBtnTouch;
    sendBtnTouch = null;
    if (!start) return;
    const match = Array.from(e.changedTouches).find((t) => t.identifier === start.id);
    if (!match) return;
    const moved = Math.hypot(match.clientX - start.x, match.clientY - start.y);
    if (moved < 28) {
      syncLanternComposeUI();
      e.preventDefault();
      if (el.lanternInput.value.trim().length > 0) {
        handleSendLantern();
      }
    }
  },
  { passive: false }
);

el.lanternInput.addEventListener("input", syncLanternComposeUI);
el.lanternInput.addEventListener("change", syncLanternComposeUI);
el.lanternInput.addEventListener("keyup", syncLanternComposeUI);
el.lanternInput.addEventListener("compositionend", syncLanternComposeUI);
el.lanternInput.addEventListener("paste", () => window.setTimeout(syncLanternComposeUI, 0));
el.lanternInput.addEventListener("focus", () => {
  if (lanternStylePickerOpen) {
    setLanternStylePickerOpen(false);
  }
  el.stage.classList.add("lantern-input-focused");
  updateKeyboardOffset();
  scheduleKeyboardSettleChecks();
});
el.lanternInput.addEventListener("blur", () => {
  if (performance.now() < lanternSheetPressHoldUntil) {
    scheduleReleaseLanternPressHold(160);
    return;
  }
  el.stage.classList.remove("lantern-input-focused");
  scheduleKeyboardSettleChecks();
});
el.lanternInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    handleSendLantern();
  }
});

el.clearLanternsBtn.addEventListener("click", () => {
  if (!el.clearLanternsBtn.classList.contains("confirming")) {
    el.clearLanternsBtn.classList.add("confirming");
    el.clearLanternsBtn.textContent = "ยืนยันล้างทั้งหมด?";
    if (clearLanternsConfirmTimer !== null) window.clearTimeout(clearLanternsConfirmTimer);
    clearLanternsConfirmTimer = window.setTimeout(resetClearLanternsConfirm, 3500);
    return;
  }
  resetClearLanternsConfirm();
  roomClient.clearLanterns();
  showToast(el, "ล้างโคมข้อความทั้งหมดแล้ว");
});

syncLanternComposeUI();

// Settings popover
el.settingsBtn.addEventListener("click", () => {
  const willOpen = !el.settingsPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) el.settingsPopover.classList.add("open");
});
el.closeSettingsBtn.addEventListener("click", () => el.settingsPopover.classList.remove("open"));

el.qualityGroup.querySelectorAll<HTMLButtonElement>(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const q = (btn.dataset.quality as QualityLevel) || "high";
    settings.quality = q;
    saveSettings();
    syncSettingsUI(el, settings);
    rebuildAll(true);
updateKeyboardOffset(true);
    showToast(el, q === "high" ? "ปรับคุณภาพกราฟิก: สูง" : q === "medium" ? "ปรับคุณภาพกราฟิก: กลาง" : "ปรับคุณภาพกราฟิก: ประหยัดพลังงาน");
  });
});

el.toggleWebGL.addEventListener("click", () => {
  settings.webgl = !settings.webgl;
  if (settings.webgl) {
    ensureWebGL();
  }
  saveSettings();
  syncSettingsUI(el, settings);
  syncCanvasVisibility();
  rebuildAll(true);
updateKeyboardOffset(true);
  showToast(
    el,
    isWebGLActive() ? "เปิดโหมด WebGL สมจริง (HDR Bloom & น้ำ 3D)" : "สลับเป็นโหมด Canvas 2D"
  );
});

el.toggleAmbience.addEventListener("click", () => {
  settings.ambience = !settings.ambience;
  audio.setAmbienceEnabled(settings.ambience);
  saveSettings();
  syncSettingsUI(el, settings);
});

el.toggleParallax.addEventListener("click", () => {
  settings.parallax = !settings.parallax;
  saveSettings();
  syncSettingsUI(el, settings);
});

el.toggleShake.addEventListener("click", () => {
  settings.screenShake = !settings.screenShake;
  saveSettings();
  syncSettingsUI(el, settings);
});

function toggleSharkBuddy(): void {
  settings.sharkBuddy = !settings.sharkBuddy;
  saveSettings();
  syncSettingsUI(el, settings);
  showToast(el, settings.sharkBuddy ? "เรียกน้องฉลามมาดูพลุด้วยกันแล้ว 🦈" : "ซ่อนน้องฉลามชั่วคราว");
}

el.toggleSharkBuddy.addEventListener("click", toggleSharkBuddy);

// Reactions in room
el.reactionBar.querySelectorAll<HTMLButtonElement>(".react-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const emoji = btn.dataset.emoji || "✨";
    const name = el.displayNameInput.value.trim() || "ฉัน";
    const xNorm = rand(0.18, 0.82);
    fireworks.spawnReaction(emoji, name, xNorm);
    if (emoji === "❤️" || emoji === "shark:heart") {
      sharkBuddy.reactToHeart();
    } else if (emoji === "shark:cheer") {
      sharkBuddy.reactToFinale();
    } else if (emoji === "shark:toss") {
      sharkBuddy.reactToToss();
    } else if (emoji === "shark:more") {
      sharkBuddy.reactToFinaleComplete();
    }
    roomClient.sendReaction(emoji, xNorm);
  });
});

// Room Modal
el.watchTogetherBtn.addEventListener("click", openRoomModal);

el.closeModalBtn.addEventListener("click", () => el.roomModal.classList.remove("open"));
el.roomModal.addEventListener("click", (e) => {
  if (e.target === el.roomModal) el.roomModal.classList.remove("open");
});

el.tabRoomStatus.addEventListener("click", () => setActiveRoomTab("status"));
el.tabRoomMap.addEventListener("click", () => setActiveRoomTab("map"));
el.tabRoomManage.addEventListener("click", () => setActiveRoomTab("manage"));
el.refreshLocationBtn.addEventListener("click", () => void captureAndSendLocation(true));
el.fitMapBoundsBtn.addEventListener("click", () => roomMap.fitAll());

el.tabCreate.addEventListener("click", () => {
  el.tabCreate.classList.add("active");
  el.tabJoin.classList.remove("active");
  el.panelCreate.style.display = "flex";
  el.panelJoin.style.display = "none";
});

el.tabJoin.addEventListener("click", () => {
  el.tabJoin.classList.add("active");
  el.tabCreate.classList.remove("active");
  el.panelJoin.style.display = "flex";
  el.panelCreate.style.display = "none";
  el.joinCodeInput.focus();
});

function persistNickname(raw: string): string {
  const trimmed = raw.trim();
  hasCustomName = Boolean(trimmed);
  const clean = trimmed || "เพื่อน";
  el.displayNameInput.value = clean;
  el.activeNameInput.value = clean;
  try {
    localStorage.setItem(NICKNAME_KEY, clean);
  } catch {
    // Ignore
  }
  return clean;
}

el.createRoomConfirmBtn.addEventListener("click", () => {
  const name = persistNickname(el.displayNameInput.value);
  void roomClient.createRoom(name, currentDestId, hasCustomName);
});

async function handleJoinRoom(): Promise<void> {
  const code = el.joinCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 4) {
    showToast(el, "กรุณากรอกรหัสห้องให้ถูกต้อง");
    el.joinCodeInput.focus();
    return;
  }
  el.joinRoomConfirmBtn.disabled = true;
  const check = await roomClient.checkRoom(code);
  el.joinRoomConfirmBtn.disabled = false;
  if (check?.isSpecial) {
    openPinGate(
      check.code,
      check.hasProfiles ? "login" : "register",
      check.hasProfiles ? "" : "ยังไม่มีโปรไฟล์ในห้อง กรุณาสร้างโปรไฟล์ใหม่"
    );
    return;
  }
  const name = persistNickname(el.displayNameInput.value);
  void roomClient.joinRoom(code, name, currentDestId, hasCustomName);
}

el.joinRoomConfirmBtn.addEventListener("click", () => void handleJoinRoom());
el.joinCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") void handleJoinRoom();
});

function handleSaveNickname(): void {
  const trimmed = el.activeNameInput.value.trim();
  if (!isValidNickname(trimmed)) {
    showToast(el, "กรุณากรอกชื่อเล่นก่อนบันทึก");
    el.activeNameInput.focus();
    return;
  }
  const clean = persistNickname(trimmed);
  roomClient.updateName(clean);
  refreshStatusViews();
  showToast(el, `บันทึกชื่อ "${clean}" แล้ว`);
}

el.saveNameBtn.addEventListener("click", handleSaveNickname);
el.activeNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSaveNickname();
});

el.copyRoomBtn.addEventListener("click", () => {
  const code = roomClient.getState().code;
  if (!code) return;
  copyText(code);
  showToast(el, `คัดลอกรหัสห้อง ${code} แล้ว`);
});

function copyRoomInviteLink(): void {
  const code = roomClient.getState().code;
  if (!code) return;
  const url = new URL(window.location.href);
  url.searchParams.set("room", code);
  copyText(url.toString());
  showToast(el, "คัดลอกลิงก์ชวนเพื่อนแล้ว");
}

el.quickCopyLinkBtn.addEventListener("click", copyRoomInviteLink);
el.copyLinkBtn.addEventListener("click", copyRoomInviteLink);

el.leaveRoomBtn.addEventListener("click", () => {
  roomClient.leaveRoom();
  syncRoomUrlParam(null);
  el.joinCodeInput.value = "";
  el.roomModal.classList.remove("open");
});

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  if (el.pinGateOverlay.classList.contains("open")) {
    if (pinGateMode === "login") {
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        const keyBtn = el.pinKeypad.querySelector<HTMLButtonElement>(`.pin-key[data-digit="${e.key}"]`);
        if (keyBtn) {
          keyBtn.classList.add("pressed");
          window.setTimeout(() => keyBtn.classList.remove("pressed"), 110);
        }
        submitPinDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        deletePinDigit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closePinGate();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      closePinGate();
    }
    return;
  }

  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
    if (e.key === "Escape") {
      closeAllPopovers();
      el.roomModal.classList.remove("open");
    }
    return;
  }

  if (e.key >= "1" && e.key <= "9") {
    const dest = DESTINATIONS[Number(e.key) - 1];
    if (dest) switchDestination(dest.id, true);
    return;
  }

  switch (e.key.toLowerCase()) {
    case " ":
      e.preventDefault();
      launchAt(rand(width * 0.16, width * 0.84), rand(height * 0.14, horizonY * 0.56));
      break;
    case "g":
      triggerGrandFinale();
      break;
    case "c":
      startCountdown(5, selectedPalette, true);
      break;
    case "t": {
      const willOpen = !el.showStudioPopover.classList.contains("open");
      closeAllPopovers();
      if (willOpen) {
        el.showStudioPopover.classList.add("open");
        el.textFireworkInput.focus();
      }
      break;
    }
    case "b": {
      const willOpen = !el.musicPopover.classList.contains("open");
      closeAllPopovers();
      if (willOpen) {
        syncMusicUI();
        el.musicPopover.classList.add("open");
      }
      break;
    }
    case "k":
      toggleSharkBuddy();
      break;
    case "u":
      openRoomModal();
      break;
    case "a":
      toggleAutoShow();
      break;
    case "m":
      toggleSound();
      break;
    case "s":
      captureSnapshot();
      break;
    case "h":
      el.stage.classList.toggle("cinema-hidden");
      closeAllPopovers();
      break;
    case "l": {
      const willOpen = !el.lanternPopover.classList.contains("open");
      closeAllPopovers();
      if (willOpen) {
        setLanternSheetOpen(true);
      }
      break;
    }
    case "escape":
      closeAllPopovers();
      el.roomModal.classList.remove("open");
      break;
  }
});

// ============================================================================
// 7. INITIALIZE
// ============================================================================
rebuildAll(true);
updateKeyboardOffset(true);

// Auto-check if ?room=XXXXXX is present in URL:
// - Special rooms show the iOS-style 4-digit PIN lock screen on every visit/bookmark
// - Normal rooms join directly without requiring a PIN
const params = new URLSearchParams(window.location.search);
const roomParam = params.get("room")?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
if (roomParam && roomParam.length >= 4) {
  void roomClient.checkRoom(roomParam).then((check) => {
    if (check?.isSpecial) {
      openPinGate(
        check.code,
        check.hasProfiles ? "login" : "register",
        check.hasProfiles ? "" : "ยังไม่มีโปรไฟล์ในห้อง กรุณาสร้างโปรไฟล์ใหม่"
      );
    } else {
      void roomClient.joinRoom(roomParam, getMyName(), currentDestId, hasCustomName);
    }
  });
}

// Welcoming opening golden willow firework
window.setTimeout(() => {
  fireworks.launch({
    x: width * 0.52,
    y: horizonY * 0.38,
    type: "willow",
    paletteId: "gold"
  });
}, 550);

requestAnimationFrame(renderFrame);
