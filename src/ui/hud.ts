import type {
  AppSettings,
  DestinationId,
  FireworkShape,
  LanternTint,
  MemberPresence,
  MemberStatus,
  PaletteId,
  QualityLevel,
  RoomState,
  SavedLantern
} from "../types";
import { DESTINATIONS, getDestination } from "../config/destinations";
import { PALETTES, SHAPES } from "../config/fireworks";
import {
  STATUS_PRESETS,
  formatStatusClockShortTh,
  formatStatusTimestampTh
} from "../config/statuses";
import type { SenderActivityEntry } from "../engine/senderActivity";
import { computeWhisperDurationMs, type WhisperEntry } from "../engine/whisperHistory";

export const LANTERN_TINT_LABELS: Record<LanternTint, string> = {
  gold: "ทองอุ่น",
  rose: "โรสโกลด์",
  jade: "หยกมรกต",
  shark: "น้องฉลาม 🦈"
};

export interface HudElements {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  webglCanvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  sceneFade: HTMLElement;
  statusDot: HTMLElement;
  locEn: HTMLElement;
  locClock: HTMLElement;
  locTh: HTMLElement;
  locSubtitle: HTMLElement;
  statusPresetGrid: HTMLElement;
  statusCustomInput: HTMLInputElement;
  saveStatusBtn: HTMLButtonElement;
  clearStatusBtn: HTMLButtonElement;
  pinInlineBox: HTMLElement;
  roomProfilePin: HTMLButtonElement;
  switchPinOverlayBtn: HTMLButtonElement;
  pinGateOverlay: HTMLElement;
  pinLoginView: HTMLElement;
  pinRegisterView: HTMLElement;
  pinGateRoomBadge: HTMLElement;
  pinRegRoomBadge: HTMLElement;
  pinGateTitle: HTMLElement;
  pinDots: HTMLElement;
  pinLoginStatus: HTMLElement;
  pinKeypad: HTMLElement;
  pinGoRegisterBtn: HTMLButtonElement;
  pinCancelOrDeleteBtn: HTMLButtonElement;
  pinRegNameInput: HTMLInputElement;
  pinRegPinInput: HTMLInputElement;
  pinRegConfirmInput: HTMLInputElement;
  pinRegError: HTMLElement;
  pinRegSubmitBtn: HTMLButtonElement;
  pinBackToLoginBtn: HTMLButtonElement;
  pinRegCancelBtn: HTMLButtonElement;
  tapHint: HTMLElement;
  launcherActivity: HTMLElement;
  toastStack: HTMLElement;
  destRow: HTMLElement;
  destPickerBtn: HTMLButtonElement;
  destPickerLabel: HTMLElement;
  destPopover: HTMLElement;
  shapeGroup: HTMLElement;
  colorGroup: HTMLElement;
  fireworkPickerBtn: HTMLButtonElement;
  fireworkPickerLabel: HTMLElement;
  fireworkPickerSwatch: HTMLElement;
  fireworkPopover: HTMLElement;
  autoShowBtn: HTMLButtonElement;
  countdownBtn: HTMLButtonElement;
  finaleBtn: HTMLButtonElement;
  reactionBar: HTMLElement;
  reactionPickerBtn: HTMLButtonElement;
  reactionPopover: HTMLElement;
  watchTogetherBtn: HTMLButtonElement;
  watchTogetherLabel: HTMLElement;
  lanternBtn: HTMLButtonElement;
  lanternBtnLabel: HTMLElement;
  lanternCountBadge: HTMLElement;
  lanternBackdrop: HTMLElement;
  lanternPopover: HTMLElement;
  lanternTabs: HTMLElement;
  tabLanternCompose: HTMLButtonElement;
  tabLanternSaved: HTMLButtonElement;
  lanternSavedTabCount: HTMLElement;
  panelLanternCompose: HTMLElement;
  lanternTintName: HTMLElement;
  lanternCharCount: HTMLElement;
  moreMenuBtn: HTMLButtonElement;
  moreMenuPopover: HTMLElement;
  closeMoreMenuBtn: HTMLButtonElement;
  moreActiveDot: HTMLElement;
  soundStatusBadge: HTMLElement;
  musicMenuMeta: HTMLElement;
  closeLanternBtn: HTMLButtonElement;
  lanternInput: HTMLInputElement;
  sendLanternBtn: HTMLButtonElement;
  quickWishChips: HTMLElement;
  savedLanternsSection: HTMLElement;
  savedLanternsTitle: HTMLElement;
  savedLanternsList: HTMLElement;
  clearLanternsBtn: HTMLButtonElement;
  showStudioBtn: HTMLButtonElement;
  showStudioPopover: HTMLElement;
  closeShowStudioBtn: HTMLButtonElement;
  whisperBtn: HTMLButtonElement;
  whisperUnreadDot: HTMLElement;
  whisperStream: HTMLElement;
  whisperBar: HTMLElement;
  whisperQuickChips: HTMLElement;
  whisperHistoryBtn: HTMLButtonElement;
  whisperHistoryDrawer: HTMLElement;
  whisperHistoryTitle: HTMLElement;
  clearWhisperHistoryBtn: HTMLButtonElement;
  closeWhisperHistoryBtn: HTMLButtonElement;
  whisperHistoryList: HTMLElement;
  whisperInput: HTMLInputElement;
  whisperCharCount: HTMLElement;
  sendWhisperBtn: HTMLButtonElement;
  closeWhisperBtn: HTMLButtonElement;
  musicBtn: HTMLButtonElement;
  musicPopover: HTMLElement;
  closeMusicBtn: HTMLButtonElement;
  musicPlayBtn: HTMLButtonElement;
  musicViz: HTMLElement;
  musicStatusLabel: HTMLElement;
  musicTrackGroup: HTMLElement;
  musicUploadBtn: HTMLButtonElement;
  musicFileInput: HTMLInputElement;
  musicFileName: HTMLElement;
  toggleBeatSync: HTMLButtonElement;
  musicVolumeSlider: HTMLInputElement;
  textFireworkChips: HTMLElement;
  textFireworkInput: HTMLInputElement;
  sendTextFireworkBtn: HTMLButtonElement;
  choreographyGroup: HTMLElement;
  studioCountdownBtn: HTMLButtonElement;
  countdownOverlay: HTMLElement;
  countdownNumber: HTMLElement;
  countdownCaption: HTMLElement;
  snapshotBtn: HTMLButtonElement;
  soundBtn: HTMLButtonElement;
  soundIconOff: SVGElement;
  soundIconOn: SVGElement;
  settingsBtn: HTMLButtonElement;
  settingsPopover: HTMLElement;
  closeSettingsBtn: HTMLButtonElement;
  qualityGroup: HTMLElement;
  toggleWebGL: HTMLButtonElement;
  toggleAmbience: HTMLButtonElement;
  toggleParallax: HTMLButtonElement;
  toggleShake: HTMLButtonElement;
  toggleSharkBuddy: HTMLButtonElement;
  cinemaBtn: HTMLButtonElement;
  cinemaRestoreBtn: HTMLButtonElement;
  roomModal: HTMLElement;
  roomModalTitle: HTMLElement;
  roomLiveDot: HTMLElement;
  quickCopyLinkBtn: HTMLButtonElement;
  closeModalBtn: HTMLButtonElement;
  roomSetupView: HTMLElement;
  roomActiveView: HTMLElement;
  roomReconnectNotice: HTMLElement;
  tabRoomStatus: HTMLButtonElement;
  tabRoomMap: HTMLButtonElement;
  tabRoomManage: HTMLButtonElement;
  panelRoomStatus: HTMLElement;
  panelRoomMap: HTMLElement;
  panelRoomManage: HTMLElement;
  tabMapLive: HTMLButtonElement;
  tabMapHistory: HTMLButtonElement;
  mapHistoryCount: HTMLElement;
  panelMapLive: HTMLElement;
  panelMapHistory: HTMLElement;
  mapGpsStatus: HTMLElement;
  fitMapBoundsBtn: HTMLButtonElement;
  refreshLocationBtn: HTMLButtonElement;
  roomMapCanvas: HTMLElement;
  mapDistancePill: HTMLButtonElement;
  mapMemberCards: HTMLElement;
  mapHistoryFilters: HTMLElement;
  mapHistoryList: HTMLElement;
  roomActiveHint: HTMLElement;
  displayNameInput: HTMLInputElement;
  activeNameInput: HTMLInputElement;
  saveNameBtn: HTMLButtonElement;
  tabCreate: HTMLButtonElement;
  tabJoin: HTMLButtonElement;
  panelCreate: HTMLElement;
  panelJoin: HTMLElement;
  createRoomConfirmBtn: HTMLButtonElement;
  joinCodeInput: HTMLInputElement;
  joinRoomConfirmBtn: HTMLButtonElement;
  transportBadge: HTMLElement;
  activeRoomCode: HTMLElement;
  memberCountLabel: HTMLElement;
  memberList: HTMLElement;
  copyRoomBtn: HTMLButtonElement;
  copyLinkBtn: HTMLButtonElement;
  leaveRoomBtn: HTMLButtonElement;
}

