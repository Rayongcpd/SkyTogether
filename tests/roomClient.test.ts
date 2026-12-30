import { describe, expect, it } from "vitest";
import { RoomClient, type RoomClientCallbacks } from "../src/services/roomClient";
import type { RoomState } from "../src/types";

type Listener = (ev: Record<string, unknown>) => void;

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: FakeWebSocket[] = [];
  static onConstruct?: (ws: FakeWebSocket, index: number) => void;

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  sent: Record<string, unknown>[] = [];
  private listeners = new Map<string, Set<Listener>>();

  constructor(url: string) {
    this.url = url;
    const idx = FakeWebSocket.instances.length;
    FakeWebSocket.instances.push(this);
    FakeWebSocket.onConstruct?.(this, idx);
  }

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }

  private emit(type: string, ev: Record<string, unknown> = {}): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(ev);
    }
  }

  send(raw: string): void {
    this.sent.push(JSON.parse(raw));
  }

  close(code = 1000, reason = ""): void {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close", { code, reason });
  }

  serverOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open", {});
  }

  serverError(): void {
    this.emit("error", {});
  }

  serverMessage(payload: Record<string, unknown>): void {
    this.emit("message", { data: JSON.stringify(payload) });
  }
}

function makeCallbacks() {
  const states: RoomState[] = [];
  const toasts: string[] = [];
  const cb: RoomClientCallbacks = {
    onStateChange: (s) => states.push(s),
    onFirework: () => {},
    onFinale: () => {},
    onAutoShow: () => {},
    onCountdown: () => {},
    onTextFirework: () => {},
    onChoreography: () => {},
    onLantern: () => {},
    onLanternsUpdated: () => {},
    onDestination: () => {},
    onReaction: () => {},
    onWhisper: () => {},
    onToast: (m) => toasts.push(m)
  };
  return { cb, states, toasts };
}

const flush = (ms = 25) => new Promise((r) => setTimeout(r, ms));

