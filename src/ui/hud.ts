import type {
  AppSettings,
  DestinationId,
  FireworkShape,
  LanternTint,
  MemberStatus,
  PaletteId,
  QualityLevel,
  RoomState,
  SavedLantern
} from "../types";
import { DESTINATIONS, getDestination } from "../config/destinations";
import { PALETTES, SHAPES } from "../config/fireworks";
import { STATUS_EMOJIS, STATUS_PRESETS, formatRelativeTimeTh } from "../config/statuses";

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
  statusBoard: HTMLElement;
  statusBoardList: HTMLElement;
  statusPopover: HTMLElement;
  closeStatusBtn: HTMLButtonElement;
  statusPresetGrid: HTMLElement;
  statusEmojiRow: HTMLElement;
  statusCustomInput: HTMLInputElement;
  saveStatusBtn: HTMLButtonElement;
  clearStatusBtn: HTMLButtonElement;
  profilePinDisplay: HTMLElement;
  copyPinBtn: HTMLButtonElement;
  copyPersonalLinkBtn: HTMLButtonElement;
  profilePinInput: HTMLInputElement;
  applyPinBtn: HTMLButtonElement;
  roomProfilePin: HTMLElement;
  roomOpenStatusBtn: HTMLButtonElement;
  roomCopyPersonalLinkBtn: HTMLButtonElement;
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
    statusBoard: byId("statusBoard"),
    statusBoardList: byId("statusBoardList"),
    statusPopover: byId("statusPopover"),
    closeStatusBtn: byId("closeStatusBtn"),
    statusPresetGrid: byId("statusPresetGrid"),
    statusEmojiRow: byId("statusEmojiRow"),
    statusCustomInput: byId("statusCustomInput"),
    saveStatusBtn: byId("saveStatusBtn"),
    clearStatusBtn: byId("clearStatusBtn"),
    profilePinDisplay: byId("profilePinDisplay"),
    copyPinBtn: byId("copyPinBtn"),
    copyPersonalLinkBtn: byId("copyPersonalLinkBtn"),
    profilePinInput: byId("profilePinInput"),
    applyPinBtn: byId("applyPinBtn"),
    roomProfilePin: byId("roomProfilePin"),
    roomOpenStatusBtn: byId("roomOpenStatusBtn"),
    roomCopyPersonalLinkBtn: byId("roomCopyPersonalLinkBtn"),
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

export interface RoomUiHandlers {
  onOpenStatusPicker?: () => void;
  onDeleteOfflineStatus?: (profileId: string) => void;
}