export function getHudElements(): HudElements {
  const byId = <T extends HTMLElement | SVGElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required element #${id}`);
    return el as T;
  };
  return {
    stage: byId("stage"),
    canvas: byId("sceneCanvas"),
    webglCanvas: byId("webglCanvas"),
    overlayCanvas: byId("overlayCanvas"),
    sceneFade: byId("sceneFade"),
    statusDot: byId("statusDot"),
    locEn: byId("locEn"),
    locClock: byId("locClock"),
    locTh: byId("locTh"),
    locSubtitle: byId("locSubtitle"),
    statusPresetGrid: byId("statusPresetGrid"),
    statusCustomInput: byId("statusCustomInput"),
    saveStatusBtn: byId("saveStatusBtn"),
    clearStatusBtn: byId("clearStatusBtn"),
    pinInlineBox: byId("pinInlineBox"),
    roomProfilePin: byId("roomProfilePin"),
    switchPinOverlayBtn: byId("switchPinOverlayBtn"),
    pinGateOverlay: byId("pinGateOverlay"),
    pinLoginView: byId("pinLoginView"),
    pinRegisterView: byId("pinRegisterView"),
    pinGateRoomBadge: byId("pinGateRoomBadge"),
    pinRegRoomBadge: byId("pinRegRoomBadge"),
    pinGateTitle: byId("pinGateTitle"),
    pinDots: byId("pinDots"),
    pinLoginStatus: byId("pinLoginStatus"),
    pinKeypad: byId("pinKeypad"),
    pinGoRegisterBtn: byId("pinGoRegisterBtn"),
    pinCancelOrDeleteBtn: byId("pinCancelOrDeleteBtn"),
    pinRegNameInput: byId("pinRegNameInput"),
    pinRegPinInput: byId("pinRegPinInput"),
    pinRegConfirmInput: byId("pinRegConfirmInput"),
    pinRegError: byId("pinRegError"),
    pinRegSubmitBtn: byId("pinRegSubmitBtn"),
    pinBackToLoginBtn: byId("pinBackToLoginBtn"),
    pinRegCancelBtn: byId("pinRegCancelBtn"),
    tapHint: byId("tapHint"),
    launcherActivity: byId("launcherActivity"),
    toastStack: byId("toastStack"),
    destRow: byId("destRow"),
    destPickerBtn: byId("destPickerBtn"),
    destPickerLabel: byId("destPickerLabel"),
    destPopover: byId("destPopover"),
    shapeGroup: byId("shapeGroup"),
    colorGroup: byId("colorGroup"),
    fireworkPickerBtn: byId("fireworkPickerBtn"),
    fireworkPickerLabel: byId("fireworkPickerLabel"),
    fireworkPickerSwatch: byId("fireworkPickerSwatch"),
    fireworkPopover: byId("fireworkPopover"),
    autoShowBtn: byId("autoShowBtn"),
    countdownBtn: byId("countdownBtn"),
    finaleBtn: byId("finaleBtn"),
    reactionBar: byId("reactionBar"),
    reactionPickerBtn: byId("reactionPickerBtn"),
    reactionPopover: byId("reactionPopover"),
    watchTogetherBtn: byId("watchTogetherBtn"),
    watchTogetherLabel: byId("watchTogetherLabel"),
    lanternBtn: byId("lanternBtn"),
    lanternBtnLabel: byId("lanternBtnLabel"),
    lanternCountBadge: byId("lanternCountBadge"),
    lanternBackdrop: byId("lanternBackdrop"),
    lanternPopover: byId("lanternPopover"),
    lanternTabs: byId("lanternTabs"),
    tabLanternCompose: byId("tabLanternCompose"),
    tabLanternSaved: byId("tabLanternSaved"),
    lanternSavedTabCount: byId("lanternSavedTabCount"),
    panelLanternCompose: byId("panelLanternCompose"),
    lanternTintName: byId("lanternTintName"),
    lanternCharCount: byId("lanternCharCount"),
    moreMenuBtn: byId("moreMenuBtn"),
    moreMenuPopover: byId("moreMenuPopover"),
    closeMoreMenuBtn: byId("closeMoreMenuBtn"),
    moreActiveDot: byId("moreActiveDot"),
    soundStatusBadge: byId("soundStatusBadge"),
    musicMenuMeta: byId("musicMenuMeta"),
    closeLanternBtn: byId("closeLanternBtn"),
    lanternInput: byId("lanternInput"),
    sendLanternBtn: byId("sendLanternBtn"),
    quickWishChips: byId("quickWishChips"),
    savedLanternsSection: byId("savedLanternsSection"),
    savedLanternsTitle: byId("savedLanternsTitle"),
    savedLanternsList: byId("savedLanternsList"),
    clearLanternsBtn: byId("clearLanternsBtn"),
    showStudioBtn: byId("showStudioBtn"),
    showStudioPopover: byId("showStudioPopover"),
    closeShowStudioBtn: byId("closeShowStudioBtn"),
    whisperBtn: byId("whisperBtn"),
    whisperUnreadDot: byId("whisperUnreadDot"),
    whisperStream: byId("whisperStream"),
    whisperBar: byId("whisperBar"),
    whisperQuickChips: byId("whisperQuickChips"),
    whisperHistoryBtn: byId("whisperHistoryBtn"),
    whisperHistoryDrawer: byId("whisperHistoryDrawer"),
    whisperHistoryTitle: byId("whisperHistoryTitle"),
    clearWhisperHistoryBtn: byId("clearWhisperHistoryBtn"),
    closeWhisperHistoryBtn: byId("closeWhisperHistoryBtn"),
    whisperHistoryList: byId("whisperHistoryList"),
    whisperInput: byId("whisperInput"),
    whisperCharCount: byId("whisperCharCount"),
    sendWhisperBtn: byId("sendWhisperBtn"),
    closeWhisperBtn: byId("closeWhisperBtn"),
    musicBtn: byId("musicBtn"),
    musicPopover: byId("musicPopover"),
    closeMusicBtn: byId("closeMusicBtn"),
    musicPlayBtn: byId("musicPlayBtn"),
    musicViz: byId("musicViz"),
    musicStatusLabel: byId("musicStatusLabel"),
    musicTrackGroup: byId("musicTrackGroup"),
    musicUploadBtn: byId("musicUploadBtn"),
    musicFileInput: byId("musicFileInput"),
    musicFileName: byId("musicFileName"),
    toggleBeatSync: byId("toggleBeatSync"),
    musicVolumeSlider: byId("musicVolumeSlider"),
    textFireworkChips: byId("textFireworkChips"),
    textFireworkInput: byId("textFireworkInput"),
    sendTextFireworkBtn: byId("sendTextFireworkBtn"),
    choreographyGroup: byId("choreographyGroup"),
    studioCountdownBtn: byId("studioCountdownBtn"),
    countdownOverlay: byId("countdownOverlay"),
    countdownNumber: byId("countdownNumber"),
    countdownCaption: byId("countdownCaption"),
    snapshotBtn: byId("snapshotBtn"),
    soundBtn: byId("soundBtn"),
    soundIconOff: byId("soundIconOff"),
    soundIconOn: byId("soundIconOn"),
    settingsBtn: byId("settingsBtn"),
    settingsPopover: byId("settingsPopover"),
    closeSettingsBtn: byId("closeSettingsBtn"),
    qualityGroup: byId("qualityGroup"),
    toggleWebGL: byId("toggleWebGL"),
    toggleAmbience: byId("toggleAmbience"),
    toggleParallax: byId("toggleParallax"),
    toggleShake: byId("toggleShake"),
    toggleSharkBuddy: byId("toggleSharkBuddy"),
    cinemaBtn: byId("cinemaBtn"),
    cinemaRestoreBtn: byId("cinemaRestoreBtn"),
    roomModal: byId("roomModal"),
    roomModalTitle: byId("roomModalTitle"),
    roomLiveDot: byId("roomLiveDot"),
    quickCopyLinkBtn: byId("quickCopyLinkBtn"),
    closeModalBtn: byId("closeModalBtn"),
    roomSetupView: byId("roomSetupView"),
    roomActiveView: byId("roomActiveView"),
    roomReconnectNotice: byId("roomReconnectNotice"),
    tabRoomStatus: byId("tabRoomStatus"),
    tabRoomMap: byId("tabRoomMap"),
    tabRoomManage: byId("tabRoomManage"),
    panelRoomStatus: byId("panelRoomStatus"),
    panelRoomMap: byId("panelRoomMap"),
    panelRoomManage: byId("panelRoomManage"),
    tabMapLive: byId("tabMapLive"),
    tabMapHistory: byId("tabMapHistory"),
    mapHistoryCount: byId("mapHistoryCount"),
    panelMapLive: byId("panelMapLive"),
    panelMapHistory: byId("panelMapHistory"),
    mapGpsStatus: byId("mapGpsStatus"),
    fitMapBoundsBtn: byId("fitMapBoundsBtn"),
    refreshLocationBtn: byId("refreshLocationBtn"),
    roomMapCanvas: byId("roomMapCanvas"),
    mapDistancePill: byId("mapDistancePill"),
    mapMemberCards: byId("mapMemberCards"),
    mapHistoryFilters: byId("mapHistoryFilters"),
    mapHistoryList: byId("mapHistoryList"),
    roomActiveHint: byId("roomActiveHint"),
    displayNameInput: byId("displayNameInput"),
    activeNameInput: byId("activeNameInput"),
    saveNameBtn: byId("saveNameBtn"),
    tabCreate: byId("tabCreate"),
    tabJoin: byId("tabJoin"),
    panelCreate: byId("panelCreate"),
    panelJoin: byId("panelJoin"),
    createRoomConfirmBtn: byId("createRoomConfirmBtn"),
    joinCodeInput: byId("joinCodeInput"),
    joinRoomConfirmBtn: byId("joinRoomConfirmBtn"),
    transportBadge: byId("transportBadge"),
    activeRoomCode: byId("activeRoomCode"),
    memberCountLabel: byId("memberCountLabel"),
    memberList: byId("memberList"),
    copyRoomBtn: byId("copyRoomBtn"),
    copyLinkBtn: byId("copyLinkBtn"),
    leaveRoomBtn: byId("leaveRoomBtn")
  };
}

