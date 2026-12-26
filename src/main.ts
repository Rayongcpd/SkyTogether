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
  hasConfirmedIdentity,
  isValidNickname,
  isValidPin,
  parseCustomStatusInput,
  sanitizePin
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
import { RoomClient } from "./services/roomClient";
import {
  bindLanternTintSelector,
  buildDockControls,
  buildStatusPresetChips,
  clearLauncherActivity,
  copyText,
  formatLocalTime,
  getHudElements,
  renderLauncherActivity,
  renderSavedLanterns,
  showToast,
  spawnWhisperBubble,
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

function updateKeyboardOffset(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const stageH = el.stage.getBoundingClientRect().height || window.innerHeight;
  const kbOffset = Math.max(0, Math.round(stageH - (vv.offsetTop + vv.height)));
  const isKbOpen = kbOffset > 80 && (vv.scale ?? 1) <= 1.05;
  el.stage.classList.toggle("kb-open", isKbOpen);
  el.stage.style.setProperty("--kb-offset", isKbOpen ? `${kbOffset}px` : "0px");
}

function setWhisperBarOpen(open: boolean): void {
  el.whisperBar.classList.toggle("open", open);
  el.stage.classList.toggle("whisper-open", open);
  el.whisperBtn.classList.toggle("active", open);
  updateKeyboardOffset();
}

const scheduleRebuild = () => {
  rebuildAll(false);
  updateKeyboardOffset();
};
window.addEventListener("resize", scheduleRebuild);
window.addEventListener("load", scheduleRebuild);
window.addEventListener("orientationchange", () => window.setTimeout(scheduleRebuild, 120));
window.visualViewport?.addEventListener("resize", updateKeyboardOffset);
window.visualViewport?.addEventListener("scroll", updateKeyboardOffset);
window.visualViewport?.addEventListener("resize", scheduleRebuild);
if (typeof ResizeObserver !== "undefined") {
  const stageResizeObserver = new ResizeObserver(scheduleRebuild);
  stageResizeObserver.observe(el.stage);
}

// ============================================================================
// 3. WATCH TOGETHER ROOM CLIENT
// ============================================================================
const NICKNAME_KEY = "skytogether-nickname";
const PROFILE_KEY_STORAGE = "skytogether-profile-key";
const IDENTITY_CONFIRMED_STORAGE = "skytogether-identity-confirmed-v1";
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
let identityConfirmed = false;
let pendingRoomCode: string | null = null;
let myLocalStatus: LocalStatusValue | null = null;
let initialProfileKey = "";
let ingestedMeParam = false;

let savedNick: string | null = null;
let storedKey: string | null = null;
let confirmedFlag: string | null = null;
try {
  savedNick = localStorage.getItem(NICKNAME_KEY);
  storedKey = localStorage.getItem(PROFILE_KEY_STORAGE);
  confirmedFlag = localStorage.getItem(IDENTITY_CONFIRMED_STORAGE);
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

// Ingest ?me=<PIN> personal cross-device link BEFORE creating RoomClient, then strip `me` from URL
try {
  const bootUrl = new URL(window.location.href);
  const rawMe = bootUrl.searchParams.get("me");
  if (rawMe) {
    if (isValidPin(rawMe)) {
      const cleanMe = sanitizePin(rawMe);
      initialProfileKey = cleanMe;
      ingestedMeParam = true;
      try {
        localStorage.setItem(PROFILE_KEY_STORAGE, cleanMe);
      } catch {
        // Ignore
      }
    }
    bootUrl.searchParams.delete("me");
    window.history.replaceState({}, "", bootUrl.toString());
  }
} catch {
  // Ignore URL parsing issues
}

if (hasConfirmedIdentity({ nickname: savedNick, pin: storedKey, confirmed: confirmedFlag })) {
  const cleanNick = savedNick!.trim().slice(0, 16);
  const cleanPin = initialProfileKey || sanitizePin(storedKey!);
  identityConfirmed = true;
  hasCustomName = true;
  initialProfileKey = cleanPin;
  el.displayNameInput.value = cleanNick;
  el.activeNameInput.value = cleanNick;
  el.identityNameInput.value = cleanNick;
  el.setupPinInput.value = cleanPin;
  el.identityPinInput.value = cleanPin;
} else {
  const trimmedNick = savedNick ? savedNick.trim().slice(0, 16) : "";
  if (trimmedNick && trimmedNick !== "เพื่อน") {
    hasCustomName = true;
    el.displayNameInput.value = trimmedNick;
    el.activeNameInput.value = trimmedNick;
    el.identityNameInput.value = trimmedNick;
  }
  if (ingestedMeParam && initialProfileKey) {
    el.setupPinInput.value = initialProfileKey;
    el.identityPinInput.value = initialProfileKey;
  }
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

function saveProfileKeyLocal(key: string): void {
  try {
    localStorage.setItem(PROFILE_KEY_STORAGE, key);
  } catch {
    // Ignore
  }
  el.setupPinInput.value = key;
  el.identityPinInput.value = key;
  syncProfilePinUI(el, key);
}

function confirmIdentity(
  rawName: string,
  rawPin: string
): { ok: true; name: string; pin: string } | { ok: false; error: string; focus: "name" | "pin" } {
  const name = rawName.trim().slice(0, 16);
  const pin = sanitizePin(rawPin);
  if (!isValidNickname(name)) {
    return { ok: false, error: "กรุณากรอกชื่อเล่นของคุณ", focus: "name" };
  }
  if (!isValidPin(rawPin)) {
    return {
      ok: false,
      error: "กรุณากำหนด PIN ให้ครบ 4 ตัว (ตัวเลข 0-9 หรือ A-Z)",
      focus: "pin"
    };
  }
  try {
    localStorage.setItem(NICKNAME_KEY, name);
    localStorage.setItem(PROFILE_KEY_STORAGE, pin);
    localStorage.setItem(IDENTITY_CONFIRMED_STORAGE, "1");
  } catch {
    // Ignore
  }
  identityConfirmed = true;
  hasCustomName = true;
  el.displayNameInput.value = name;
  el.activeNameInput.value = name;
  el.identityNameInput.value = name;
  el.setupPinInput.value = pin;
  el.identityPinInput.value = pin;
  syncProfilePinUI(el, pin);
  roomClient.setProfileKey(pin);
  return { ok: true, name, pin };
}

function openIdentityModal(targetRoomCode: string | null): void {
  pendingRoomCode = targetRoomCode;
  if (targetRoomCode) {
    el.identityModalTitle.textContent = `ยืนยันตัวตนเพื่อเข้าห้อง ${targetRoomCode}`;
    el.identityRoomPill.textContent = `ห้อง ${targetRoomCode}`;
    el.identityRoomPill.style.display = "inline-flex";
    el.identityModalSub.textContent =
      "กรุณาตั้งชื่อเล่นและกำหนด PIN 4 ตัวก่อนเข้าห้อง หลังจากนี้ระบบจะยึด PIN เป็นหลัก หากเปิดผ่านแอปอื่นหรือเปลี่ยนเครื่องให้กรอก PIN เดิมเพื่อไม่ให้ชื่อซ้ำ";
    el.identityConfirmBtn.textContent = "ยืนยันและเข้าห้อง";
  } else {
    el.identityModalTitle.textContent = "ตั้งชื่อและกำหนด PIN 4 ตัว";
    el.identityRoomPill.style.display = "none";
    el.identityModalSub.textContent =
      "กรุณาตั้งชื่อเล่นและกำหนด PIN 4 ตัวเพื่อยืนยันตัวตน หลังจากนี้ระบบจะยึด PIN เป็นหลัก หากเปิดผ่านแอปอื่นหรือเปลี่ยนเครื่องให้กรอก PIN เดิมเพื่อไม่ให้ชื่อซ้ำ";
    el.identityConfirmBtn.textContent = "ยืนยันตัวตน";
  }
  el.identityErrorMsg.textContent = "";
  el.identityErrorMsg.style.display = "none";
  el.identityModal.classList.add("open");
  window.setTimeout(() => {
    if (!el.identityNameInput.value.trim()) {
      el.identityNameInput.focus();
    } else {
      el.identityPinInput.focus();
    }
  }, 40);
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
      } else {
        if (prevCode) {
          syncRoomUrlParam(null);
          el.joinCodeInput.value = "";
        }
        hasShownInitialLanternToast = false;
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
    onProfileResolved: ({ profileId, resolvedName, switched }) => {
      if (resolvedName && (!hasCustomName || switched)) {
        el.displayNameInput.value = resolvedName;
        el.activeNameInput.value = resolvedName;
        el.identityNameInput.value = resolvedName;
        hasCustomName = true;
        try {
          localStorage.setItem(NICKNAME_KEY, resolvedName);
        } catch {
          // Ignore
        }
      }
      const existing = roomClient.getState().statuses.find((s) => s.profileId === profileId);
      if (existing) {
        saveMyLocalStatus({ emoji: existing.emoji, text: existing.text, updatedAt: existing.updatedAt });
      } else if (switched) {
        saveMyLocalStatus(null);
      } else if (myLocalStatus?.text) {
        roomClient.updateStatus(myLocalStatus.emoji, myLocalStatus.text);
      }
      const activePin = roomClient.getProfileKey();
      if (!identityConfirmed) {
        if (resolvedName && resolvedName !== "เพื่อน" && isValidPin(activePin)) {
          confirmIdentity(resolvedName, activePin);
        } else {
          openIdentityModal(null);
        }
      }
      refreshStatusViews();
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
    renderSavedLanterns(el, saved, isSpecial, (id) => {
      roomClient.deleteLantern(id);
      showToast(el, "ลบโคมข้อความแล้ว");
    });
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
  onWhisper: (payload) => {
    spawnWhisperBubble(el, payload.text, payload.senderName, false);
  },
  onToast: (msg) => showToast(el, msg)
  },
  { profileKey: initialProfileKey }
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
  el.lanternPopover.classList.remove("open");
  el.settingsPopover.classList.remove("open");
  el.showStudioPopover.classList.remove("open");
  el.musicPopover.classList.remove("open");
  setWhisperBarOpen(false);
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

function setActiveRoomTab(tab: "status" | "manage"): void {
  const isStatus = tab === "status";
  el.tabRoomStatus.classList.toggle("active", isStatus);
  el.tabRoomStatus.setAttribute("aria-selected", String(isStatus));
  el.tabRoomManage.classList.toggle("active", !isStatus);
  el.tabRoomManage.setAttribute("aria-selected", String(!isStatus));
  el.panelRoomStatus.style.display = isStatus ? "flex" : "none";
  el.panelRoomManage.style.display = isStatus ? "none" : "flex";
}

function openRoomModal(): void {
  closeAllPopovers();
  setActiveRoomTab("status");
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

function copyPersonalCrossDeviceLink(): void {
  const pin = roomClient.getProfileKey();
  const url = new URL(window.location.href);
  const code = roomClient.getState().code;
  if (code) {
    url.searchParams.set("room", code);
  } else {
    url.searchParams.delete("room");
  }
  url.searchParams.set("me", pin);
  copyText(url.toString());
  showToast(el, "คัดลอกลิงก์ตัวตนข้ามเครื่องแล้ว (เก็บไว้ใช้ส่วนตัวนะ)");
}

el.roomProfilePin.addEventListener("click", () => {
  const pin = roomClient.getProfileKey();
  copyText(pin);
  showToast(el, `คัดลอก PIN ${pin} แล้ว`);
});
el.roomCopyPersonalLinkBtn.addEventListener("click", copyPersonalCrossDeviceLink);
el.togglePinEditBtn.addEventListener("click", () => {
  const isOpen = el.pinEditRow.style.display !== "none";
  el.pinEditRow.style.display = isOpen ? "none" : "flex";
  el.togglePinEditBtn.textContent = isOpen ? "เปลี่ยน PIN" : "ซ่อน";
  if (!isOpen) el.profilePinInput.focus();
});

function bindPinInputNormalizer(input: HTMLInputElement): void {
  input.addEventListener("input", () => {
    const clean = sanitizePin(input.value);
    if (input.value !== clean) {
      input.value = clean;
    }
  });
}

bindPinInputNormalizer(el.identityPinInput);
bindPinInputNormalizer(el.setupPinInput);
bindPinInputNormalizer(el.profilePinInput);

function handleConfirmIdentityModal(): void {
  const res = confirmIdentity(el.identityNameInput.value, el.identityPinInput.value);
  if (!res.ok) {
    el.identityErrorMsg.textContent = res.error;
    el.identityErrorMsg.style.display = "block";
    if (res.focus === "name") {
      el.identityNameInput.focus();
    } else {
      el.identityPinInput.focus();
    }
    return;
  }
  el.identityErrorMsg.style.display = "none";
  el.identityModal.classList.remove("open");
  showToast(el, `ยืนยันตัวตน "${res.name}" (PIN ${res.pin}) แล้ว ✨`);
  if (pendingRoomCode) {
    const code = pendingRoomCode;
    pendingRoomCode = null;
    void roomClient.joinRoom(code, res.name, currentDestId, true);
  } else if (roomClient.getState().code) {
    roomClient.updateName(res.name);
  }
}

el.identityConfirmBtn.addEventListener("click", handleConfirmIdentityModal);
el.identityNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    if (!isValidPin(el.identityPinInput.value)) {
      el.identityPinInput.focus();
    } else {
      handleConfirmIdentityModal();
    }
  }
});
el.identityPinInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleConfirmIdentityModal();
});