export function syncRoomUI(el: HudElements, room: RoomState, handlers: RoomUiHandlers = {}): void {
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
      ? "ห้องพิเศษถาวร ✨ โคมข้อความและสถานะจะรอให้เพื่อนเข้ามาเห็นเสมอ"
      : "ส่งรหัสหรือลิงก์ด้านล่างให้เพื่อนเข้ามาชมพลุด้วยกันได้เลย";
    el.memberCountLabel.textContent = `สมาชิกในห้อง (${room.members.length} คนออนไลน์)`;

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

    const statusByProfile = new Map<string, MemberStatus>();
    for (const s of room.statuses) {
      statusByProfile.set(s.profileId, s);
    }

    el.memberList.innerHTML = "";
    const renderedProfiles = new Set<string>();

    room.members.forEach((m) => {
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
      const statusText = document.createElement("div");
      statusText.className = st?.text ? "member-status-text" : "member-status-text empty";
      statusText.textContent = st?.text ? `${st.emoji} ${st.text}` : "ยังไม่ได้ตั้งสถานะ";

      body.appendChild(top);
      body.appendChild(statusText);

      item.appendChild(dot);
      item.appendChild(body);

      if (st?.updatedAt) {
        const timeEl = document.createElement("span");
        timeEl.className = "member-status-time";
        timeEl.textContent = formatRelativeTimeTh(st.updatedAt);
        item.appendChild(timeEl);
      }

      if (isSelf && handlers.onOpenStatusPicker) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "member-status-edit-btn";
        editBtn.textContent = "เปลี่ยนสถานะ";
        editBtn.addEventListener("click", handlers.onOpenStatusPicker);
        item.appendChild(editBtn);
      }

      el.memberList.appendChild(item);
    });

    // Offline members with persisted status in special rooms
    room.statuses.forEach((s) => {
      if (renderedProfiles.has(s.profileId) || s.online) return;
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
      nameEl.textContent = s.name;
      top.appendChild(nameEl);

      const statusText = document.createElement("div");
      statusText.className = "member-status-text";
      statusText.textContent = `${s.emoji} ${s.text}`;

      body.appendChild(top);
      body.appendChild(statusText);

      item.appendChild(dot);
      item.appendChild(body);

      const timeEl = document.createElement("span");
      timeEl.className = "member-status-time";
      timeEl.textContent = formatRelativeTimeTh(s.updatedAt);
      item.appendChild(timeEl);

      if (room.isSpecial && handlers.onDeleteOfflineStatus) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "saved-lantern-del";
        delBtn.title = "ลบสถานะนี้";
        delBtn.setAttribute("aria-label", "ลบสถานะนี้");
        delBtn.textContent = "×";
        delBtn.addEventListener("click", () => handlers.onDeleteOfflineStatus?.(s.profileId));
        item.appendChild(delBtn);
      }

      el.memberList.appendChild(item);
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

export interface LocalStatusValue {
  emoji: string;
  text: string;
  updatedAt: number;
}

export function renderStatusBoard(
  el: HudElements,
  opts: {
    myName: string;
    myStatus: LocalStatusValue | null;
    room: RoomState;
    onOpenPicker: () => void;
  }
): void {
  const { myName, myStatus, room, onOpenPicker } = opts;
  el.statusBoardList.innerHTML = "";

  // Determine my displayed status: prefer room status for my profileId if present
  const myRoomStatus = room.profileId
    ? room.statuses.find((s) => s.profileId === room.profileId) ?? null
    : null;
  const activeSelfStatus = myRoomStatus
    ? { emoji: myRoomStatus.emoji, text: myRoomStatus.text, updatedAt: myRoomStatus.updatedAt }
    : myStatus;

  const selfBtn = document.createElement("button");
  selfBtn.type = "button";
  selfBtn.className = "status-row self";
  selfBtn.title = "คลิกเพื่อเปลี่ยนสถานะของคุณ (U)";
  selfBtn.addEventListener("click", onOpenPicker);

  const selfDot = document.createElement("span");
  selfDot.className = "status-presence-dot online";

  const selfEmoji = document.createElement("span");
  selfEmoji.className = "status-row-emoji";
  selfEmoji.textContent = activeSelfStatus?.text ? activeSelfStatus.emoji : "💬";

  const selfNameEl = document.createElement("span");
  selfNameEl.className = "status-row-name self";
  selfNameEl.textContent = myName || "ฉัน";

  const selfTextEl = document.createElement("span");
  selfTextEl.className = activeSelfStatus?.text ? "status-row-text" : "status-row-text empty";
  selfTextEl.textContent = activeSelfStatus?.text ? activeSelfStatus.text : "ตั้งสถานะของคุณ...";

  selfBtn.appendChild(selfDot);
  selfBtn.appendChild(selfEmoji);
  selfBtn.appendChild(selfNameEl);
  selfBtn.appendChild(selfTextEl);

  if (activeSelfStatus?.text && activeSelfStatus.updatedAt) {
    const t = document.createElement("span");
    t.className = "status-row-time";
    t.textContent = formatRelativeTimeTh(activeSelfStatus.updatedAt);
    selfBtn.appendChild(t);
  } else {
    const edit = document.createElement("span");
    edit.className = "status-row-edit";
    edit.textContent = "แก้ไข";
    selfBtn.appendChild(edit);
  }
  el.statusBoardList.appendChild(selfBtn);

  // Friends' statuses when in a room (online first, then offline saved)
  if (!room.code) return;
  const friends = room.statuses.filter((s) => s.profileId !== room.profileId && s.text);
  friends.forEach((s) => {
    const row = document.createElement("div");
    row.className = "status-row";

    const dot = document.createElement("span");
    dot.className = s.online ? "status-presence-dot online" : "status-presence-dot";

    const emojiEl = document.createElement("span");
    emojiEl.className = "status-row-emoji";
    emojiEl.textContent = s.emoji;

    const nameEl = document.createElement("span");
    nameEl.className = "status-row-name";
    nameEl.textContent = s.name;

    const textEl = document.createElement("span");
    textEl.className = "status-row-text";
    textEl.textContent = s.text;

    row.appendChild(dot);
    row.appendChild(emojiEl);
    row.appendChild(nameEl);
    row.appendChild(textEl);

    if (s.updatedAt) {
      const t = document.createElement("span");
      t.className = "status-row-time";
      t.textContent = formatRelativeTimeTh(s.updatedAt);
      row.appendChild(t);
    }

    el.statusBoardList.appendChild(row);
  });
}

export function buildStatusPopoverControls(
  el: HudElements,
  onSelectPreset: (emoji: string, text: string) => void,
  onSelectEmoji: (emoji: string) => void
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

  el.statusEmojiRow.innerHTML = "";
  STATUS_EMOJIS.forEach((emoji) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "status-emoji-btn";
    btn.dataset.emoji = emoji;
    btn.textContent = emoji;
    btn.addEventListener("click", () => onSelectEmoji(emoji));
    el.statusEmojiRow.appendChild(btn);
  });
}

export function syncStatusPopoverActive(
  el: HudElements,
  selectedEmoji: string,
  activeStatus: LocalStatusValue | null
): void {
  el.statusEmojiRow.querySelectorAll<HTMLButtonElement>(".status-emoji-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.emoji === selectedEmoji);
  });
  el.statusPresetGrid.querySelectorAll<HTMLButtonElement>(".status-preset-btn").forEach((btn) => {
    btn.classList.toggle(
      "active",
      Boolean(activeStatus?.text && btn.dataset.text === activeStatus.text)
    );
  });
}

export function syncProfilePinUI(el: HudElements, pin: string): void {
  el.profilePinDisplay.textContent = pin || "------";
  el.roomProfilePin.textContent = pin || "------";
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
