import type {
  ChoreographyPreset,
  DestinationId,
  LanternTint,
  LocationHistoryEntry,
  MemberLocation,
  MemberPresence,
  MemberStatus,
  RoomMember,
  RoomState,
  SavedLantern
} from "../types";
import { generateProfileKey, sanitizeProfileKey } from "../config/statuses";

export interface RoomClientCallbacks {
  onStateChange: (state: RoomState) => void;
  onFirework: (payload: {
    xNorm: number;
    yNorm: number;
    shape: string;
    paletteId: string;
    senderName: string;
  }) => void;
  onFinale: (payload: { paletteId: string; senderName: string }) => void;
  onAutoShow: (payload: { enabled: boolean; byName: string }) => void;
  onCountdown: (payload: { seconds: number; paletteId: string; senderName: string }) => void;
  onTextFirework: (payload: {
    text: string;
    xNorm: number;
    yNorm: number;
    paletteId: string;
    senderName: string;
  }) => void;
  onChoreography: (payload: { preset: ChoreographyPreset; paletteId: string; senderName: string }) => void;
  onLantern: (payload: { id?: string; text: string; tint: LanternTint; senderName: string; createdAt?: number }) => void;
  onLanternsUpdated: (lanterns: SavedLantern[], initial: boolean, isSpecial: boolean) => void;
  onDestination: (payload: { destinationId: DestinationId; byName: string }) => void;
  onReaction: (payload: { emoji: string; senderName: string; xNorm: number }) => void;
  onWhisper: (payload: { text: string; senderName: string }) => void;
  onStatusesUpdated?: (payload: {
    statuses: MemberStatus[];
    updatedBy?: { profileId: string; name: string; emoji: string; text: string } | null;
  }) => void;
  onLocationsUpdated?: (payload: {
    locations: MemberLocation[];
    locationHistory: LocationHistoryEntry[];
    updatedBy?: { profileId: string; name: string; placeName: string } | null;
  }) => void;
  onProfileResolved?: (payload: { profileId: string; resolvedName?: string; switched: boolean }) => void;
  onPinError?: (payload: { code: string; message: string }) => void;
  onToast: (message: string) => void;
}

export interface RoomCheckResult {
  code: string;
  isSpecial: boolean;
  exists: boolean;
  hasProfiles: boolean;
}

export type PinAuthMode = "login" | "register";

export interface RoomClientOptions {
  WebSocketImpl?: typeof WebSocket;
  wsUrl?: string;
  protocol?: string;
  profileKey?: string;
  attemptTimeoutMs?: number;
  retryDelaysMs?: number[];
  reconnectDelaysMs?: number[];
  keepaliveIntervalMs?: number;
  zombieThresholdMs?: number;
  wakePingTimeoutMs?: number;
}

interface DesiredRoom {
  code: string;
  name: string;
  destinationId: DestinationId;
  pinMode?: PinAuthMode;
}

const CHANNEL_NAME = "skytogether-room-v1";
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const DEFAULT_ATTEMPT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAYS_MS = [1200, 2000, 3000];
const DEFAULT_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 6000, 8000];
const DEFAULT_KEEPALIVE_INTERVAL_MS = 25_000;
const DEFAULT_ZOMBIE_THRESHOLD_MS = 60_000;
const DEFAULT_WAKE_PING_TIMEOUT_MS = 5_000;
const SERVER_RESTART_CLOSE_CODE = 1012;
const REPLACED_CONNECTION_CLOSE_CODE = 4000;
const SERVER_RESTART_RECONNECT_MS = 400;

function makeRandomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CHARS[(Math.random() * CHARS.length) | 0];
  return out;
}

function makeClientId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
}

function getLanternCacheKey(code: string): string {
  return `skytogether-lanterns-${code.toUpperCase()}`;
}

function loadCachedLanterns(code: string): SavedLantern[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(getLanternCacheKey(code));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedLantern =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.text === "string" &&
        typeof item.senderName === "string" &&
        typeof item.createdAt === "number" &&
        ["gold", "rose", "jade", "shark"].includes(item.tint)
    );
  } catch {
    return [];
  }
}