function closeIdentityModalLater(): void {
  if (pendingRoomCode) {
    el.joinCodeInput.value = pendingRoomCode;
  }
  el.identityModal.classList.remove("open");
}

el.identityLaterBtn.addEventListener("click", closeIdentityModalLater);
el.identityModal.addEventListener("click", (e) => {
  if (e.target === el.identityModal) closeIdentityModalLater();
});

function handleApplyProfilePin(): void {
  const raw = el.profilePinInput.value;
  if (!isValidPin(raw)) {
    showToast(el, "กรุณากรอก PIN ให้ครบ 4 ตัว (ตัวเลข 0-9 หรือ A-Z)");
    el.profilePinInput.focus();
    return;
  }
  const clean = sanitizePin(raw);
  saveProfileKeyLocal(clean);
  if (isValidNickname(el.activeNameInput.value || el.displayNameInput.value)) {
    try {
      localStorage.setItem(IDENTITY_CONFIRMED_STORAGE, "1");
    } catch {
      // Ignore
    }
    identityConfirmed = true;
  }
  if (roomClient.getState().code) {
    roomClient.switchProfile(clean, false);
  } else {
    roomClient.setProfileKey(clean);
  }
  el.profilePinInput.value = "";
  el.pinEditRow.style.display = "none";
  el.togglePinEditBtn.textContent = "เปลี่ยน PIN";
  showToast(el, `สลับไปใช้ PIN ${clean} แล้ว`);
}