describe("RoomClient reliability", () => {
  it("retries over https: and never falls back to local-tabs when WebSocket fails", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverError(), 5);
    };

    const { cb, states, toasts } = makeCallbacks();
    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:",
      attemptTimeoutMs: 50,
      retryDelaysMs: [10, 10]
    });

    await client.joinRoom("VIP999", "Alice", "rayong");

    expect(FakeWebSocket.instances.length).toBe(3);
    expect(states.some((s) => s.transport === "connecting")).toBe(true);
    expect(states.some((s) => s.transport === "local-tabs")).toBe(false);
    expect(client.getState().transport).toBe("none");
    expect(client.getState().code).toBeNull();
    expect(toasts.some((t) => t.includes("เซิร์ฟเวอร์กำลังตื่น"))).toBe(true);
    expect(toasts.some((t) => t.includes("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ห้องได้"))).toBe(true);

    client.dispose();
  });

  it("auto-reconnects on unexpected close and fast-reconnects on close code 1012", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverOpen(), 5);
    };

    const { cb, states, toasts } = makeCallbacks();
    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:",
      attemptTimeoutMs: 200,
      retryDelaysMs: [10],
      reconnectDelaysMs: [20, 40]
    });

    await client.joinRoom("vip999", "Alice", "rayong");
    const ws1 = FakeWebSocket.instances[0];
    expect(ws1.sent[0]).toMatchObject({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: client.getClientId()
    });

    ws1.serverMessage({
      type: "room_joined",
      code: "VIP999",
      memberId: "m1",
      destinationId: "rayong",
      members: [{ id: "m1", name: "Alice" }],
      isSpecial: true,
      hasCloudStore: true,
      lanterns: [],
      created: false
    });
    expect(client.getState().transport).toBe("online");

    // Simulate Render rolling restart (close code 1012)
    const beforeClose = Date.now();
    ws1.close(1012, "Server restarting");
    expect(client.getState().transport).toBe("reconnecting");
    expect(states.some((s) => s.transport === "reconnecting")).toBe(true);

    // Wait for fast reconnect (~400ms for 1012)
    await flush(520);
    expect(FakeWebSocket.instances.length).toBe(2);
    const ws2 = FakeWebSocket.instances[1];
    expect(Date.now() - beforeClose).toBeLessThan(1500);
    expect(ws2.sent[0]).toMatchObject({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: client.getClientId()
    });

    ws2.serverMessage({
      type: "room_joined",
      code: "VIP999",
      memberId: "m2",
      destinationId: "rayong",
      members: [{ id: "m2", name: "Alice" }],
      isSpecial: true,
      hasCloudStore: true,
      lanterns: [],
      created: false
    });
    expect(client.getState().transport).toBe("online");
    expect(toasts.some((t) => t.includes("เชื่อมต่อกลับเข้าห้อง VIP999 แล้ว"))).toBe(true);

    client.dispose();
  });

  it("stops auto-reconnect on close code 4000 (replaced by newer connection)", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverOpen(), 5);
    };

    const { cb } = makeCallbacks();
    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:",
      reconnectDelaysMs: [15]
    });

    await client.joinRoom("VIP999", "Alice", "rayong");
    const ws1 = FakeWebSocket.instances[0];
    ws1.serverMessage({
      type: "room_joined",
      code: "VIP999",
      memberId: "m1",
      destinationId: "rayong",
      members: [{ id: "m1", name: "Alice" }],
      isSpecial: true,
      lanterns: []
    });

    ws1.close(4000, "Replaced by newer connection");
    await flush(80);
    expect(FakeWebSocket.instances.length).toBe(1);

    client.dispose();
  });

  it("deduplicates concurrent joinRoom calls into a single WebSocket connection", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverOpen(), 30);
    };

    const { cb } = makeCallbacks();
    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:"
    });

    await Promise.all([
      client.joinRoom("VIP999", "Alice", "rayong"),
      client.joinRoom("VIP999", "Alice", "rayong")
    ]);

    expect(FakeWebSocket.instances.length).toBe(1);
    expect(FakeWebSocket.instances[0].sent).toHaveLength(1);
    client.dispose();
  });

  it("clears room state and cancels reconnect on leaveRoom() and ROOM_NOT_FOUND", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverOpen(), 5);
    };

    const { cb } = makeCallbacks();
    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:",
      reconnectDelaysMs: [20]
    });

    // Case 1: leaveRoom() cancels reconnect
    await client.joinRoom("VIP999", "Alice", "rayong");
    const ws1 = FakeWebSocket.instances[0];
    ws1.serverMessage({
      type: "room_joined",
      code: "VIP999",
      memberId: "m1",
      destinationId: "rayong",
      members: [{ id: "m1", name: "Alice" }],
      isSpecial: true,
      lanterns: []
    });
    client.leaveRoom();
    expect(client.getState().code).toBeNull();
    expect(client.getState().transport).toBe("none");
    ws1.close(1006, "Dropped");
    await flush(60);
    expect(FakeWebSocket.instances.length).toBe(1);

    // Case 2: ROOM_NOT_FOUND resets state and stops reconnect
    await client.joinRoom("BAD999", "Alice", "rayong");
    const ws2 = FakeWebSocket.instances[1];
    ws2.serverMessage({
      type: "error",
      code: "ROOM_NOT_FOUND",
      message: "ไม่พบห้องรหัสนี้ กรุณาตรวจสอบอีกครั้ง"
    });
    expect(client.getState().code).toBeNull();
    expect(client.getState().transport).toBe("none");
    ws2.close(1006, "Dropped");
    await flush(60);
    expect(FakeWebSocket.instances.length).toBe(2);

    client.dispose();
  });

  it("sends profileKey, updates statuses, and handles statuses_updated and profile_switched", async () => {
    FakeWebSocket.instances = [];
    FakeWebSocket.onConstruct = (ws) => {
      setTimeout(() => ws.serverOpen(), 5);
    };

    const statusEvents: unknown[] = [];
    const locationEvents: unknown[] = [];
    const profileEvents: unknown[] = [];
    const { cb } = makeCallbacks();
    cb.onStatusesUpdated = (p) => statusEvents.push(p);
    cb.onLocationsUpdated = (p) => locationEvents.push(p);
    cb.onProfileResolved = (p) => profileEvents.push(p);

    const client = new RoomClient(cb, {
      WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
      wsUrl: "wss://example.com/ws",
      protocol: "https:",
      profileKey: "min99"
    });

    expect(client.getProfileKey()).toBe("MIN99");

    await client.joinRoom("VIP999", "มิน", "rayong", false);
    const ws = FakeWebSocket.instances[0];
    expect(ws.sent[0]).toMatchObject({
      type: "join_room",
      code: "VIP999",
      profileKey: "MIN99",
      hasCustomName: false
    });

    ws.serverMessage({
      type: "room_joined",
      code: "VIP999",
      memberId: "m1",
      profileId: "pid-min",
      resolvedName: "มินเดิม",
      destinationId: "rayong",
      members: [{ id: "m1", name: "มินเดิม", profileId: "pid-min" }],
      statuses: [{ profileId: "pid-min", name: "มินเดิม", emoji: "🏠", text: "ถึงบ้านแล้ว", updatedAt: 1000, online: true }],
      presence: [
        { profileId: "pid-min", name: "มินเดิม", lastSeenAt: 1500, online: true },
        { profileId: "pid-ball", name: "บอล", lastSeenAt: 1200, online: false }
      ],
      isSpecial: true,
      lanterns: []
    });

    expect(client.getState().profileId).toBe("pid-min");
    expect(client.getState().statuses).toHaveLength(1);
    expect(client.getState().presence).toHaveLength(2);
    expect(profileEvents.at(-1)).toMatchObject({
      profileId: "pid-min",
      resolvedName: "มินเดิม",
      switched: false
    });

    ws.serverMessage({
      type: "room_state",
      code: "VIP999",
      destinationId: "rayong",
      members: [{ id: "m1", name: "มินเดิม", profileId: "pid-min" }],
      presence: [
        { profileId: "pid-min", name: "มินเดิม", lastSeenAt: 1800, online: true },
        { profileId: "pid-ball", name: "บอล", lastSeenAt: 1700, online: false }
      ]
    });
    expect(client.getState().presence[1].lastSeenAt).toBe(1700);

    client.updateStatus("🌊", "ออกไปดูทะเล");
    expect(ws.sent.at(-1)).toMatchObject({
      type: "update_status",
      emoji: "🌊",
      text: "ออกไปดูทะเล"
    });

    ws.serverMessage({
      type: "statuses_updated",
      statuses: [{ profileId: "pid-min", name: "มินเดิม", emoji: "🌊", text: "ออกไปดูทะเล", updatedAt: 2000, online: true }],
      updatedBy: { profileId: "pid-min", name: "มินเดิม", emoji: "🌊", text: "ออกไปดูทะเล" }
    });
    expect(client.getState().statuses[0].text).toBe("ออกไปดูทะเล");
    expect(statusEvents.length).toBeGreaterThanOrEqual(2);

    expect(client.switchProfile("ab")).toBe(false);
    expect(client.switchProfile("SKY77", false)).toBe(true);
    expect(client.getProfileKey()).toBe("SKY77");
    expect(ws.sent.at(-1)).toMatchObject({
      type: "switch_profile",
      profileKey: "SKY77",
      hasCustomName: false
    });

    ws.serverMessage({
      type: "profile_switched",
      profileId: "pid-sky77",
      resolvedName: "ฟ้า",
      statuses: [{ profileId: "pid-sky77", name: "ฟ้า", emoji: "🚗", text: "กำลังเดินทาง", updatedAt: 3000, online: true }],
      members: [{ id: "m1", name: "ฟ้า", profileId: "pid-sky77" }]
    });
    expect(client.getState().profileId).toBe("pid-sky77");
    expect(profileEvents.at(-1)).toMatchObject({
      profileId: "pid-sky77",
      resolvedName: "ฟ้า",
      switched: true
    });

    client.updateLocation(13.7563, 100.5018, 15);
    expect(ws.sent.at(-1)).toMatchObject({
      type: "update_location",
      lat: 13.7563,
      lng: 100.5018,
      accuracy: 15
    });

    ws.serverMessage({
      type: "locations_updated",
      locations: [
        {
          profileId: "pid-sky77",
          name: "ฟ้า",
          lat: 13.7563,
          lng: 100.5018,
          accuracy: 15,
          placeName: "พระนคร, กรุงเทพมหานคร",
          updatedAt: 3100,
          online: true
        }
      ],
      locationHistory: [
        {
          id: "hist-1",
          profileId: "pid-sky77",
          name: "ฟ้า",
          lat: 13.7563,
          lng: 100.5018,
          accuracy: 15,
          placeName: "พระนคร, กรุงเทพมหานคร",
          recordedAt: 3100
        }
      ],
      updatedBy: { profileId: "pid-sky77", name: "ฟ้า", placeName: "พระนคร, กรุงเทพมหานคร" }
    });
    expect(client.getState().locations[0].placeName).toBe("พระนคร, กรุงเทพมหานคร");
    expect(client.getState().locationHistory).toHaveLength(1);
    expect(locationEvents).toHaveLength(1);

    client.dispose();
  });

  it("blocks createRoom and joinRoom when explicitly initialized with empty profileKey until a valid PIN is set", async () => {
    const sockets: FakeWebSocket[] = [];
    const toasts: string[] = [];
    class TrackingFakeWebSocket extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    }

    const client = new RoomClient(
      {
        onStateChange: () => {},
        onFirework: () => {},
        onFinale: () => {},
        onAutoShow: () => {},
        onCountdown: () => {},
        onTextFirework: () => {},
        onChoreography: () => {},
        onLantern: () => {},
        onLanternsUpdated: () => {},
        onDestination: () => {},
        onReaction: () => {},
        onWhisper: () => {},
        onToast: (msg) => toasts.push(msg)
      },
      {
        WebSocketImpl: TrackingFakeWebSocket as unknown as typeof WebSocket,
        wsUrl: "wss://example.test/ws",
        protocol: "https:",
        profileKey: ""
      }
    );

    expect(client.getProfileKey()).toBe("");

    await client.createRoom("M.Pharan", "rayong", true);
    await client.joinRoom("PHARAN", "M.Pharan", "rayong", true);
    expect(sockets).toHaveLength(0);
    expect(toasts.filter((t) => t.includes("PIN 4"))).toHaveLength(2);

    client.setProfileKey("2526");
    expect(client.getProfileKey()).toBe("2526");

    await client.joinRoom("PHARAN", "M.Pharan", "rayong", true);
    expect(sockets).toHaveLength(1);
    expect(sockets[0].sent.at(-1)).toMatchObject({
      type: "join_room",
      code: "PHARAN",
      profileKey: "2526"
    });

    client.dispose();
  });

  it("checks special rooms via checkRoom and reports pin_error without scheduling reconnect", async () => {
    const sockets: FakeWebSocket[] = [];
    const pinErrors: Array<{ code: string; message: string }> = [];
    class TrackingFakeWebSocket extends FakeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    }

    const client = new RoomClient(
      {
        onStateChange: () => {},
        onFirework: () => {},
        onFinale: () => {},
        onAutoShow: () => {},
        onCountdown: () => {},
        onTextFirework: () => {},
        onChoreography: () => {},
        onLantern: () => {},
        onLanternsUpdated: () => {},
        onDestination: () => {},
        onReaction: () => {},
        onWhisper: () => {},
        onPinError: (err) => pinErrors.push(err),
        onToast: () => {}
      },
      {
        WebSocketImpl: TrackingFakeWebSocket as unknown as typeof WebSocket,
        wsUrl: "wss://example.test/ws",
        protocol: "https:"
      }
    );

    const checkPromise = client.checkRoom("pharan");
    await new Promise((r) => setTimeout(r, 15));
    expect(sockets).toHaveLength(1);
    expect(sockets[0].sent.at(-1)).toEqual({ type: "check_room", code: "PHARAN" });

    sockets[0].serverMessage({
      type: "room_checked",
      code: "PHARAN",
      isSpecial: true,
      exists: true,
      hasProfiles: true
    });
    expect(await checkPromise).toEqual({
      code: "PHARAN",
      isSpecial: true,
      exists: true,
      hasProfiles: true
    });

    client.setProfileKey("9999");
    await client.joinRoom("PHARAN", "เพื่อน", "rayong", false, "login");
    expect(sockets[0].sent.at(-1)).toMatchObject({
      type: "join_room",
      code: "PHARAN",
      profileKey: "9999",
      pinMode: "login"
    });

    sockets[0].serverMessage({
      type: "pin_error",
      code: "PIN_NOT_FOUND",
      message: "ไม่พบรหัส PIN นี้ในห้อง"
    });
    expect(pinErrors).toEqual([
      { code: "PIN_NOT_FOUND", message: "ไม่พบรหัส PIN นี้ในห้อง" }
    ]);
    expect(client.getState().code).toBeNull();
    expect(client.getState().transport).toBe("none");

    client.dispose();
  });
});
