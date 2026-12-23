import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WebSocketServer } from "ws";
import { createSupabaseStore } from "./supabaseStore.mjs";

const MAX_SAVED_LANTERNS = 30;
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const VALID_TINTS = new Set(["gold", "rose", "jade", "shark"]);
const VALID_DESTINATIONS = new Set([
  "rayong",
  "bangkok",
  "chiangmai",
  "fuji",
  "paris",
  "sydney",
  "newyork",
  "london",
  "dubai",
  "taipei",
  "singapore",
  "hongkong",
  "iceland"
]);
const VALID_CHOREOGRAPHIES = new Set(["romantic", "hanabi", "festival", "shark"]);

function sanitizeName(raw) {
  const cleaned = String(raw ?? "").trim().slice(0, 18);
  return cleaned || "เพื่อน";
}

function sanitizeText(raw) {
  return String(raw ?? "").trim().slice(0, 48);
}

function sanitizeTint(raw) {
  return VALID_TINTS.has(raw) ? raw : "gold";
}

function sanitizeDestination(raw) {
  return VALID_DESTINATIONS.has(raw) ? raw : "rayong";
}

function sanitizeCode(raw) {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
}

function sanitizeClientId(raw) {
  return String(raw ?? "").trim().slice(0, 64);
}

function generateCode(existingRooms, forbiddenCode = "") {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[crypto.randomInt(ROOM_CHARS.length)];
    }
    if (!existingRooms.has(code) && code !== forbiddenCode) return code;
  }
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function sanitizeLanternRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const text = sanitizeText(raw.text);
  if (!text) return null;
  const id = String(raw.id ?? "").trim().slice(0, 64) || crypto.randomUUID();
  const senderName = sanitizeName(raw.senderName);
  const tint = sanitizeTint(raw.tint);
  const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();
  return { id, text, tint, senderName, createdAt };
}

function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return (min + max) * 0.5;
  return n < min ? min : n > max ? max : n;
}

/**
 * Pure, testable Watch Together room manager.
 * Normal rooms use randomly generated 6-char codes and clean up when empty.
 * Entering `SPECIAL_ROOM_CODE` (from env var, never hardcoded) automatically opens
 * a permanent private room with persistent saved wish lanterns.
 */