el.applyPinBtn.addEventListener("click", handleApplyProfilePin);
el.profilePinInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleApplyProfilePin();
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

  // Close open dock trays or overflow menu cleanly when clicking on the sky/water
  if (
    el.moreMenuPopover.classList.contains("open") ||
    el.destPopover.classList.contains("open") ||
    el.fireworkPopover.classList.contains("open") ||
    el.reactionPopover.classList.contains("open")
  ) {
    closeAllPopovers();
  }

  // Allow tapping / petting the interactive Shark Buddy without firing a firework
  if (settings.sharkBuddy && sharkBuddy.handleTap(x, rawY)) {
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
    el.lanternPopover.classList.add("open");
    el.lanternInput.focus();
  }
});

el.closeLanternBtn.addEventListener("click", () => el.lanternPopover.classList.remove("open"));

el.showStudioBtn.addEventListener("click", () => {
  const willOpen = !el.showStudioPopover.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    el.showStudioPopover.classList.add("open");
    el.textFireworkInput.focus();
  }
});

el.closeShowStudioBtn.addEventListener("click", () => el.showStudioPopover.classList.remove("open"));

// Ephemeral Whisper bar
function toggleWhisperBar(): void {
  const willOpen = !el.whisperBar.classList.contains("open");
  closeAllPopovers();
  if (willOpen) {
    setWhisperBarOpen(true);
    el.whisperInput.focus();
  }
}

