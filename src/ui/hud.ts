import type {
  AppSettings,
  DestinationId,
  FireworkShape,
  LanternTint,
  PaletteId,
  QualityLevel,
  RoomState,
  SavedLantern
} from "../types";
import { DESTINATIONS, getDestination } from "../config/destinations";
import { PALETTES, SHAPES } from "../config/fireworks";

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
  tapHint: HTMLElement;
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
  lanternPopover: HTMLElement;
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
  whisperStream: HTMLElement;
  whisperBar: HTMLElement;
  whisperInput: HTMLInputElement;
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
  closeModalBtn: HTMLButtonElement;
  roomSetupView: HTMLElement;
  roomActiveView: HTMLElement;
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
    tapHint: byId("tapHint"),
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
    lanternPopover: byId("lanternPopover"),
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
    whisperStream: byId("whisperStream"),
    whisperBar: byId("whisperBar"),
    whisperInput: byId("whisperInput"),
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
    closeModalBtn: byId("closeModalBtn"),
    roomSetupView: byId("roomSetupView"),
    roomActiveView: byId("roomActiveView"),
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
    if (isReconnecting) {
      el.watchTogetherLabel.textContent = room.isSpecial
        ? `★ ${room.code} • กำลังต่อใหม่...`
        : `ห้อง ${room.code} • กำลังต่อใหม่...`;
    } else {
      el.watchTogetherLabel.textContent = room.isSpecial
        ? `★ ${room.code} • ${room.members.length} คน`
        : `ห้อง ${room.code} • ${room.members.length} คน`;
    }
    el.roomSetupView.style.display = "none";
    el.roomActiveView.style.display = "flex";
    el.activeRoomCode.textContent = room.code;
    el.roomActiveHint.textContent = room.isSpecial
      ? "ห้องพิเศษถาวร ✨ โคมข้อความที่ปล่อยไว้จะลอยรอให้เพื่อนเข้ามาเห็นเสมอ"
      : "ส่งรหัสหรือลิงก์ด้านล่างให้เพื่อนเข้ามาชมพลุด้วยกันได้เลย";
    el.memberCountLabel.textContent = `กำลังชมอยู่ด้วยกัน (${room.members.length} คน)`;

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

    el.memberList.innerHTML = "";
    room.members.forEach((m) => {
      const chip = document.createElement("span");
      chip.className = "member-chip";
      chip.textContent = m.name;
      el.memberList.appendChild(chip);
    });
  } else {
    el.watchTogetherLabel.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "ดูพร้อมเพื่อน";
    el.roomSetupView.style.display = "flex";
    el.roomActiveView.style.display = "none";
    el.createRoomConfirmBtn.disabled = isConnecting;
    el.joinRoomConfirmBtn.disabled = isConnecting;
    el.createRoomConfirmBtn.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "สร้างห้องชมพลุเลย";
    el.joinRoomConfirmBtn.textContent = isConnecting ? "กำลังเชื่อมต่อ..." : "เข้าห้องกับเพื่อน";
  }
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
  onDelete: (id: string) => void
): void {
  el.savedLanternsSection.style.display = isSpecial ? "flex" : "none";
  el.savedLanternsTitle.textContent = `โคมข้อความที่ฝากไว้ (${lanterns.length})`;
  el.lanternBtnLabel.textContent =
    isSpecial && lanterns.length > 0 ? `โคมข้อความ (${lanterns.length})` : "โคมข้อความ";
  el.clearLanternsBtn.style.display = isSpecial && lanterns.length > 0 ? "inline-flex" : "none";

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
    del.addEventListener("click", () => onDelete(item.id));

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

export function spawnWhisperBubble(
  el: HudElements,
  text: string,
  senderName: string,
  isSelf: boolean
): void {
  const clean = text.trim().slice(0, 60);
  if (!clean) return;

  const bubble = document.createElement("div");
  bubble.className = isSelf ? "whisper-bubble self" : "whisper-bubble";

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

  while (el.whisperStream.children.length > 5) {
    el.whisperStream.firstElementChild?.remove();
  }

  window.setTimeout(() => bubble.remove(), 6600);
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