export function createRoomManager(options = {}) {
  const cleanupGraceMs = options.cleanupGraceMs ?? 30_000;
  const specialCode = sanitizeCode(options.specialRoomCode ?? process.env.SPECIAL_ROOM_CODE ?? "");
  const storagePath = options.storagePath ?? null;
  const store = options.store ?? null;
  let hydrated = false;
  let hydratePromise = null;

  /** @type {Map<string, { code: string, destinationId: string, updatedAt: number, members: Map<string, { id: string, name: string, ws: any, clientId: string }>, lanterns: Array<{ id: string, text: string, tint: string, senderName: string, createdAt: number }>, cleanupTimer: any }>} */
  const rooms = new Map();
  /** @type {WeakMap<any, { code: string, memberId: string }>} */
  const socketMeta = new WeakMap();

  function isSpecialCode(code) {
    return Boolean(specialCode && code === specialCode);
  }

  function loadPersistedState() {
    if (!storagePath || !specialCode) return;
    try {
      if (!fs.existsSync(storagePath)) return;
      const raw = JSON.parse(fs.readFileSync(storagePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      const savedRoom = raw[specialCode];
      if (!savedRoom || typeof savedRoom !== "object") return;

      const lanterns = Array.isArray(savedRoom.lanterns)
        ? savedRoom.lanterns.map(sanitizeLanternRecord).filter(Boolean).slice(-MAX_SAVED_LANTERNS)
        : [];
      rooms.set(specialCode, {
        code: specialCode,
        destinationId: sanitizeDestination(savedRoom.destinationId),
        autoShow: false,
        updatedAt: Date.now(),
        members: new Map(),
        lanterns,
        cleanupTimer: null
      });
    } catch {
      // Ignore unreadable persistence file on ephemeral environments
    }
  }

  function persistState() {
    if (!storagePath || !specialCode) return;
    try {
      const room = rooms.get(specialCode);
      if (!room) return;
      fs.mkdirSync(path.dirname(storagePath), { recursive: true });
      const payload = {
        [specialCode]: {
          destinationId: room.destinationId,
          lanterns: room.lanterns.slice(-MAX_SAVED_LANTERNS),
          updatedAt: Date.now()
        }
      };
      fs.writeFileSync(storagePath, JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Ignore read-only filesystem errors gracefully
    }
  }

  loadPersistedState();

  function hydrateSpecialRoom() {
    if (!store || !specialCode || hydrated) return Promise.resolve();
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const remote = await store.loadRoom(specialCode, MAX_SAVED_LANTERNS);
        if (remote) {
          const room = ensureRoom(specialCode, remote.destinationId ?? "rayong");
          if (remote.destinationId) {
            room.destinationId = sanitizeDestination(remote.destinationId);
          }
          if (Array.isArray(remote.lanterns) && remote.lanterns.length > 0) {
            const merged = new Map();
            for (const item of [...room.lanterns, ...remote.lanterns]) {
              const clean = sanitizeLanternRecord(item);
              if (clean) merged.set(clean.id, clean);
            }
            room.lanterns = Array.from(merged.values())
              .sort((a, b) => a.createdAt - b.createdAt)
              .slice(-MAX_SAVED_LANTERNS);
          }
          persistState();
          hydrated = true;
        }
      } finally {
        hydratePromise = null;
      }
    })();
    return hydratePromise;
  }

  // Kick off background hydration on startup when Supabase store is configured
  if (store && specialCode) {
    void hydrateSpecialRoom();
  }

  function ensureRoom(code, destinationId = "rayong") {
    let room = rooms.get(code);
    if (!room) {
      room = {
        code,
        destinationId: sanitizeDestination(destinationId),
        autoShow: false,
        updatedAt: Date.now(),
        members: new Map(),
        lanterns: [],
        cleanupTimer: null
      };
      rooms.set(code, room);
    }
    return room;
  }

  function safeSend(ws, payload) {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  }

  function serializeMembers(room) {
    return Array.from(room.members.values()).map((m) => ({
      id: m.id,
      name: m.name
    }));
  }

  function broadcast(room, payload, excludeMemberId = null) {
    const serialized = JSON.stringify(payload);
    for (const member of room.members.values()) {
      if (excludeMemberId && member.id === excludeMemberId) continue;
      if (member.ws && member.ws.readyState === 1) {
        try {
          member.ws.send(serialized);
        } catch {
          // Ignore send errors
        }
      }
    }
  }

  function clearCleanup(room) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
  }

  function pruneDeadMembers(room) {
    for (const [id, member] of room.members.entries()) {
      if (member.ws && member.ws.readyState !== 1) {
        room.members.delete(id);
        socketMeta.delete(member.ws);
      }
    }
  }

  function leaveCurrentRoom(ws) {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    socketMeta.delete(ws);

    const room = rooms.get(meta.code);
    if (!room) return;

    const leaving = room.members.get(meta.memberId);
    room.members.delete(meta.memberId);
    pruneDeadMembers(room);
    room.updatedAt = Date.now();

    if (room.members.size === 0) {
      clearCleanup(room);
      // Never delete the configured special room so saved lanterns stay waiting
      if (isSpecialCode(room.code)) {
        return;
      }
      if (cleanupGraceMs <= 0) {
        rooms.delete(meta.code);
      } else {
        room.cleanupTimer = setTimeout(() => {
          if (room.members.size === 0 && !isSpecialCode(room.code)) {
            rooms.delete(meta.code);
          }
        }, cleanupGraceMs);
        if (typeof room.cleanupTimer.unref === "function") {
          room.cleanupTimer.unref();
        }
      }
    } else {
      broadcast(room, {
        type: "room_state",
        code: room.code,
        destinationId: room.destinationId,
        members: serializeMembers(room),
        leftName: leaving?.name ?? "เพื่อน"
      });
    }
  }

  function joinMemberToRoom(ws, room, name, created, clientId = "") {
    clearCleanup(room);
    pruneDeadMembers(room);

    let replacedExisting = false;
    if (clientId) {
      for (const [existingId, existing] of room.members.entries()) {
        if (existing.clientId === clientId && existing.ws !== ws) {
          room.members.delete(existingId);
          socketMeta.delete(existing.ws);
          replacedExisting = true;
          try {
            existing.ws.close?.(4000, "Replaced by newer connection");
          } catch {
            // Ignore close errors on stale socket
          }
        }
      }
    }

    const memberId = crypto.randomUUID();
    const cleanName = sanitizeName(name);
    const special = isSpecialCode(room.code);
    room.members.set(memberId, { id: memberId, name: cleanName, ws, clientId });
    room.updatedAt = Date.now();
    socketMeta.set(ws, { code: room.code, memberId });

    const members = serializeMembers(room);
    safeSend(ws, {
      type: "room_joined",
      code: room.code,
      memberId,
      destinationId: room.destinationId,
      autoShow: Boolean(room.autoShow),
      members,
      isSpecial: special,
      hasCloudStore: Boolean(store),
      lanterns: special ? room.lanterns : [],
      created
    });

    if (members.length > 1) {
      const statePayload = {
        type: "room_state",
        code: room.code,
        destinationId: room.destinationId,
        members
      };
      if (!replacedExisting) {
        statePayload.joinedName = cleanName;
      }
      broadcast(room, statePayload, memberId);
    }
  }

  function handleMessage(ws, rawData) {
    let msg;
    try {
      msg = typeof rawData === "string" ? JSON.parse(rawData) : JSON.parse(rawData.toString());
    } catch {
      safeSend(ws, { type: "error", message: "รูปแบบข้อความไม่ถูกต้อง" });
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "ping") {
      safeSend(ws, { type: "pong", ts: Date.now() });
      return;
    }

    if (msg.type === "create_room") {
      leaveCurrentRoom(ws);
      const code = generateCode(rooms, specialCode);
      const room = ensureRoom(code, msg.destinationId);
      joinMemberToRoom(ws, room, msg.name, true, sanitizeClientId(msg.clientId));
      return;
    }

    if (msg.type === "join_room") {
      const code = sanitizeCode(msg.code);
      if (!code) {
        safeSend(ws, { type: "error", code: "INVALID_CODE", message: "กรุณากรอกรหัสห้องให้ถูกต้อง" });
        return;
      }

      const special = isSpecialCode(code);
      const clientId = sanitizeClientId(msg.clientId);
      const proceedJoin = () => {
        if (ws.readyState !== 1) return;

        let room = rooms.get(code);
        let created = false;
        if (!room && special) {
          room = ensureRoom(code, msg.destinationId);
          created = true;
          persistState();
          if (store) void store.saveDestination(code, room.destinationId);
        }
        if (!room) {
          safeSend(ws, { type: "error", code: "ROOM_NOT_FOUND", message: "ไม่พบห้องรหัสนี้ กรุณาตรวจสอบอีกครั้ง" });
          return;
        }

        // Idempotent rejoin on the exact same live socket
        const existingMeta = socketMeta.get(ws);
        if (existingMeta && existingMeta.code === code) {
          const existingMember = room.members.get(existingMeta.memberId);
          if (existingMember) {
            const cleanName = sanitizeName(msg.name);
            const nameChanged = existingMember.name !== cleanName;
            existingMember.name = cleanName;
            if (clientId) existingMember.clientId = clientId;
            room.updatedAt = Date.now();
            pruneDeadMembers(room);

            const members = serializeMembers(room);
            safeSend(ws, {
              type: "room_joined",
              code: room.code,
              memberId: existingMember.id,
              destinationId: room.destinationId,
              autoShow: Boolean(room.autoShow),
              members,
              isSpecial: special,
              hasCloudStore: Boolean(store),
              lanterns: special ? room.lanterns : [],
              created: false
            });
            if (nameChanged) {
              broadcast(room, {
                type: "room_state",
                code: room.code,
                destinationId: room.destinationId,
                members
              });
            }
            return;
          }
        }

        leaveCurrentRoom(ws);
        joinMemberToRoom(ws, room, msg.name, created, clientId);
      };

      if (special && store && !hydrated) {
        void hydrateSpecialRoom().then(proceedJoin);
        return;
      }

      proceedJoin();
      return;
    }

    if (msg.type === "leave_room") {
      leaveCurrentRoom(ws);
      safeSend(ws, { type: "room_left" });
      return;
    }

    // Authenticated room actions below
    const meta = socketMeta.get(ws);
    if (!meta) return;
    const room = rooms.get(meta.code);
    if (!room) return;
    const member = room.members.get(meta.memberId);
    if (!member) return;

    const special = isSpecialCode(room.code);

    switch (msg.type) {
      case "update_name": {
        const newName = sanitizeName(msg.name);
        if (newName === member.name) return;
        member.name = newName;
        room.updatedAt = Date.now();
        broadcast(room, {
          type: "room_state",
          code: room.code,
          destinationId: room.destinationId,
          members: serializeMembers(room)
        });
        break;
      }
      case "switch_destination": {
        const destinationId = sanitizeDestination(msg.destinationId);
        room.destinationId = destinationId;
        room.updatedAt = Date.now();
        if (special) {
          persistState();
          if (store) void store.saveDestination(room.code, destinationId);
        }
        broadcast(
          room,
          {
            type: "destination_changed",
            destinationId,
            byId: member.id,
            byName: member.name
          },
          member.id
        );
        break;
      }
      case "launch_firework": {
        broadcast(
          room,
          {
            type: "firework",
            xNorm: clamp(msg.xNorm, 0.04, 0.96),
            yNorm: clamp(msg.yNorm, 0.08, 0.72),
            shape: String(msg.shape ?? "chrysanthemum").slice(0, 20),
            paletteId: String(msg.paletteId ?? "gold").slice(0, 20),
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      case "launch_finale": {
        broadcast(
          room,
          {
            type: "finale",
            paletteId: String(msg.paletteId ?? "mix").slice(0, 20),
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      case "toggle_auto_show": {
        room.autoShow = Boolean(msg.enabled);
        room.updatedAt = Date.now();
        broadcast(
          room,
          {
            type: "auto_show_changed",
            enabled: room.autoShow,
            byId: member.id,
            byName: member.name
          },
          member.id
        );
        break;
      }
      case "start_countdown": {
        const seconds = Math.round(clamp(msg.seconds ?? 5, 3, 10));
        const paletteId = String(msg.paletteId ?? "mix").slice(0, 20);
        broadcast(
          room,
          {
            type: "countdown",
            seconds,
            paletteId,
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      case "launch_text_firework": {
        const text = String(msg.text ?? "").trim().slice(0, 8);
        if (!text) return;
        broadcast(
          room,
          {
            type: "text_firework",
            text,
            xNorm: clamp(msg.xNorm ?? 0.5, 0.16, 0.84),
            yNorm: clamp(msg.yNorm ?? 0.34, 0.14, 0.56),
            paletteId: String(msg.paletteId ?? "gold").slice(0, 20),
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      case "launch_choreography": {
        const preset = VALID_CHOREOGRAPHIES.has(msg.preset) ? msg.preset : "romantic";
        const paletteId = String(msg.paletteId ?? "mix").slice(0, 20);
        broadcast(
          room,
          {
            type: "choreography",
            preset,
            paletteId,
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      case "send_lantern": {
        const text = sanitizeText(msg.text);
        if (!text) return;
        const tint = sanitizeTint(msg.tint);

        if (special) {
          const lantern = {
            id: crypto.randomUUID(),
            text,
            tint,
            senderName: member.name,
            createdAt: Date.now()
          };
          room.lanterns.push(lantern);
          if (room.lanterns.length > MAX_SAVED_LANTERNS) {
            room.lanterns = room.lanterns.slice(-MAX_SAVED_LANTERNS);
          }
          room.updatedAt = Date.now();
          persistState();
          if (store) void store.insertLantern(room.code, lantern);

          safeSend(ws, {
            type: "lantern_saved",
            lantern,
            lanterns: room.lanterns
          });
          broadcast(
            room,
            {
              type: "lantern",
              id: lantern.id,
              text: lantern.text,
              tint: lantern.tint,
              createdAt: lantern.createdAt,
              senderId: member.id,
              senderName: lantern.senderName,
              lanterns: room.lanterns
            },
            member.id
          );
        } else {
          // Normal temporary rooms broadcast ephemeral lanterns only
          broadcast(
            room,
            {
              type: "lantern",
              text,
              tint,
              senderId: member.id,
              senderName: member.name
            },
            member.id
          );
        }
        break;
      }
      case "delete_lantern": {
        if (!special) return;
        const id = String(msg.id ?? "").trim();
        if (!id) return;
        const next = room.lanterns.filter((l) => l.id !== id);
        room.lanterns = next;
        room.updatedAt = Date.now();
        persistState();
        // Always delete in cloud store even if in-memory cache was already out of sync
        if (store) void store.deleteLantern(room.code, id);
        broadcast(room, {
          type: "lanterns_updated",
          lanterns: room.lanterns
        });
        break;
      }
      case "clear_lanterns": {
        if (!special) return;
        room.lanterns = [];
        room.updatedAt = Date.now();
        persistState();
        if (store) void store.clearLanterns(room.code);
        broadcast(room, {
          type: "lanterns_updated",
          lanterns: room.lanterns
        });
        break;
      }
      case "sync_lanterns": {
        if (!special || !Array.isArray(msg.lanterns) || msg.lanterns.length === 0) return;
        const existingIds = new Set(room.lanterns.map((l) => l.id));
        let added = false;
        for (const item of msg.lanterns) {
          const clean = sanitizeLanternRecord(item);
          if (!clean || existingIds.has(clean.id)) continue;
          existingIds.add(clean.id);
          room.lanterns.push(clean);
          added = true;
        }
        if (!added) return;
        room.lanterns.sort((a, b) => a.createdAt - b.createdAt);
        if (room.lanterns.length > MAX_SAVED_LANTERNS) {
          room.lanterns = room.lanterns.slice(-MAX_SAVED_LANTERNS);
        }
        room.updatedAt = Date.now();
        persistState();
        if (store) void store.upsertLanterns(room.code, room.lanterns);
        broadcast(room, {
          type: "lanterns_updated",
          lanterns: room.lanterns
        });
        break;
      }
      case "send_reaction": {
        const emoji = String(msg.emoji ?? "").trim().slice(0, 16);
        if (!emoji) return;
        broadcast(
          room,
          {
            type: "reaction",
            emoji,
            senderId: member.id,
            senderName: member.name,
            xNorm: clamp(msg.xNorm ?? Math.random() * 0.7 + 0.15, 0.1, 0.9)
          },
          member.id
        );
        break;
      }
      case "send_whisper": {
        const text = String(msg.text ?? "").trim().slice(0, 60);
        if (!text) return;
        broadcast(
          room,
          {
            type: "whisper",
            text,
            senderId: member.id,
            senderName: member.name
          },
          member.id
        );
        break;
      }
      default:
        break;
    }
  }

  return {
    handleMessage,
    handleClose: leaveCurrentRoom,
    getRoomCount: () => rooms.size,
    getRoom: (code) => {
      const r = rooms.get(sanitizeCode(code));
      if (!r) return null;
      return {
        code: r.code,
        destinationId: r.destinationId,
        autoShow: Boolean(r.autoShow),
        members: serializeMembers(r),
        isSpecial: isSpecialCode(r.code),
        lanterns: [...r.lanterns]
      };
    }
  };
}

/**
 * Attach WebSocket Watch Together server to an existing Node HTTP server on `/ws`.
 */
export function attachRoomServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const storagePath = path.resolve(process.cwd(), "data", "rooms-state.json");
  const store = createSupabaseStore();
  const manager = createRoomManager({ storagePath, store });

  const onUpgrade = (req, socket, head) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== "/ws") return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.destroy();
    }
  };

  httpServer.on("upgrade", onUpgrade);

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });
    ws.on("message", (data) => manager.handleMessage(ws, data));
    ws.on("close", () => manager.handleClose(ws));
    ws.on("error", () => manager.handleClose(ws));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        manager.handleClose(ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  if (typeof heartbeat.unref === "function") heartbeat.unref();

  function closeAllConnections() {
    clearInterval(heartbeat);
    for (const ws of wss.clients) {
      try {
        ws.close(1012, "Server restarting");
      } catch {
        // Ignore errors while shutting down sockets
      }
    }
    wss.close();
  }

  httpServer.on("close", () => {
    clearInterval(heartbeat);
    httpServer.off("upgrade", onUpgrade);
    wss.close();
  });

  return { wss, manager, hasSupabase: Boolean(store), closeAllConnections };
}