export function showToast(el: HudElements, message: string): void {
  const item = document.createElement("div");
  item.className = "toast-item";
  item.textContent = message;
  el.toastStack.appendChild(item);
  window.setTimeout(() => {
    item.style.transition = "opacity 0.32s ease, transform 0.32s ease";
    item.style.opacity = "0";
    item.style.transform = "translateY(-6px)";
    window.setTimeout(() => item.remove(), 350);
  }, 2800);
}

export function formatLocalTime(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("th-TH", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(new Date());
  } catch {
    return "--:--";
  }
}

export function updateLocationHeader(el: HudElements, destId: DestinationId): void {
  const dest = getDestination(destId);
  el.locEn.textContent = dest.en;
  el.locTh.textContent = dest.th;
  el.locSubtitle.textContent = `• ${dest.subtitleTh}`;
  el.locClock.textContent = formatLocalTime(dest.timezone);
}

export function buildDockControls(
  el: HudElements,
  onSelectDest: (id: DestinationId) => void,
  onSelectShape: (id: FireworkShape) => void,
  onSelectPalette: (id: PaletteId) => void
): void {
  DESTINATIONS.forEach((d) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dest-pill";
    btn.dataset.id = d.id;
    btn.textContent = d.shortTh;
    btn.addEventListener("click", () => onSelectDest(d.id));
    el.destRow.appendChild(btn);
  });

  SHAPES.forEach((s) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "shape-pill";
    btn.dataset.id = s.id;
    btn.textContent = s.label;
    btn.addEventListener("click", () => onSelectShape(s.id));
    el.shapeGroup.appendChild(btn);
  });

  PALETTES.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-dot";
    btn.dataset.id = p.id;
    btn.title = p.label;
    btn.style.background = p.swatch;
    btn.addEventListener("click", () => onSelectPalette(p.id));
    el.colorGroup.appendChild(btn);
  });
}