function handleSendWhisper(): void {
  const text = el.whisperInput.value.trim().slice(0, 60);
  if (!text) return;
  const sender = roomClient.getState().code ? getMyName() : "";
  spawnWhisperBubble(el, text, sender || "ฉัน", true);
  if (roomClient.getState().code) {
    roomClient.sendWhisper(text);
  }
  el.whisperInput.value = "";
  el.whisperInput.focus();
}

el.whisperBtn.addEventListener("click", toggleWhisperBar);
el.closeWhisperBtn.addEventListener("click", () => {
  setWhisperBarOpen(false);
  el.whisperInput.blur();
});
el.sendWhisperBtn.addEventListener("click", handleSendWhisper);
el.whisperInput.addEventListener("focus", () => window.setTimeout(updateKeyboardOffset, 120));
el.whisperInput.addEventListener("blur", () => window.setTimeout(updateKeyboardOffset, 120));
el.whisperInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSendWhisper();
});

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

el.quickWishChips.querySelectorAll<HTMLButtonElement>(".chip-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    el.lanternInput.value = chip.dataset.wish || "";
    el.lanternInput.focus();
  });
});

bindLanternTintSelector((tint) => {
  selectedLanternTint = tint;
});

function getMyName(): string {
  return el.activeNameInput.value.trim() || el.displayNameInput.value.trim() || "เพื่อน";
}