function saveCachedLanterns(code: string, lanterns: SavedLantern[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(getLanternCacheKey(code), JSON.stringify(lanterns.slice(-30)));
  } catch {
    // Ignore storage errors
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

/**
 * Watch Together client using WebSocket `/ws` with cold-start retry,
 * automatic reconnect, zombie-socket detection, and `file://` BroadcastChannel fallback.
 * Normal visitors create/join random rooms; entering the server-configured
 * `SPECIAL_ROOM_CODE` automatically unlocks a permanent room with saved lanterns.
 */
export class RoomClient {
  private cb: RoomClientCallbacks;
  private options: RoomClientOptions;
  private readonly clientId: string;
  private profileKey: string;
  private hasCustomName = true;
  private ws: WebSocket | null = null;
  private connectPromise: Promise<boolean> | null = null;
  private connectGeneration = 0;
  private activeConnectGeneration = 0;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wakePingTimer: ReturnType<typeof setTimeout> | null = null;
  private lastServerActivityAt = 0;
  private desiredRoom: DesiredRoom | null = null;
  private pendingRoomChecks = new Map<string, Array<(result: RoomCheckResult) => void>>();
  private reconnectAttempt = 0;
  private isReconnectingJoin = false;
  private channel: BroadcastChannel | null = null;
  private state: RoomState = {
    code: null,
    memberId: null,
    profileId: null,
    members: [],
    statuses: [],
    presence: [],
    locations: [],
    locationHistory: [],
    transport: "none",
    destinationId: "rayong",
    isSpecial: false
  };
  private lanterns: SavedLantern[] = [];
  private displayName = "เพื่อน";
  private lastDest: DestinationId = "rayong";
  private readonly handleVisibilityChange: () => void;
  private readonly handleBrowserOnline: () => void;

  constructor(cb: RoomClientCallbacks, options: RoomClientOptions = {}) {
    this.cb = cb;
    this.options = options;
    this.clientId = makeClientId();
    if (options.profileKey === undefined) {
      this.profileKey = generateProfileKey();
    } else {
      const initialKey = sanitizeProfileKey(options.profileKey);
      this.profileKey = initialKey.length >= 4 ? initialKey : "";
    }

    this.handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      this.handleWakeCheck();
    };
    this.handleBrowserOnline = () => {
      this.handleWakeCheck();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleBrowserOnline);
    }
  }

  getClientId(): string {
    return this.clientId;
  }

  getProfileKey(): string {
    return this.profileKey;
  }

  setProfileKey(raw: string): string {
    const clean = sanitizeProfileKey(raw);
    if (clean.length >= 4) {
      this.profileKey = clean;
    }
    return this.profileKey;
  }

  getState(): RoomState {
    return this.state;
  }

  getLanterns(): SavedLantern[] {
    return this.lanterns;
  }

  private getWsCtor(): typeof WebSocket | undefined {
    return this.options.WebSocketImpl ?? (typeof WebSocket !== "undefined" ? WebSocket : undefined);
  }

  private getOpenState(): number {
    return this.getWsCtor()?.OPEN ?? 1;
  }

  private isWsOpen(ws: WebSocket | null): ws is WebSocket {
    return Boolean(ws && ws.readyState === this.getOpenState());
  }

  private isFileProtocol(): boolean {
    const protocol =
      this.options.protocol ?? (typeof window !== "undefined" ? window.location.protocol : "https:");
    return protocol === "file:";
  }

  private getWsUrl(): string {
    if (this.options.wsUrl) return this.options.wsUrl;
    if (typeof window === "undefined") return "ws://localhost/ws";
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}/ws`;
  }

  private emitState(): void {
    this.cb.onStateChange({
      ...this.state,
      members: [...this.state.members],
      statuses: [...this.state.statuses],
      presence: [...this.state.presence],
      locations: [...this.state.locations],
      locationHistory: [...this.state.locationHistory]
    });
  }

  private setLanterns(next: SavedLantern[], initial = false): void {
    this.lanterns = next;
    if (this.state.code && this.state.isSpecial) {
      saveCachedLanterns(this.state.code, next);
    }
    this.cb.onLanternsUpdated([...next], initial, Boolean(this.state.isSpecial));
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    const intervalMs = this.options.keepaliveIntervalMs ?? DEFAULT_KEEPALIVE_INTERVAL_MS;
    const zombieMs = this.options.zombieThresholdMs ?? DEFAULT_ZOMBIE_THRESHOLD_MS;

    this.keepaliveTimer = globalThis.setInterval(() => {
      if (!this.isWsOpen(this.ws)) return;
      if (Date.now() - this.lastServerActivityAt > zombieMs) {
        try {
          this.ws.close();
        } catch {
          // Ignore close errors
        }
        return;
      }
      try {
        this.ws.send(JSON.stringify({ type: "ping" }));
      } catch {
        // Ignore transient send error
      }
    }, intervalMs);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      globalThis.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearWakePingTimer(): void {
    if (this.wakePingTimer !== null) {
      globalThis.clearTimeout(this.wakePingTimer);
      this.wakePingTimer = null;
    }
  }

  private handleWakeCheck(): void {
    if (!this.desiredRoom) return;
    if (!this.isWsOpen(this.ws)) {
      this.clearReconnectTimer();
      void this.attemptReconnect();
      return;
    }
    try {
      this.ws.send(JSON.stringify({ type: "ping" }));
    } catch {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      return;
    }
    this.clearWakePingTimer();
    const timeoutMs = this.options.wakePingTimeoutMs ?? DEFAULT_WAKE_PING_TIMEOUT_MS;
    this.wakePingTimer = globalThis.setTimeout(() => {
      this.wakePingTimer = null;
      if (this.isWsOpen(this.ws)) {
        try {
          this.ws.close();
        } catch {
          // Ignore
        }
      }
    }, timeoutMs);
  }

  private connectWs(generation: number): Promise<boolean> {
    if (this.isWsOpen(this.ws)) {
      return Promise.resolve(true);
    }
    if (this.connectPromise) {
      this.activeConnectGeneration = generation;
      return this.connectPromise;
    }

    const WsCtor = this.getWsCtor();
    if (!WsCtor) {
      return Promise.resolve(false);
    }

    this.activeConnectGeneration = generation;
    const attemptTimeoutMs = this.options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;

    const promise = new Promise<boolean>((resolve) => {
      let settled = false;
      let opened = false;
      let ws: WebSocket;

      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (this.connectPromise === promise) {
          this.connectPromise = null;
        }
        resolve(ok);
      };

      try {
        ws = new WsCtor(this.getWsUrl());
      } catch {
        done(false);
        return;
      }

      const timeout = globalThis.setTimeout(() => {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        done(false);
      }, attemptTimeoutMs);

      ws.addEventListener("open", () => {
        globalThis.clearTimeout(timeout);
        if (this.activeConnectGeneration !== this.connectGeneration) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
          done(false);
          return;
        }
        opened = true;
        this.ws = ws;
        this.lastServerActivityAt = Date.now();
        this.startKeepalive();
        done(true);
      });

      ws.addEventListener("message", (ev) => {
        this.handleServerMessage((ev as MessageEvent).data);
      });

      ws.addEventListener("close", (ev) => {
        globalThis.clearTimeout(timeout);
        if (!opened) {
          done(false);
          return;
        }
        if (this.ws !== ws) return;

        this.ws = null;
        this.stopKeepalive();
        this.clearWakePingTimer();

        const closeCode = typeof (ev as CloseEvent)?.code === "number" ? (ev as CloseEvent).code : 1000;
        if (closeCode === REPLACED_CONNECTION_CLOSE_CODE) {
          this.desiredRoom = null;
          this.isReconnectingJoin = false;
          this.clearReconnectTimer();
          return;
        }

        if (this.desiredRoom) {
          const wasOnline = this.state.transport === "online";
          this.state.transport = "reconnecting";
          this.emitState();
          if (wasOnline) {
            this.cb.onToast("การเชื่อมต่อขาดหาย กำลังเชื่อมต่อกลับเข้าห้อง...");
          }
          this.scheduleReconnect(closeCode === SERVER_RESTART_CLOSE_CODE ? SERVER_RESTART_RECONNECT_MS : undefined);
        } else if (this.state.transport === "online" && this.state.code) {
          this.state.transport = "none";
          this.emitState();
          this.cb.onToast("การเชื่อมต่อห้องขาดหาย");
        }
      });

      ws.addEventListener("error", () => {
        globalThis.clearTimeout(timeout);
        if (!opened) {
          done(false);
        }
      });
    });

    this.connectPromise = promise;
    return promise;
  }

  private async connectWsWithRetry(generation: number): Promise<boolean> {
    const retryDelays = this.options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    const totalAttempts = 1 + retryDelays.length;

    for (let attempt = 0; attempt < totalAttempts; attempt++) {
      if (generation !== this.connectGeneration) return false;
      if (attempt === 1) {
        this.cb.onToast("เซิร์ฟเวอร์กำลังตื่น กรุณารอสักครู่...");
      }
      const ok = await this.connectWs(generation);
      if (ok) return true;
      if (generation !== this.connectGeneration) return false;
      if (attempt < retryDelays.length) {
        await sleep(retryDelays[attempt]);
      }
    }
    return false;
  }

  private scheduleReconnect(overrideDelayMs?: number): void {
    this.clearReconnectTimer();
    if (!this.desiredRoom) return;

    const delays = this.options.reconnectDelaysMs ?? DEFAULT_RECONNECT_DELAYS_MS;
    const delayMs = overrideDelayMs ?? delays[Math.min(this.reconnectAttempt, delays.length - 1)];

    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptReconnect();
    }, delayMs);
  }

  private async attemptReconnect(): Promise<void> {
    const target = this.desiredRoom;
    if (!target) return;

    const generation = this.connectGeneration;
    const ok = await this.connectWs(generation);
    if (generation !== this.connectGeneration || !this.desiredRoom) return;

    if (!ok || !this.isWsOpen(this.ws)) {
      this.reconnectAttempt++;
      this.scheduleReconnect();
      return;
    }

    this.isReconnectingJoin = true;
    try {
      this.ws.send(
        JSON.stringify({
          type: "join_room",
          code: this.desiredRoom.code,
          name: this.displayName,
          destinationId: this.lastDest,
          clientId: this.clientId,
          profileKey: this.profileKey,
          hasCustomName: this.hasCustomName,
          ...(this.desiredRoom.pinMode ? { pinMode: this.desiredRoom.pinMode } : {})
        })
      );
    } catch {
      this.isReconnectingJoin = false;
      this.reconnectAttempt++;
      this.scheduleReconnect();
    }
  }

  private resetToIdleState(): void {
    this.state = {
      code: null,
      memberId: null,
      profileId: null,
      members: [],
      statuses: [],
      presence: [],
      locations: [],
      locationHistory: [],
      transport: "none",
      destinationId: this.lastDest,
      isSpecial: false
    };
    this.setLanterns([], false);
    this.emitState();
  }

  private handleServerMessage(raw: unknown): void {
    this.lastServerActivityAt = Date.now();
    this.clearWakePingTimer();

    if (typeof raw !== "string") return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    switch (msg.type) {
      case "pong": {
        break;
      }
      case "room_checked": {
        const result: RoomCheckResult = {
          code: sanitizeCode(String(msg.code ?? "")),
          isSpecial: Boolean(msg.isSpecial),
          exists: Boolean(msg.exists),
          hasProfiles: Boolean(msg.hasProfiles)
        };
        const waiters = this.pendingRoomChecks.get(result.code);
        if (waiters) {
          this.pendingRoomChecks.delete(result.code);
          waiters.forEach((resolve) => resolve(result));
        }
        break;
      }
      case "pin_error": {
        if (!this.state.code) {
          this.desiredRoom = null;
          this.isReconnectingJoin = false;
          this.reconnectAttempt = 0;
          this.clearReconnectTimer();
          this.state.transport = "none";
          this.emitState();
        }
        this.cb.onPinError?.({
          code: String(msg.code ?? "PIN_ERROR"),
          message: String(msg.message ?? "รหัส PIN ไม่ถูกต้อง")
        });
        break;
      }
      case "room_joined": {
        const code = String(msg.code ?? "");
        const isSpecial = Boolean(msg.isSpecial);
        const wasReconnect = this.isReconnectingJoin;
        this.isReconnectingJoin = false;
        this.reconnectAttempt = 0;
        this.clearReconnectTimer();

        const profileId = typeof msg.profileId === "string" ? msg.profileId : null;
        const statuses = (Array.isArray(msg.statuses) ? msg.statuses : []) as MemberStatus[];
        const presence = (Array.isArray(msg.presence) ? msg.presence : []) as MemberPresence[];
        const locations = (Array.isArray(msg.locations) ? msg.locations : []) as MemberLocation[];
        const locationHistory = (
          Array.isArray(msg.locationHistory) ? msg.locationHistory : []
        ) as LocationHistoryEntry[];
        const resolvedName = typeof msg.resolvedName === "string" ? msg.resolvedName : undefined;
        if (resolvedName && resolvedName !== this.displayName) {
          this.displayName = resolvedName;
        }

        this.state = {
          code,
          memberId: String(msg.memberId ?? ""),
          profileId,
          members: (Array.isArray(msg.members) ? msg.members : []) as RoomMember[],
          statuses,
          presence,
          locations,
          locationHistory,
          transport: "online",
          destinationId: (msg.destinationId as DestinationId) ?? this.lastDest,
          isSpecial,
          autoShow: Boolean(msg.autoShow)
        };
        const prevPinMode = this.desiredRoom?.code === code ? this.desiredRoom.pinMode : undefined;
        this.desiredRoom = {
          code,
          name: this.displayName,
          destinationId: this.state.destinationId,
          ...(prevPinMode ? { pinMode: prevPinMode === "register" ? "login" : prevPinMode } : {})
        };
        this.emitState();

        if (profileId) {
          this.cb.onProfileResolved?.({ profileId, resolvedName, switched: false });
        }
        this.cb.onStatusesUpdated?.({ statuses: [...statuses], updatedBy: null });

        if (isSpecial) {
          const hasCloudStore = Boolean(msg.hasCloudStore);
          const serverLanterns = Array.isArray(msg.lanterns) ? (msg.lanterns as SavedLantern[]) : [];
          if (hasCloudStore) {
            // Supabase is the single source of truth: never resurrect deleted lanterns from localStorage
            this.setLanterns(serverLanterns, true);
          } else {
            const cached = loadCachedLanterns(code);
            if (serverLanterns.length === 0 && cached.length > 0) {
              this.setLanterns(cached, true);
              this.emit({ type: "sync_lanterns", lanterns: cached });
            } else {
              this.setLanterns(serverLanterns, true);
            }
          }
          this.cb.onToast(
            wasReconnect ? `เชื่อมต่อกลับเข้าห้อง ${code} แล้ว ✨` : `เข้าห้องพิเศษ ${code} เรียบร้อยแล้ว ✨`
          );
        } else {
          this.setLanterns([], false);
          this.cb.onToast(
            wasReconnect
              ? `เชื่อมต่อกลับเข้าห้อง ${code} แล้ว ✨`
              : msg.created
                ? `สร้างห้อง ${code} สำเร็จแล้ว`
                : `เข้าห้อง ${code} เรียบร้อยแล้ว`
          );
        }

        if (this.state.destinationId !== this.lastDest && !msg.created) {
          this.cb.onDestination({ destinationId: this.state.destinationId, byName: "ห้อง" });
        }
        if (this.state.autoShow && !msg.created) {
          this.cb.onAutoShow({ enabled: true, byName: "ห้อง" });
        }
        break;
      }
      case "room_state": {
        if (msg.code !== this.state.code) return;
        this.state.members = (Array.isArray(msg.members) ? msg.members : []) as RoomMember[];
        if (Array.isArray(msg.statuses)) {
          this.state.statuses = msg.statuses as MemberStatus[];
        }
        if (Array.isArray(msg.presence)) {
          this.state.presence = msg.presence as MemberPresence[];
        }
        if (Array.isArray(msg.locations)) {
          this.state.locations = msg.locations as MemberLocation[];
        }
        if (Array.isArray(msg.locationHistory)) {
          this.state.locationHistory = msg.locationHistory as LocationHistoryEntry[];
        }
        this.emitState();
        if (typeof msg.joinedName === "string") {
          this.cb.onToast(`${msg.joinedName} เข้ามาร่วมชมพลุด้วยกันแล้ว`);
        } else if (typeof msg.leftName === "string") {
          this.cb.onToast(`${msg.leftName} ออกจากห้องแล้ว`);
        }
        break;
      }
      case "statuses_updated": {
        const statuses = (Array.isArray(msg.statuses) ? msg.statuses : []) as MemberStatus[];
        this.state.statuses = statuses;
        if (Array.isArray(msg.members)) {
          this.state.members = msg.members as RoomMember[];
        }
        if (Array.isArray(msg.presence)) {
          this.state.presence = msg.presence as MemberPresence[];
        }
        this.emitState();
        const rawUpdated = msg.updatedBy;
        const updatedBy =
          rawUpdated && typeof rawUpdated === "object"
            ? (rawUpdated as { profileId: string; name: string; emoji: string; text: string })
            : null;
        this.cb.onStatusesUpdated?.({ statuses: [...statuses], updatedBy });
        break;
      }
      case "locations_updated": {
        const locations = (Array.isArray(msg.locations) ? msg.locations : []) as MemberLocation[];
        const locationHistory = (
          Array.isArray(msg.locationHistory) ? msg.locationHistory : this.state.locationHistory
        ) as LocationHistoryEntry[];
        this.state.locations = locations;
        this.state.locationHistory = locationHistory;
        this.emitState();
        const rawUpdated = msg.updatedBy;
        const updatedBy =
          rawUpdated && typeof rawUpdated === "object"
            ? (rawUpdated as { profileId: string; name: string; placeName: string })
            : null;
        this.cb.onLocationsUpdated?.({
          locations: [...locations],
          locationHistory: [...locationHistory],
          updatedBy
        });
        break;
      }
      case "profile_switched": {
        const profileId = typeof msg.profileId === "string" ? msg.profileId : null;
        const resolvedName = typeof msg.resolvedName === "string" ? msg.resolvedName : undefined;
        const statuses = (Array.isArray(msg.statuses) ? msg.statuses : []) as MemberStatus[];
        if (resolvedName) {
          this.displayName = resolvedName;
          if (this.desiredRoom) this.desiredRoom.name = resolvedName;
        }
        this.state.profileId = profileId;
        this.state.statuses = statuses;
        if (Array.isArray(msg.members)) {
          this.state.members = msg.members as RoomMember[];
        }
        if (Array.isArray(msg.presence)) {
          this.state.presence = msg.presence as MemberPresence[];
        }
        if (Array.isArray(msg.locations)) {
          this.state.locations = msg.locations as MemberLocation[];
        }
        if (Array.isArray(msg.locationHistory)) {
          this.state.locationHistory = msg.locationHistory as LocationHistoryEntry[];
        }
        this.emitState();
        if (profileId) {
          this.cb.onProfileResolved?.({ profileId, resolvedName, switched: true });
        }
        this.cb.onStatusesUpdated?.({ statuses: [...statuses], updatedBy: null });
        break;
      }
      case "room_left": {
        this.desiredRoom = null;
        this.isReconnectingJoin = false;
        this.reconnectAttempt = 0;
        this.clearReconnectTimer();
        this.resetToIdleState();
        break;
      }
      case "destination_changed": {
        const destId = msg.destinationId as DestinationId;
        this.state.destinationId = destId;
        this.lastDest = destId;
        if (this.desiredRoom) this.desiredRoom.destinationId = destId;
        this.cb.onDestination({
          destinationId: destId,
          byName: String(msg.byName ?? "เพื่อน")
        });
        break;
      }
      case "firework": {
        this.cb.onFirework({
          xNorm: Number(msg.xNorm ?? 0.5),
          yNorm: Number(msg.yNorm ?? 0.35),
          shape: String(msg.shape ?? "chrysanthemum"),
          paletteId: String(msg.paletteId ?? "gold"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "finale": {
        this.cb.onFinale({
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "auto_show_changed": {
        const enabled = Boolean(msg.enabled);
        this.state.autoShow = enabled;
        this.cb.onAutoShow({
          enabled,
          byName: String(msg.byName ?? "เพื่อน")
        });
        break;
      }
      case "countdown": {
        this.cb.onCountdown({
          seconds: Number(msg.seconds ?? 5),
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "text_firework": {
        this.cb.onTextFirework({
          text: String(msg.text ?? ""),
          xNorm: Number(msg.xNorm ?? 0.5),
          yNorm: Number(msg.yNorm ?? 0.34),
          paletteId: String(msg.paletteId ?? "gold"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "choreography": {
        const rawPreset = String(msg.preset ?? "romantic");
        const preset: ChoreographyPreset =
          rawPreset === "hanabi" || rawPreset === "festival" || rawPreset === "shark" ? rawPreset : "romantic";
        this.cb.onChoreography({
          preset,
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "lantern_saved": {
        if (this.state.isSpecial && Array.isArray(msg.lanterns)) {
          this.setLanterns(msg.lanterns as SavedLantern[], false);
        }
        break;
      }
      case "lantern": {
        if (this.state.isSpecial && Array.isArray(msg.lanterns)) {
          this.setLanterns(msg.lanterns as SavedLantern[], false);
        }
        this.cb.onLantern({
          id: typeof msg.id === "string" ? msg.id : undefined,
          text: String(msg.text ?? ""),
          tint: (["gold", "rose", "jade", "shark"].includes(String(msg.tint)) ? msg.tint : "gold") as LanternTint,
          senderName: String(msg.senderName ?? "เพื่อน"),
          createdAt: Number(msg.createdAt ?? Date.now())
        });
        break;
      }
      case "lanterns_updated": {
        if (this.state.isSpecial && Array.isArray(msg.lanterns)) {
          this.setLanterns(msg.lanterns as SavedLantern[], false);
        }
        break;
      }
      case "reaction": {
        this.cb.onReaction({
          emoji: String(msg.emoji ?? "✨"),
          senderName: String(msg.senderName ?? "เพื่อน"),
          xNorm: Number(msg.xNorm ?? 0.5)
        });
        break;
      }
      case "whisper": {
        const text = String(msg.text ?? "").trim().slice(0, 60);
        if (!text) return;
        this.cb.onWhisper({
          text,
          senderName: String(msg.senderName ?? "เพื่อน")
        });
        break;
      }
      case "error": {
        if (
          msg.code === "ROOM_NOT_FOUND" ||
          msg.code === "INVALID_CODE" ||
          msg.code === "PIN_REQUIRED"
        ) {
          this.desiredRoom = null;
          this.isReconnectingJoin = false;
          this.reconnectAttempt = 0;
          this.clearReconnectTimer();
          this.resetToIdleState();
        }
        this.cb.onToast(String(msg.message ?? "เกิดข้อผิดพลาด"));
        break;
      }
      default:
        break;
    }
  }

  private enableLocalChannel(code: string, name: string, destinationId: DestinationId): void {
    this.closeLocalChannel();
    if (typeof BroadcastChannel === "undefined") {
      this.cb.onToast("เบราว์เซอร์ไม่รองรับการเชื่อมห้อง");
      return;
    }

    const memberId = `tab-${Math.random().toString(36).slice(2, 9)}`;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    this.channel = ch;

    this.state = {
      code,
      memberId,
      profileId: memberId,
      members: [{ id: memberId, name, profileId: memberId }],
      statuses: [],
      presence: [],
      locations: [],
      locationHistory: [],
      transport: "local-tabs",
      destinationId,
      isSpecial: false
    };
    this.emitState();

    ch.onmessage = (ev) => {
      const msg = ev.data as Record<string, unknown>;
      if (!msg || msg.roomCode !== this.state.code || msg.senderId === this.state.memberId) return;

      if (msg.type === "hello") {
        const other = { id: String(msg.senderId), name: String(msg.senderName ?? "เพื่อน") };
        if (!this.state.members.some((m) => m.id === other.id)) {
          this.state.members.push(other);
          this.emitState();
          ch.postMessage({
            type: "hello_ack",
            roomCode: this.state.code,
            senderId: this.state.memberId,
            senderName: this.displayName
          });
        }
      } else if (msg.type === "hello_ack") {
        const other = { id: String(msg.senderId), name: String(msg.senderName ?? "เพื่อน") };
        if (!this.state.members.some((m) => m.id === other.id)) {
          this.state.members.push(other);
          this.emitState();
        }
      } else if (msg.type === "bye") {
        this.state.members = this.state.members.filter((m) => m.id !== msg.senderId);
        this.emitState();
      } else if (msg.type === "destination_changed") {
        this.cb.onDestination({
          destinationId: msg.destinationId as DestinationId,
          byName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "firework") {
        this.cb.onFirework({
          xNorm: Number(msg.xNorm ?? 0.5),
          yNorm: Number(msg.yNorm ?? 0.35),
          shape: String(msg.shape ?? "chrysanthemum"),
          paletteId: String(msg.paletteId ?? "gold"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "finale") {
        this.cb.onFinale({
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "toggle_auto_show") {
        const enabled = Boolean(msg.enabled);
        this.state.autoShow = enabled;
        this.cb.onAutoShow({
          enabled,
          byName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "start_countdown") {
        this.cb.onCountdown({
          seconds: Number(msg.seconds ?? 5),
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "launch_text_firework") {
        this.cb.onTextFirework({
          text: String(msg.text ?? ""),
          xNorm: Number(msg.xNorm ?? 0.5),
          yNorm: Number(msg.yNorm ?? 0.34),
          paletteId: String(msg.paletteId ?? "gold"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "launch_choreography") {
        const rawPreset = String(msg.preset ?? "romantic");
        const preset: ChoreographyPreset =
          rawPreset === "hanabi" || rawPreset === "festival" || rawPreset === "shark" ? rawPreset : "romantic";
        this.cb.onChoreography({
          preset,
          paletteId: String(msg.paletteId ?? "mix"),
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "lantern") {
        this.cb.onLantern({
          text: String(msg.text ?? ""),
          tint: (["gold", "rose", "jade", "shark"].includes(String(msg.tint)) ? msg.tint : "gold") as LanternTint,
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "reaction") {
        this.cb.onReaction({
          emoji: String(msg.emoji ?? "✨"),
          senderName: String(msg.senderName ?? "เพื่อน"),
          xNorm: Number(msg.xNorm ?? 0.5)
        });
      } else if (msg.type === "send_whisper") {
        const text = String(msg.text ?? "").trim().slice(0, 60);
        if (!text) return;
        this.cb.onWhisper({
          text,
          senderName: String(msg.senderName ?? "เพื่อน")
        });
      } else if (msg.type === "update_status") {
        const senderId = String(msg.senderId ?? "");
        if (!senderId) return;
        const text = String(msg.text ?? "").trim().slice(0, 40);
        const emoji = String(msg.emoji ?? "✨").trim().slice(0, 8) || "✨";
        const senderName = String(msg.senderName ?? "เพื่อน");
        if (!text) {
          this.state.statuses = this.state.statuses.filter((s) => s.profileId !== senderId);
          this.emitState();
          this.cb.onStatusesUpdated?.({ statuses: [...this.state.statuses], updatedBy: null });
        } else {
          const next = this.state.statuses.filter((s) => s.profileId !== senderId);
          next.unshift({ profileId: senderId, name: senderName, emoji, text, updatedAt: Date.now(), online: true });
          this.state.statuses = next;
          this.emitState();
          this.cb.onStatusesUpdated?.({
            statuses: [...this.state.statuses],
            updatedBy: { profileId: senderId, name: senderName, emoji, text }
          });
        }
      } else if (msg.type === "update_location") {
        const senderId = String(msg.senderId ?? "");
        const lat = Number(msg.lat);
        const lng = Number(msg.lng);
        if (!senderId || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const senderName = String(msg.senderName ?? "เพื่อน");
        const accuracy =
          typeof msg.accuracy === "number" && Number.isFinite(msg.accuracy) ? msg.accuracy : null;
        const now = Date.now();
        const nextLocations = this.state.locations.filter((l) => l.profileId !== senderId);
        nextLocations.unshift({
          profileId: senderId,
          name: senderName,
          lat,
          lng,
          accuracy,
          placeName: "",
          updatedAt: now,
          online: true
        });
        this.state.locations = nextLocations;
        this.state.locationHistory = [
          {
            id: makeClientId(),
            profileId: senderId,
            name: senderName,
            lat,
            lng,
            accuracy,
            placeName: "",
            recordedAt: now
          },
          ...this.state.locationHistory
        ].slice(0, 100);
        this.emitState();
        this.cb.onLocationsUpdated?.({
          locations: [...this.state.locations],
          locationHistory: [...this.state.locationHistory],
          updatedBy: { profileId: senderId, name: senderName, placeName: "" }
        });
      }
    };

    ch.postMessage({
      type: "hello",
      roomCode: code,
      senderId: memberId,
      senderName: name
    });
    this.cb.onToast(`โหมดแท็บในเครื่อง: ห้อง ${code}`);
  }

  private closeLocalChannel(): void {
    if (this.channel) {
      if (this.state.code && this.state.memberId) {
        this.channel.postMessage({
          type: "bye",
          roomCode: this.state.code,
          senderId: this.state.memberId
        });
      }
      this.channel.close();
      this.channel = null;
    }
  }

  async createRoom(name: string, destinationId: DestinationId, hasCustomName = true): Promise<void> {
    if (this.profileKey.length < 4) {
      this.cb.onToast("กรุณากำหนด PIN 4 ตัวก่อนเข้าห้อง");
      return;
    }
    this.displayName = name.trim() || "เพื่อน";
    this.hasCustomName = hasCustomName;
    this.lastDest = destinationId;

    if (this.isFileProtocol()) {
      this.enableLocalChannel(makeRandomCode(), this.displayName, destinationId);
      return;
    }

    this.clearReconnectTimer();
    this.isReconnectingJoin = false;
    this.reconnectAttempt = 0;
    const generation = ++this.connectGeneration;

    if (!this.state.code) {
      this.state.transport = "connecting";
      this.emitState();
    }

    const ok = await this.connectWsWithRetry(generation);
    if (generation !== this.connectGeneration) return;

    if (ok && this.isWsOpen(this.ws)) {
      this.closeLocalChannel();
      this.ws.send(
        JSON.stringify({
          type: "create_room",
          name: this.displayName,
          destinationId,
          clientId: this.clientId,
          profileKey: this.profileKey,
          hasCustomName: this.hasCustomName
        })
      );
      return;
    }

    this.desiredRoom = null;
    this.state.transport = "none";
    if (!this.state.code) {
      this.state.code = null;
    }
    this.emitState();
    this.cb.onToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ห้องได้ กรุณาลองใหม่อีกครั้ง");
  }

  async checkRoom(code: string): Promise<RoomCheckResult | null> {
    const cleanCode = sanitizeCode(code);
    if (cleanCode.length < 4) return null;
    if (this.isFileProtocol()) {
      return { code: cleanCode, isSpecial: false, exists: true, hasProfiles: false };
    }

    const generation = this.connectGeneration;
    const ok = await this.connectWsWithRetry(generation);
    if (generation !== this.connectGeneration || !ok || !this.isWsOpen(this.ws)) {
      return null;
    }

    return new Promise<RoomCheckResult | null>((resolve) => {
      let settled = false;
      const done = (result: RoomCheckResult | null) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve(result);
      };
      const timer = globalThis.setTimeout(() => {
        const list = this.pendingRoomChecks.get(cleanCode);
        if (list) {
          const next = list.filter((fn) => fn !== onResult);
          if (next.length > 0) this.pendingRoomChecks.set(cleanCode, next);
          else this.pendingRoomChecks.delete(cleanCode);
        }
        done(null);
      }, 6_000);
      const onResult = (result: RoomCheckResult) => done(result);
      const existing = this.pendingRoomChecks.get(cleanCode) ?? [];
      existing.push(onResult);
      this.pendingRoomChecks.set(cleanCode, existing);
      try {
        this.ws?.send(JSON.stringify({ type: "check_room", code: cleanCode }));
      } catch {
        const list = this.pendingRoomChecks.get(cleanCode);
        if (list) {
          const next = list.filter((fn) => fn !== onResult);
          if (next.length > 0) this.pendingRoomChecks.set(cleanCode, next);
          else this.pendingRoomChecks.delete(cleanCode);
        }
        done(null);
      }
    });
  }

  async joinRoom(
    code: string,
    name: string,
    destinationId: DestinationId,
    hasCustomName = true,
    pinMode?: PinAuthMode
  ): Promise<void> {
    if (this.profileKey.length < 4) {
      this.cb.onToast("กรุณากำหนด PIN 4 ตัวก่อนเข้าห้อง");
      return;
    }
    const cleanCode = sanitizeCode(code);
    if (cleanCode.length < 4) {
      this.cb.onToast("กรุณากรอกรหัสห้องให้ถูกต้อง");
      return;
    }
    this.displayName = name.trim() || "เพื่อน";
    this.hasCustomName = hasCustomName;
    this.lastDest = destinationId;

    if (this.isFileProtocol()) {
      this.enableLocalChannel(cleanCode, this.displayName, destinationId);
      return;
    }

    this.clearReconnectTimer();
    this.isReconnectingJoin = false;
    this.reconnectAttempt = 0;
    this.desiredRoom = {
      code: cleanCode,
      name: this.displayName,
      destinationId,
      ...(pinMode ? { pinMode } : {})
    };
    const generation = ++this.connectGeneration;

    if (!this.state.code) {
      this.state.transport = "connecting";
      this.emitState();
    }

    const ok = await this.connectWsWithRetry(generation);
    if (generation !== this.connectGeneration) return;

    if (ok && this.isWsOpen(this.ws)) {
      this.closeLocalChannel();
      this.ws.send(
        JSON.stringify({
          type: "join_room",
          code: cleanCode,
          name: this.displayName,
          destinationId,
          clientId: this.clientId,
          profileKey: this.profileKey,
          hasCustomName: this.hasCustomName,
          ...(pinMode ? { pinMode } : {})
        })
      );
      return;
    }

    this.desiredRoom = null;
    this.state.transport = "none";
    if (!this.state.code) {
      this.state.code = null;
    }
    this.emitState();
    this.cb.onToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ห้องได้ กรุณาลองใหม่อีกครั้ง");
  }

  leaveRoom(): void {
    this.connectGeneration++;
    this.desiredRoom = null;
    this.isReconnectingJoin = false;
    this.reconnectAttempt = 0;
    this.clearReconnectTimer();
    this.clearWakePingTimer();
    if (this.isWsOpen(this.ws)) {
      this.ws.send(JSON.stringify({ type: "leave_room" }));
    }
    this.stopKeepalive();
    this.closeLocalChannel();
    this.resetToIdleState();
    this.cb.onToast("ออกจากห้องแล้ว");
  }

  updateName(name: string): void {
    const clean = name.trim() || "เพื่อน";
    this.displayName = clean;
    this.hasCustomName = true;
    if (this.desiredRoom) this.desiredRoom.name = clean;
    if (this.state.transport === "online" && this.isWsOpen(this.ws)) {
      this.ws.send(JSON.stringify({ type: "update_name", name: clean }));
    } else if (this.state.memberId) {
      this.state.members = this.state.members.map((m) =>
        m.id === this.state.memberId ? { ...m, name: clean } : m
      );
      this.emitState();
    }
  }

  switchProfile(rawKey: string, hasCustomName = true): boolean {
    const cleanKey = sanitizeProfileKey(rawKey);
    if (cleanKey.length < 4) return false;
    this.profileKey = cleanKey;
    this.hasCustomName = hasCustomName;
    if (this.state.code && this.state.transport === "online" && this.isWsOpen(this.ws)) {
      this.ws.send(
        JSON.stringify({
          type: "switch_profile",
          profileKey: cleanKey,
          hasCustomName
        })
      );
    }
    return true;
  }

  updateStatus(emoji: string, text: string): void {
    const cleanEmoji = emoji.trim().slice(0, 8) || "✨";
    const cleanText = text.trim().slice(0, 40);
    if (!this.state.code) return;
    if (this.state.transport === "local-tabs" && this.state.profileId) {
      if (!cleanText) {
        this.state.statuses = this.state.statuses.filter((s) => s.profileId !== this.state.profileId);
      } else {
        const next = this.state.statuses.filter((s) => s.profileId !== this.state.profileId);
        next.unshift({
          profileId: this.state.profileId,
          name: this.displayName,
          emoji: cleanEmoji,
          text: cleanText,
          updatedAt: Date.now(),
          online: true
        });
        this.state.statuses = next;
      }
      this.emitState();
      this.cb.onStatusesUpdated?.({ statuses: [...this.state.statuses], updatedBy: null });
    }
    this.emit({ type: "update_status", emoji: cleanEmoji, text: cleanText });
  }

  deleteStatus(profileId: string): void {
    if (!this.state.code || !profileId) return;
    this.state.statuses = this.state.statuses.filter((s) => s.profileId !== profileId);
    this.emitState();
    this.emit({ type: "delete_status", profileId });
  }

  updateLocation(lat: number, lng: number, accuracy?: number | null): void {
    if (!this.state.code) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    const cleanAccuracy =
      typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0
        ? Math.min(100_000, accuracy)
        : null;
    if (this.state.transport === "local-tabs" && this.state.profileId) {
      const now = Date.now();
      const nextLocations = this.state.locations.filter((l) => l.profileId !== this.state.profileId);
      nextLocations.unshift({
        profileId: this.state.profileId,
        name: this.displayName,
        lat,
        lng,
        accuracy: cleanAccuracy,
        placeName: "",
        updatedAt: now,
        online: true
      });
      this.state.locations = nextLocations;
      this.state.locationHistory = [
        {
          id: makeClientId(),
          profileId: this.state.profileId,
          name: this.displayName,
          lat,
          lng,
          accuracy: cleanAccuracy,
          placeName: "",
          recordedAt: now
        },
        ...this.state.locationHistory
      ].slice(0, 100);
      this.emitState();
      this.cb.onLocationsUpdated?.({
        locations: [...this.state.locations],
        locationHistory: [...this.state.locationHistory],
        updatedBy: null
      });
    }
    this.emit({ type: "update_location", lat, lng, accuracy: cleanAccuracy });
  }

  private emit(payload: Record<string, unknown>): void {
    if (!this.state.code) return;
    if (this.state.transport === "online" && this.isWsOpen(this.ws)) {
      this.ws.send(JSON.stringify(payload));
    } else if (this.state.transport === "local-tabs" && this.channel) {
      this.channel.postMessage({
        ...payload,
        roomCode: this.state.code,
        senderId: this.state.memberId,
        senderName: this.displayName
      });
    }
  }

  sendDestination(destinationId: DestinationId): void {
    this.lastDest = destinationId;
    this.state.destinationId = destinationId;
    if (this.desiredRoom) this.desiredRoom.destinationId = destinationId;
    this.emit({ type: "switch_destination", destinationId });
  }

  sendFirework(xNorm: number, yNorm: number, shape: string, paletteId: string): void {
    this.emit({ type: "launch_firework", xNorm, yNorm, shape, paletteId });
  }

  sendFinale(paletteId: string): void {
    this.emit({ type: "launch_finale", paletteId });
  }

  sendAutoShow(enabled: boolean): void {
    this.state.autoShow = enabled;
    this.emit({ type: "toggle_auto_show", enabled });
  }

  sendCountdown(seconds: number, paletteId: string): void {
    this.emit({ type: "start_countdown", seconds, paletteId });
  }

  sendTextFirework(text: string, xNorm: number, yNorm: number, paletteId: string): void {
    this.emit({ type: "launch_text_firework", text, xNorm, yNorm, paletteId });
  }

  sendChoreography(preset: ChoreographyPreset, paletteId: string): void {
    this.emit({ type: "launch_choreography", preset, paletteId });
  }

  isAutoShowDriver(): boolean {
    if (!this.state.code || this.state.members.length === 0) return true;
    if (this.state.transport === "online") {
      return this.state.members[0]?.id === this.state.memberId;
    }
    const ids = this.state.members.map((m) => m.id).sort();
    return ids[0] === this.state.memberId;
  }

  sendLantern(text: string, tint: LanternTint): void {
    const cleanText = text.trim().slice(0, 48);
    if (!cleanText) return;
    this.emit({ type: "send_lantern", text: cleanText, tint });
  }

  deleteLantern(id: string): void {
    if (!this.state.isSpecial) return;
    const next = this.lanterns.filter((l) => l.id !== id);
    this.setLanterns(next, false);
    this.emit({ type: "delete_lantern", id });
  }

  clearLanterns(): void {
    if (!this.state.isSpecial) return;
    this.setLanterns([], false);
    this.emit({ type: "clear_lanterns" });
  }

  sendReaction(emoji: string, xNorm?: number): void {
    this.emit({ type: "send_reaction", emoji, xNorm: xNorm ?? Math.random() * 0.7 + 0.15 });
  }

  sendWhisper(text: string): void {
    const clean = text.trim().slice(0, 60);
    if (!clean) return;
    this.emit({ type: "send_whisper", text: clean });
  }

  dispose(): void {
    this.connectGeneration++;
    this.desiredRoom = null;
    this.isReconnectingJoin = false;
    this.stopKeepalive();
    this.clearReconnectTimer();
    this.clearWakePingTimer();
    this.closeLocalChannel();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleBrowserOnline);
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        ws.close();
      } catch {
        // Ignore
      }
    }
  }
}