export function syncDockActiveStates(
  el: HudElements,
  destId: DestinationId,
  shape: FireworkShape,
  palette: PaletteId
): void {
  el.destRow.querySelectorAll<HTMLButtonElement>(".dest-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === destId);
  });
  el.shapeGroup.querySelectorAll<HTMLButtonElement>(".shape-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === shape);
  });
  el.colorGroup.querySelectorAll<HTMLButtonElement>(".color-dot").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === palette);
  });

  // Update compact single-row picker summaries
  el.destPickerLabel.textContent = getDestination(destId).shortTh;
  const shapeCfg = SHAPES.find((s) => s.id === shape);
  el.fireworkPickerLabel.textContent = shapeCfg?.label ?? "สุ่ม";
  const palCfg = PALETTES.find((p) => p.id === palette);
  if (palCfg) {
    el.fireworkPickerSwatch.style.background = palCfg.swatch;
  }
}

export function syncSettingsUI(el: HudElements, settings: AppSettings): void {
  el.qualityGroup.querySelectorAll<HTMLButtonElement>(".seg-btn").forEach((b) => {
    b.classList.toggle("active", (b.dataset.quality as QualityLevel) === settings.quality);
  });
  el.toggleWebGL.classList.toggle("active", settings.webgl);
  el.toggleAmbience.classList.toggle("active", settings.ambience);
  el.toggleParallax.classList.toggle("active", settings.parallax);
  el.toggleShake.classList.toggle("active", settings.screenShake);
  el.toggleSharkBuddy.classList.toggle("active", settings.sharkBuddy);
}

