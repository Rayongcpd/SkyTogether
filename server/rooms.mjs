import crypto from "node:crypto";
import { WebSocketServer } from "ws";

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const VALID_DESTINATIONS = new Set([
  "rayong",
  "fuji",
  "paris",
  "sydney",
  "newyork",
  "london",
  "dubai"
]);

function generateCode(existingRooms) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[crypto.randomInt(ROOM_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function sanitizeName(raw) {
  const cleaned = String(raw ?? "").trim().slice(0, 18);
  return cleaned || "เพื่อน";
}

function sanitizeText(raw) {
  return String(raw ?? "").trim().slice(0, 48);
}

function sanitizeDestination(raw) {
  return VALID_DESTINATIONS.has(raw) ? raw : "rayong";
}

function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return (min + max) * 0.5;
  return n < min ? min : n > max ? max : n;
}

/**
 * Pure, testable Watch Together room manager.
 * Each client must implement `{ send(str), readyState }` (standard WebSocket interface).
 */
export function createRoomManager(options = {}) {
  const cleanupGraceMs = options.cleanupGraceMs ?? 30_000;
  /** @type {Map<string, { code: string, destinationId: string, updatedAt: number, members: Map<string, { id: string, name: string, ws: any }>, cleanupTimer: any }>} */
  const rooms = new Map();
  /** @type {WeakMap<any, { code: string, memberId: string }>} */
  const socketMeta = new WeakMap();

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

  function leaveCurrentRoom(ws) {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    socketMeta.delete(ws);

    const room = rooms.get(meta.code);
    if (!room) return;

    const leaving = room.members.get(meta.memberId);
    room.members.delete(meta.memberId);
    room.updatedAt = Date.now();

    if (room.members.size === 0) {
      clearCleanup(room);
      if (cleanupGraceMs <= 0) {
        rooms.delete(meta.code);
      } else {
        room.cleanupTimer = setTimeout(() => {
          if (room.members.size === 0) rooms.delete(meta.code);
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
      const code = generateCode(rooms);
      const memberId = crypto.randomUUID();
      const name = sanitizeName(msg.name);
      const destinationId = sanitizeDestination(msg.destinationId);
      const room = {
        code,
        destinationId,
        updatedAt: Date.now(),
        members: new Map([[memberId, { id: memberId, name, ws }]]),
        cleanupTimer: null
      };
      rooms.set(code, room);
      socketMeta.set(ws, { code, memberId });

      safeSend(ws, {
        type: "room_joined",
        code,
        memberId,
        destinationId,
        members: serializeMembers(room),
        created: true
      });
      return;
    }

    if (msg.type === "join_room") {
      const code = String(msg.code ?? "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, { type: "error", code: "ROOM_NOT_FOUND", message: "ไม่พบห้องรหัสนี้ กรุณาตรวจสอบอีกครั้ง" });
        return;
      }

      leaveCurrentRoom(ws);
      clearCleanup(room);

      const memberId = crypto.randomUUID();
      const name = sanitizeName(msg.name);
      room.members.set(memberId, { id: memberId, name, ws });
      room.updatedAt = Date.now();
      socketMeta.set(ws, { code, memberId });

      const members = serializeMembers(room);
      safeSend(ws, {
        type: "room_joined",
        code,
        memberId,
        destinationId: room.destinationId,
        members,
        created: false
      });

      broadcast(
        room,
        {
          type: "room_state",
          code,
          destinationId: room.destinationId,
          members,
          joinedName: name
        },
        memberId
      );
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

    switch (msg.type) {
      case "switch_destination": {
        const destinationId = sanitizeDestination(msg.destinationId);
        room.destinationId = destinationId;
        room.updatedAt = Date.now();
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
      case "send_lantern": {
        const text = sanitizeText(msg.text);
        if (!text) return;
        const tint = ["gold", "rose", "jade"].includes(msg.tint) ? msg.tint : "gold";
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
        break;
      }
      case "send_reaction": {
        const emoji = String(msg.emoji ?? "").trim().slice(0, 8);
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
      default:
        break;
    }
  }

  return {
    handleMessage,
    handleClose: leaveCurrentRoom,
    getRoomCount: () => rooms.size,
    getRoom: (code) => {
      const r = rooms.get(String(code ?? "").toUpperCase());
      if (!r) return null;
      return {
        code: r.code,
        destinationId: r.destinationId,
        members: serializeMembers(r)
      };
    }
  };
}

/**
 * Attach WebSocket Watch Together server to an existing Node HTTP server on `/ws`.
 */
export function attachRoomServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const manager = createRoomManager();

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

  httpServer.on("close", () => {
    clearInterval(heartbeat);
    httpServer.off("upgrade", onUpgrade);
    wss.close();
  });

  return { wss, manager };
}
