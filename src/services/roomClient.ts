import type {
  ChoreographyPreset,
  DestinationId,
  LanternTint,
  RoomMember,
  RoomState,
  SavedLantern
} from "../types";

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
  onToast: (message: string) => void;
}

const CHANNEL_NAME = "skytogether-room-v1";
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeRandomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CHARS[(Math.random() * CHARS.length) | 0];
  return out;
}

function getLanternCacheKey(code: string): string {
  return `skytogether-lanterns-${code.toUpperCase()}`;
}

function loadCachedLanterns(code: string): SavedLantern[] {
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
  try {
    localStorage.setItem(getLanternCacheKey(code), JSON.stringify(lanterns.slice(-30)));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Watch Together client using WebSocket `/ws` with BroadcastChannel fallback.
 * Normal visitors create/join random rooms; entering the server-configured
 * `SPECIAL_ROOM_CODE` automatically unlocks a permanent room with saved lanterns.
 */
export class RoomClient {
  private cb: RoomClientCallbacks;
  private ws: WebSocket | null = null;
  private keepaliveTimer: number | null = null;
  private channel: BroadcastChannel | null = null;
  private state: RoomState = {
    code: null,
    memberId: null,
    members: [],
    transport: "none",
    destinationId: "rayong",
    isSpecial: false
  };
  private lanterns: SavedLantern[] = [];
  private displayName = "เพื่อน";
  private lastDest: DestinationId = "rayong";

  constructor(cb: RoomClientCallbacks) {
    this.cb = cb;
  }

  getState(): RoomState {
    return this.state;
  }

  getLanterns(): SavedLantern[] {
    return this.lanterns;
  }

  private emitState(): void {
    this.cb.onStateChange({ ...this.state, members: [...this.state.members] });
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
    this.keepaliveTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ type: "ping" }));
        } catch {
          // Ignore transient send error
        }
      }
    }, 25_000);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}/ws`;
  }

  private connectWs(): Promise<boolean> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      try {
        const ws = new WebSocket(this.getWsUrl());
        const timeout = window.setTimeout(() => {
          ws.close();
          done(false);
        }, 4000);

        ws.addEventListener("open", () => {
          window.clearTimeout(timeout);
          this.ws = ws;
          this.startKeepalive();
          done(true);
        });

        ws.addEventListener("message", (ev) => {
          this.handleServerMessage(ev.data);
        });

        ws.addEventListener("close", () => {
          if (this.ws === ws) {
            this.ws = null;
            this.stopKeepalive();
          }
          if (this.state.transport === "online" && this.state.code) {
            this.state.transport = "none";
            this.emitState();
            this.cb.onToast("การเชื่อมต่อห้องขาดหาย");
          }
        });

        ws.addEventListener("error", () => {
          window.clearTimeout(timeout);
          done(false);
        });
      } catch {
        done(false);
      }
    });
  }

  private handleServerMessage(raw: unknown): void {
    if (typeof raw !== "string") return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    switch (msg.type) {
      case "room_joined": {
        const code = String(msg.code ?? "");
        const isSpecial = Boolean(msg.isSpecial);
        this.state = {
          code,
          memberId: String(msg.memberId ?? ""),
          members: (Array.isArray(msg.members) ? msg.members : []) as RoomMember[],
          transport: "online",
          destinationId: (msg.destinationId as DestinationId) ?? this.lastDest,
          isSpecial,
          autoShow: Boolean(msg.autoShow)
        };
        this.emitState();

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
          this.cb.onToast(`เข้าห้องพิเศษ ${code} เรียบร้อยแล้ว ✨`);
        } else {
          this.setLanterns([], false);
          this.cb.onToast(msg.created ? `สร้างห้อง ${code} สำเร็จแล้ว` : `เข้าห้อง ${code} เรียบร้อยแล้ว`);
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
        this.emitState();
        if (typeof msg.joinedName === "string") {
          this.cb.onToast(`${msg.joinedName} เข้ามาร่วมชมพลุด้วยกันแล้ว`);
        } else if (typeof msg.leftName === "string") {
          this.cb.onToast(`${msg.leftName} ออกจากห้องแล้ว`);
        }
        break;
      }
      case "room_left": {
        this.state = {
          code: null,
          memberId: null,
          members: [],
          transport: "none",
          destinationId: this.lastDest,
          isSpecial: false
        };
        this.setLanterns([], false);
        this.emitState();
        break;
      }
      case "destination_changed": {
        const destId = msg.destinationId as DestinationId;
        this.state.destinationId = destId;
        this.lastDest = destId;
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
      members: [{ id: memberId, name }],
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

  async createRoom(name: string, destinationId: DestinationId): Promise<void> {
    this.displayName = name.trim() || "เพื่อน";
    this.lastDest = destinationId;

    const ok = await this.connectWs();
    if (ok && this.ws) {
      this.closeLocalChannel();
      this.ws.send(
        JSON.stringify({
          type: "create_room",
          name: this.displayName,
          destinationId
        })
      );
      return;
    }

    this.enableLocalChannel(makeRandomCode(), this.displayName, destinationId);
  }

  async joinRoom(code: string, name: string, destinationId: DestinationId): Promise<void> {
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 4) {
      this.cb.onToast("กรุณากรอกรหัสห้องให้ถูกต้อง");
      return;
    }
    this.displayName = name.trim() || "เพื่อน";
    this.lastDest = destinationId;

    const ok = await this.connectWs();
    if (ok && this.ws) {
      this.closeLocalChannel();
      this.ws.send(
        JSON.stringify({
          type: "join_room",
          code: cleanCode,
          name: this.displayName,
          destinationId
        })
      );
      return;
    }

    this.enableLocalChannel(cleanCode, this.displayName, destinationId);
  }

  leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "leave_room" }));
    }
    this.stopKeepalive();
    this.closeLocalChannel();
    this.state = {
      code: null,
      memberId: null,
      members: [],
      transport: "none",
      destinationId: this.lastDest,
      isSpecial: false
    };
    this.setLanterns([], false);
    this.emitState();
    this.cb.onToast("ออกจากห้องแล้ว");
  }

  updateName(name: string): void {
    const clean = name.trim() || "เพื่อน";
    this.displayName = clean;
    if (this.state.transport === "online" && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "update_name", name: clean }));
    } else if (this.state.memberId) {
      this.state.members = this.state.members.map((m) =>
        m.id === this.state.memberId ? { ...m, name: clean } : m
      );
      this.emitState();
    }
  }

  private emit(payload: Record<string, unknown>): void {
    if (!this.state.code) return;
    if (this.state.transport === "online" && this.ws && this.ws.readyState === WebSocket.OPEN) {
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
    this.stopKeepalive();
    this.closeLocalChannel();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