function createStatusTimeElement(
  updatedAt: number,
  className = "member-status-time"
): HTMLTimeElement | null {
  const formatted = formatStatusTimestampTh(updatedAt);
  if (!formatted.primary) return null;

  const timeEl = document.createElement("time");
  timeEl.className = className;
  timeEl.dateTime = new Date(updatedAt).toISOString();
  timeEl.title = formatted.full;

  if (formatted.relative) {
    const relEl = document.createElement("span");
    relEl.className = "member-status-rel";
    relEl.textContent = formatted.relative;
    timeEl.appendChild(relEl);

    const sepEl = document.createElement("span");
    sepEl.className = "member-status-time-sep";
    sepEl.setAttribute("aria-hidden", "true");
    sepEl.textContent = "·";
    timeEl.appendChild(sepEl);
  }

  const clockEl = document.createElement("span");
  clockEl.className = "member-status-clock";
  clockEl.textContent = formatted.primary;
  timeEl.appendChild(clockEl);

  return timeEl;
}

function createPresenceHeaderElement(online: boolean, lastSeenAt?: number): HTMLElement {
  const pill = document.createElement("span");
  if (online) {
    pill.className = "member-presence-pill online";
    pill.textContent = "ออนไลน์";
    return pill;
  }
  if (Number.isFinite(lastSeenAt)) {
    const timeEl = createStatusTimeElement(lastSeenAt as number, "member-presence-time");
    if (timeEl) {
      pill.className = "member-presence-pill";
      const label = document.createElement("span");
      label.className = "member-presence-label";
      label.textContent = "ล่าสุด";
      pill.appendChild(label);
      pill.appendChild(timeEl);
      return pill;
    }
  }
  pill.className = "member-presence-pill offline";
  pill.textContent = "ออฟไลน์";
  return pill;
}

function createStatusBubbleElement(emoji: string, text: string, updatedAt?: number): HTMLElement {
  const bubble = document.createElement("div");
  bubble.className = "member-status-bubble";

  const statusText = document.createElement("div");
  statusText.className = "member-status-text";
  statusText.appendChild(document.createTextNode(`${emoji} ${text}`));

  if (updatedAt) {
    const formatted = formatStatusClockShortTh(updatedAt);
    if (formatted.label) {
      const timeEl = document.createElement("time");
      timeEl.className = "member-status-inline-time";
      timeEl.dateTime = new Date(updatedAt).toISOString();
      timeEl.title = formatted.full;
      timeEl.textContent = `(${formatted.label})`;
      statusText.appendChild(timeEl);
    }
  }

  bubble.appendChild(statusText);
  return bubble;
}