function handleSendLantern(): void {
  const text = el.lanternInput.value.trim();
  if (!text) {
    showToast(el, "พิมพ์ข้อความสั้นๆ ก่อนปล่อยโคมนะ");
    return;
  }
  const roomState = roomClient.getState();
  const isSpecial = Boolean(roomState.isSpecial);
  const sender = roomState.code ? getMyName() : "";
  lanterns.spawnWish(text, sender, selectedLanternTint, { persistent: isSpecial });
  sharkBuddy.reactToLantern();
  if (roomState.code) {
    roomClient.sendLantern(text, selectedLanternTint);
  }
  el.lanternInput.value = "";
  el.lanternPopover.classList.remove("open");
  if (isSpecial) {
    showToast(el, "ปล่อยโคมและฝากข้อความไว้ให้เพื่อนเห็นแล้ว ✨");
  }
}

el.sendLanternBtn.addEventListener("click", handleSendLantern);
el.lanternInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSendLantern();
});

el.clearLanternsBtn.addEventListener("click", () => {
  roomClient.clearLanterns();
  showToast(el, "ล้างโคมข้อความทั้งหมดแล้ว");
});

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
el.tabRoomManage.addEventListener("click", () => setActiveRoomTab("manage"));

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
  const res = confirmIdentity(el.displayNameInput.value, el.setupPinInput.value);
  if (!res.ok) {
    showToast(el, res.error);
    if (res.focus === "name") {
      el.displayNameInput.focus();
    } else {
      el.setupPinInput.focus();
    }
    return;
  }
  void roomClient.createRoom(res.name, currentDestId, true);
});

function handleJoinRoom(): void {
  const res = confirmIdentity(el.displayNameInput.value, el.setupPinInput.value);
  if (!res.ok) {
    showToast(el, res.error);
    if (res.focus === "name") {
      el.displayNameInput.focus();
    } else {
      el.setupPinInput.focus();
    }
    return;
  }
  void roomClient.joinRoom(el.joinCodeInput.value, res.name, currentDestId, true);
}

el.joinRoomConfirmBtn.addEventListener("click", handleJoinRoom);
el.joinCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleJoinRoom();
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
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
    if (e.key === "Escape") {
      closeAllPopovers();
      el.roomModal.classList.remove("open");
      if (el.identityModal.classList.contains("open")) {
        closeIdentityModalLater();
      }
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
    case "w":
      toggleWhisperBar();
      break;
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
        el.lanternPopover.classList.add("open");
        el.lanternInput.focus();
      }
      break;
    }
    case "escape":
      closeAllPopovers();
      el.roomModal.classList.remove("open");
      if (el.identityModal.classList.contains("open")) {
        closeIdentityModalLater();
      }
      break;
  }
});

// ============================================================================
// 7. INITIALIZE
// ============================================================================
rebuildAll(true);

// Auto-join if ?room=XXXXXX is present in URL (works for both normal & special room codes)
const params = new URLSearchParams(window.location.search);
const roomParam = params.get("room")?.trim().toUpperCase();
if (ingestedMeParam) {
  showToast(el, `โหลดตัวตนข้ามเครื่อง (PIN ${initialProfileKey}) แล้ว ✨`);
}
if (roomParam && roomParam.length >= 4) {
  if (identityConfirmed) {
    void roomClient.joinRoom(roomParam, getMyName(), currentDestId, true);
  } else if (ingestedMeParam && isValidPin(initialProfileKey)) {
    void roomClient.joinRoom(roomParam, getMyName(), currentDestId, hasCustomName);
  } else {
    el.joinCodeInput.value = roomParam;
    openIdentityModal(roomParam);
  }
} else if (!identityConfirmed) {
  openIdentityModal(null);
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