export function syncRoomUI(el: HudElements, room: RoomState): void {
  const inRoom = Boolean(room.code);
  const isConnecting = room.transport === "connecting";
  const isReconnecting = room.transport === "reconnecting";

  el.watchTogetherBtn.classList.toggle("live-room", inRoom);
  el.statusDot.classList.toggle("live", inRoom && room.transport === "online");
  el.reactionPickerBtn.classList.toggle("visible", inRoom);
  if (!inRoom) {
    el.reactionPopover.classList.remove("open");
    el.reactionPickerBtn.classList.remove("open");
  }

  if (inRoom && room.code) {
    el.roomModalTitle.textContent = room.isSpecial ? `★ ${room.code}` : `ห้อง ${room.code}`;
    el.roomLiveDot.style.display = "inline-block";
    el.roomLiveDot.classList.toggle("online", room.transport === "online");
    el.roomLiveDot.classList.toggle("reconnecting", isConnecting || isReconnecting);
    el.roomLiveDot.classList.toggle("offline", room.transport === "none");
    el.quickCopyLinkBtn.style.display = "inline-flex";

    const uniqueOnlineMap = new Map<string, (typeof room.members)[number]>();
    for (const m of room.members) {
      const key = m.profileId || m.id;
      const existing = uniqueOnlineMap.get(key);
      if (!existing || m.id === room.memberId) {
        uniqueOnlineMap.set(key, m);
      }
    }
    const uniqueOnlineMembers = Array.from(uniqueOnlineMap.values());

    if (isReconnecting) {
      el.watchTogetherLabel.textContent = room.isSpecial
        ? `★ ${room.code} • กำลังต่อใหม่...`
        : `ห้อง ${room.code} • กำลังต่อใหม่...`;
    } else {
      el.watchTogetherLabel.textContent = room.isSpecial
        ? `★ ${room.code} • ${uniqueOnlineMembers.length} คน`
        : `ห้อง ${room.code} • ${uniqueOnlineMembers.length} คน`;
    }
    el.roomSetupView.style.display = "none";
    el.roomActiveView.style.display = "flex";
    el.pinInlineBox.style.display = room.isSpecial ? "flex" : "none";
    el.activeRoomCode.textContent = room.code;
    el.roomActiveHint.textContent = room.isSpecial
      ? "ห้องพิเศษถาวร ✨ โคมข้อความและสถานะจะรอให้เพื่อนเข้ามาเห็นเสมอ"
      : "ส่งรหัสหรือลิงก์ด้านล่างให้เพื่อนเข้ามาชมพลุด้วยกันได้เลย";
    el.memberCountLabel.textContent = `สมาชิกในห้อง (${uniqueOnlineMembers.length} คนออนไลน์)`;

    let badgeText = "● ขาดการเชื่อมต่อ";
    if (room.transport === "online") {
      badgeText = "● เชื่อมต่อสดออนไลน์ (WebSocket)";
    } else if (room.transport === "reconnecting") {
      badgeText = "● กำลังเชื่อมต่อห้องใหม่...";
    } else if (room.transport === "connecting") {
      badgeText = "● กำลังเชื่อมต่อเซิร์ฟเวอร์...";
    } else if (room.transport === "local-tabs") {
      badgeText = "● โหมดซิงก์หลายแท็บในเครื่อง";
    }
    el.transportBadge.textContent = badgeText;
    el.transportBadge.classList.toggle("reconnecting", isReconnecting || isConnecting);
    el.transportBadge.classList.toggle("offline", room.transport === "none");

    const showReconnectNotice = isReconnecting || isConnecting || room.transport === "none";
    el.roomReconnectNotice.style.display = showReconnectNotice ? "inline-flex" : "none";
    el.roomReconnectNotice.textContent = badgeText;
    el.roomReconnectNotice.classList.toggle("reconnecting", isReconnecting || isConnecting);
    el.roomReconnectNotice.classList.toggle("offline", room.transport === "none");

    const statusByProfile = new Map<string, MemberStatus>();
    for (const s of room.statuses) {
      statusByProfile.set(s.profileId, s);
    }
    const presenceByProfile = new Map<string, MemberPresence>();
    for (const p of room.presence ?? []) {
      presenceByProfile.set(p.profileId, p);
    }

    el.memberList.innerHTML = "";
    const renderedProfiles = new Set<string>();

    uniqueOnlineMembers.forEach((m) => {
      const isSelf = m.id === room.memberId;
      const saved = m.profileId ? statusByProfile.get(m.profileId) : null;
      if (m.profileId) renderedProfiles.add(m.profileId);

      const item = document.createElement("div");
      item.className = "member-status-item online";

      const dot = document.createElement("span");
      dot.className = "status-presence-dot online";

      const body = document.createElement("div");
      body.className = "member-status-body";

      const top = document.createElement("div");
      top.className = "member-status-top";

      const nameEl = document.createElement("span");
      nameEl.className = "member-status-name";
      nameEl.textContent = m.name;
      top.appendChild(nameEl);

      if (isSelf) {
        const selfBadge = document.createElement("span");
        selfBadge.className = "member-self-badge";
        selfBadge.textContent = "ฉัน";
        top.appendChild(selfBadge);
      }

      const st = m.status ?? (saved ? { emoji: saved.emoji, text: saved.text, updatedAt: saved.updatedAt } : null);
      top.appendChild(createPresenceHeaderElement(true));

      body.appendChild(top);
      if (st?.text) {
        body.appendChild(createStatusBubbleElement(st.emoji, st.text, st.updatedAt));
      } else {
        const statusText = document.createElement("div");
        statusText.className = "member-status-text empty";
        statusText.textContent = "ยังไม่ได้ตั้งสถานะ";
        body.appendChild(statusText);
      }

      item.appendChild(dot);
      item.appendChild(body);

      el.memberList.appendChild(item);
    });

    // Offline members merged from persisted statuses and presence in special rooms
    const offlineMap = new Map<
      string,
      { profileId: string; name: string; status: MemberStatus | null; lastSeenAt?: number }
    >();
    for (const s of room.statuses) {
      if (renderedProfiles.has(s.profileId) || s.online) continue;
      offlineMap.set(s.profileId, {
        profileId: s.profileId,
        name: s.name,
        status: s,
        lastSeenAt: s.lastSeenAt ?? presenceByProfile.get(s.profileId)?.lastSeenAt
      });
    }
    for (const p of room.presence ?? []) {
      if (renderedProfiles.has(p.profileId) || p.online) continue;
      const existing = offlineMap.get(p.profileId);
      if (existing) {
        existing.lastSeenAt = p.lastSeenAt;
        if (p.name) existing.name = p.name;
      } else {
        offlineMap.set(p.profileId, {
          profileId: p.profileId,
          name: p.name,
          status: null,
          lastSeenAt: p.lastSeenAt
        });
      }
    }

    const offlineEntries = Array.from(offlineMap.values()).sort((a, b) => {
      const aTime = Math.max(a.lastSeenAt ?? 0, a.status?.updatedAt ?? 0);
      const bTime = Math.max(b.lastSeenAt ?? 0, b.status?.updatedAt ?? 0);
      return bTime - aTime;
    });

    offlineEntries.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "member-status-item";

      const dot = document.createElement("span");
      dot.className = "status-presence-dot";

      const body = document.createElement("div");
      body.className = "member-status-body";

      const top = document.createElement("div");
      top.className = "member-status-top";

      const nameEl = document.createElement("span");
      nameEl.className = "member-status-name";
      nameEl.textContent = entry.name;
      top.appendChild(nameEl);

      top.appendChild(createPresenceHeaderElement(false, entry.lastSeenAt));

      body.appendChild(top);

      if (entry.status?.text) {
        body.appendChild(
          createStatusBubbleElement(entry.status.emoji, entry.status.text, entry.status.updatedAt)
        );
      }

      item.appendChild(dot);
      item.appendChild(body);

      el.memberList.appendChild(item);
    });
  } else {
    el.roomModalTitle.textContent = "ดูพลุพร้อมเพื่อน";
    el.roomLiveDot.style.display = "none";
    el.quickCopyLinkBtn.style.display = "none";
    el.roomReconnectNotice.style.display = "none";
    el.watchTogetherLabel.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "ดูพร้อมเพื่อน";
    el.roomSetupView.style.display = "flex";
    el.roomActiveView.style.display = "none";
    el.createRoomConfirmBtn.disabled = isConnecting;
    el.joinRoomConfirmBtn.disabled = isConnecting;
    el.createRoomConfirmBtn.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "สร้างห้องชมพลุเลย";
    el.joinRoomConfirmBtn.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "เข้าห้องกับเพื่อน";
  }
}

export interface LocalStatusValue {
  emoji: string;
  text: string;
  updatedAt: number;
}

export function buildStatusPresetChips(
  el: HudElements,
  onSelectPreset: (emoji: string, text: string) => void
): void {
  el.statusPresetGrid.innerHTML = "";
  STATUS_PRESETS.forEach((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "status-preset-btn";
    btn.dataset.emoji = preset.emoji;
    btn.dataset.text = preset.text;
    btn.textContent = `${preset.emoji} ${preset.text}`;
    btn.addEventListener("click", () => onSelectPreset(preset.emoji, preset.text));
    el.statusPresetGrid.appendChild(btn);
  });
}

export function syncStatusControls(
  el: HudElements,
  activeStatus: LocalStatusValue | null
): void {
  el.statusPresetGrid.querySelectorAll<HTMLButtonElement>(".status-preset-btn").forEach((btn) => {
    btn.classList.toggle(
      "active",
      Boolean(activeStatus?.text && btn.dataset.text === activeStatus.text)
    );
  });
  el.clearStatusBtn.style.display = activeStatus?.text ? "inline-flex" : "none";
}

export function syncProfilePinUI(el: HudElements, pin: string): void {
  el.roomProfilePin.textContent = pin ? `PIN: ${pin}` : "PIN: ----";
}

function formatLanternTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat("th-TH", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function renderSavedLanterns(
  el: HudElements,
  lanterns: SavedLantern[],
  isSpecial: boolean,
  onDelete: (id: string) => void,
  onSelect?: (id: string) => void
): void {
  el.lanternTabs.style.display = isSpecial ? "grid" : "none";
  el.lanternSavedTabCount.textContent = `(${lanterns.length})`;
  if (!isSpecial) {
    el.savedLanternsSection.style.display = "none";
    el.panelLanternCompose.style.display = "flex";
    el.tabLanternCompose.classList.add("active");
    el.tabLanternCompose.setAttribute("aria-selected", "true");
    el.tabLanternSaved.classList.remove("active");
    el.tabLanternSaved.setAttribute("aria-selected", "false");
  }
  el.savedLanternsTitle.textContent = `โคมข้อความที่ฝากไว้ (${lanterns.length})`;
  el.lanternBtnLabel.textContent = "ปล่อยโคม";
  el.lanternCountBadge.textContent = String(lanterns.length);
  el.lanternCountBadge.style.display = isSpecial && lanterns.length > 0 ? "inline-flex" : "none";
  el.clearLanternsBtn.style.display = isSpecial && lanterns.length > 0 ? "inline-flex" : "none";
  el.clearLanternsBtn.classList.remove("confirming");
  el.clearLanternsBtn.textContent = "ล้างทั้งหมด";

  el.savedLanternsList.innerHTML = "";
  if (!isSpecial || lanterns.length === 0) {
    const empty = document.createElement("div");
    empty.className = "saved-empty";
    empty.textContent = "ยังไม่มีโคมข้อความฝากไว้";
    el.savedLanternsList.appendChild(empty);
    return;
  }

  [...lanterns].reverse().forEach((item) => {
    const row = document.createElement("div");
    row.className = "saved-lantern-item";

    const dot = document.createElement("span");
    dot.className = `saved-lantern-dot ${item.tint}`;

    const body = document.createElement("div");
    body.className = "saved-lantern-body";
    if (onSelect) {
      body.title = "แตะเพื่อดูโคมนี้บนท้องฟ้า";
      body.addEventListener("click", () => onSelect(item.id));
    }

    const text = document.createElement("div");
    text.className = "saved-lantern-text";
    text.textContent = item.text;

    const meta = document.createElement("div");
    meta.className = "saved-lantern-meta";
    const timeStr = formatLanternTime(item.createdAt);
    meta.textContent = timeStr ? `${item.senderName} • ${timeStr}` : item.senderName;

    body.appendChild(text);
    body.appendChild(meta);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "saved-lantern-del";
    del.title = "ลบโคมข้อความนี้";
    del.setAttribute("aria-label", "ลบโคมข้อความนี้");
    del.textContent = "×";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      onDelete(item.id);
    });

    row.appendChild(dot);
    row.appendChild(body);
    row.appendChild(del);
    el.savedLanternsList.appendChild(row);
  });
}

export function copyText(text: string): void {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => {});
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } catch {
    // Ignore
  }
  document.body.removeChild(ta);
}

function dismissWhisperBubble(bubble: HTMLElement): void {
  if (bubble.dataset.leaving === "1") return;
  bubble.dataset.leaving = "1";
  bubble.classList.add("leaving");
  window.setTimeout(() => bubble.remove(), 560);
}

export function spawnWhisperBubble(
  el: HudElements,
  text: string,
  senderName: string,
  isSelf: boolean,
  onTap?: () => void
): void {
  const clean = text.trim().slice(0, 60);
  if (!clean) return;

  const bubble = document.createElement("div");
  bubble.className = isSelf ? "whisper-bubble self" : "whisper-bubble";
  if (onTap) {
    bubble.title = "แตะเพื่อตอบกระซิบ";
    bubble.addEventListener("click", () => onTap());
  }

  if (senderName) {
    const sender = document.createElement("span");
    sender.className = "whisper-sender";
    sender.textContent = `${senderName}:`;
    bubble.appendChild(sender);
  }

  const body = document.createElement("span");
  body.textContent = clean;
  bubble.appendChild(body);

  el.whisperStream.appendChild(bubble);

  const maxBubbles = window.innerWidth < 720 ? 4 : 5;
  const activeBubbles = Array.from(el.whisperStream.children).filter(
    (node): node is HTMLElement => node instanceof HTMLElement && node.dataset.leaving !== "1"
  );
  while (activeBubbles.length > maxBubbles) {
    const oldest = activeBubbles.shift();
    if (oldest) dismissWhisperBubble(oldest);
  }

  const durationMs = computeWhisperDurationMs(clean);
  window.setTimeout(() => dismissWhisperBubble(bubble), Math.max(1200, durationMs - 550));
}

function formatWhisperClock(ts: number): string {
  try {
    return new Intl.DateTimeFormat("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function renderWhisperHistory(
  el: HudElements,
  entries: readonly WhisperEntry[],
  onDelete?: (id: string) => void,
  options?: { scrollToBottom?: boolean }
): void {
  const hasEntries = entries.length > 0;
  el.whisperHistoryBtn.style.display = hasEntries ? "inline-flex" : "none";
  el.whisperHistoryBtn.textContent = hasEntries ? `ล่าสุด (${entries.length})` : "ล่าสุด";
  el.whisperHistoryTitle.textContent = `กระซิบล่าสุด (${entries.length})`;
  el.clearWhisperHistoryBtn.style.display = hasEntries ? "inline-flex" : "none";
  if (!hasEntries) {
    el.clearWhisperHistoryBtn.classList.remove("confirming");
    el.clearWhisperHistoryBtn.textContent = "ล้างทั้งหมด";
    el.whisperHistoryDrawer.classList.remove("open");
    el.whisperHistoryBtn.classList.remove("active");
    el.whisperHistoryBtn.setAttribute("aria-expanded", "false");
  }

  el.whisperHistoryList.innerHTML = "";
  entries.forEach((entry) => {
    const row = document.createElement("div");
    row.className = entry.isSelf ? "whisper-history-item self" : "whisper-history-item";

    const body = document.createElement("div");
    body.className = "whisper-history-body";

    const meta = document.createElement("div");
    meta.className = "whisper-history-meta";

    const sender = document.createElement("span");
    sender.className = "whisper-history-sender";
    sender.textContent = entry.senderName || (entry.isSelf ? "ฉัน" : "เพื่อน");

    const time = document.createElement("span");
    time.className = "whisper-history-time";
    time.textContent = formatWhisperClock(entry.timestamp);

    meta.appendChild(sender);
    meta.appendChild(time);

    const text = document.createElement("div");
    text.className = "whisper-history-text";
    text.textContent = entry.text;

    body.appendChild(meta);
    body.appendChild(text);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "whisper-history-del";
    del.title = "ลบข้อความนี้";
    del.setAttribute("aria-label", "ลบข้อความนี้");
    del.textContent = "×";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      onDelete?.(entry.id);
    });

    row.appendChild(body);
    row.appendChild(del);
    el.whisperHistoryList.appendChild(row);
  });

  if (options?.scrollToBottom && el.whisperHistoryDrawer.classList.contains("open")) {
    el.whisperHistoryList.scrollTop = el.whisperHistoryList.scrollHeight;
  }
}

export function bindLanternTintSelector(onSelect: (tint: LanternTint) => void): void {
  const dots = document.querySelectorAll<HTMLButtonElement>(".tint-dot");
  dots.forEach((dot) => {
    dot.addEventListener("click", () => {
      dots.forEach((d) => d.classList.remove("active"));
      dot.classList.add("active");
      const tint = (dot.dataset.tint as LanternTint) || "gold";
      onSelect(tint);
    });
  });
}

export function renderLauncherActivity(
  container: HTMLElement,
  entries: readonly SenderActivityEntry[]
): void {
  const existingMap = new Map<string, HTMLElement>();
  Array.from(container.children).forEach((child) => {
    if (!(child instanceof HTMLElement)) return;
    const key = child.dataset.sender;
    if (key) existingMap.set(key, child);
  });

  const activeNames = new Set<string>();
  const orderedNodes: HTMLElement[] = [];

  for (const entry of entries) {
    activeNames.add(entry.name);
    let pill = existingMap.get(entry.name);
    const nextCountText = `×${entry.count}`;

    if (pill) {
      pill.classList.remove("leaving");
      const dot = pill.querySelector<HTMLElement>(".launcher-dot");
      if (dot) {
        dot.style.backgroundColor = `rgb(${entry.rgb})`;
        dot.style.boxShadow = `0 0 8px rgba(${entry.rgb}, 0.85)`;
      }
      const countEl = pill.querySelector<HTMLElement>(".launcher-count");
      if (countEl && countEl.textContent !== nextCountText) {
        countEl.textContent = nextCountText;
        countEl.classList.remove("bump");
        // Force reflow so the pop animation retriggers cleanly on each rapid launch
        void countEl.offsetWidth;
        countEl.classList.add("bump");
      }
    } else {
      pill = document.createElement("div");
      pill.className = "launcher-pill";
      pill.dataset.sender = entry.name;

      const dot = document.createElement("span");
      dot.className = "launcher-dot";
      dot.style.backgroundColor = `rgb(${entry.rgb})`;
      dot.style.boxShadow = `0 0 8px rgba(${entry.rgb}, 0.85)`;

      const nameEl = document.createElement("span");
      nameEl.className = "launcher-name";
      nameEl.textContent = entry.name;

      const verbEl = document.createElement("span");
      verbEl.className = "launcher-verb";
      verbEl.textContent = "กำลังจุดพลุ";

      const countEl = document.createElement("span");
      countEl.className = "launcher-count bump";
      countEl.textContent = nextCountText;

      pill.appendChild(dot);
      pill.appendChild(nameEl);
      pill.appendChild(verbEl);
      pill.appendChild(countEl);
    }

    orderedNodes.push(pill);
  }

  // Keep newest-first DOM order without unnecessary churn
  orderedNodes.forEach((node, idx) => {
    const currentAtIdx = container.children[idx];
    if (currentAtIdx !== node) {
      container.insertBefore(node, currentAtIdx ?? null);
    }
  });

  for (const [name, pill] of existingMap) {
    if (activeNames.has(name)) continue;
    if (pill.classList.contains("leaving")) continue;
    pill.classList.add("leaving");
    window.setTimeout(() => {
      if (pill.classList.contains("leaving")) {
        pill.remove();
      }
    }, 340);
  }
}

export function clearLauncherActivity(container: HTMLElement): void {
  container.innerHTML = "";
}
