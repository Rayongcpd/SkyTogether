import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WebSocketServer } from "ws";
import { createSupabaseStore } from "./supabaseStore.mjs";
import { createReverseGeocoder } from "./geocode.mjs";

const MAX_SAVED_LANTERNS = 30;
const MAX_SAVED_STATUSES = 30;
const MAX_SAVED_LOCATIONS = 30;
const MAX_LOCATION_HISTORY_PER_PROFILE = 500;
const MAX_ROOM_LOCATION_HISTORY = 1000;
const LOCATION_HISTORY_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const HISTORY_PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const HISTORY_DEDUP_MIN_MS = 10 * 60 * 1000;
const HISTORY_DEDUP_MIN_METERS = 150;
const REUSE_PLACE_NAME_MAX_METERS = 120;
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const VALID_TINTS = new Set(["gold", "rose", "jade", "lotus", "heart", "star", "moon", "shark"]);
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

function sanitizeProfileKey(raw) {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

function deriveProfileId(profileKey) {
  return crypto
    .createHash("sha256")
    .update(`sky-profile-v1:${profileKey}`)
    .digest("hex")
    .slice(0, 24);
}

function sanitizeStatusEmoji(raw) {
  const cleaned = String(raw ?? "").trim().slice(0, 8);
  return cleaned || "✨";
}

function sanitizeStatusText(raw) {
  return String(raw ?? "").trim().slice(0, 40);
}

function sanitizeStatusRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const profileId = String(raw.profileId ?? "").trim().slice(0, 64);
  const text = sanitizeStatusText(raw.text);
  if (!profileId || !text) return null;
  const name = sanitizeName(raw.name);
  const emoji = sanitizeStatusEmoji(raw.emoji);
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now();
  return { profileId, name, emoji, text, updatedAt };
}

function sanitizePresenceRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const profileId = String(raw.profileId ?? "").trim().slice(0, 64);
  if (!profileId) return null;
  const name = sanitizeName(raw.name);
  const lastSeenAt = Number.isFinite(Number(raw.lastSeenAt)) ? Number(raw.lastSeenAt) : Date.now();
  return { profileId, name, lastSeenAt };
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6_371_000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sanitizePlaceName(raw) {
  return String(raw ?? "").trim().slice(0, 64);
}

function sanitizeCoord(raw, min, max) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function sanitizeAccuracy(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(100_000, n);
}

function sanitizeLocationRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const profileId = String(raw.profileId ?? "").trim().slice(0, 64);
  const lat = sanitizeCoord(raw.lat, -90, 90);
  const lng = sanitizeCoord(raw.lng, -180, 180);
  if (!profileId || lat === null || lng === null) return null;
  const name = sanitizeName(raw.name);
  const accuracy = sanitizeAccuracy(raw.accuracy);
  const placeName = sanitizePlaceName(raw.placeName);
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now();
  return { profileId, name, lat, lng, accuracy, placeName, updatedAt };
}

function sanitizeLocationHistoryRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const profileId = String(raw.profileId ?? "").trim().slice(0, 64);
  const lat = sanitizeCoord(raw.lat, -90, 90);
  const lng = sanitizeCoord(raw.lng, -180, 180);
  if (!profileId || lat === null || lng === null) return null;
  const id = String(raw.id ?? "").trim().slice(0, 64) || crypto.randomUUID();
  const name = sanitizeName(raw.name);
  const accuracy = sanitizeAccuracy(raw.accuracy);
  const placeName = sanitizePlaceName(raw.placeName);
  const recordedAt = Number.isFinite(Number(raw.recordedAt)) ? Number(raw.recordedAt) : Date.now();
  return { id, profileId, name, lat, lng, accuracy, placeName, recordedAt };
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
  const reverseGeocode = options.reverseGeocode ?? null;
  const locationHistoryRetentionMs =
    options.locationHistoryRetentionMs ?? LOCATION_HISTORY_RETENTION_MS;
  const historyPruneIntervalMs = options.historyPruneIntervalMs ?? HISTORY_PRUNE_INTERVAL_MS;
  const syncFromStoreIntervalMs = options.syncFromStoreIntervalMs ?? 0;
  const requirePinForSpecialRoom = Boolean(options.requirePinForSpecialRoom);
  let hydrated = false;
  let lastHydratedAt = 0;
  let hydratePromise = null;

  /** @type {Map<string, { code: string, destinationId: string, updatedAt: number, members: Map<string, { id: string, name: string, ws: any, clientId: string, profileId: string }>, lanterns: Array<{ id: string, text: string, tint: string, senderName: string, createdAt: number }>, statuses: Map<string, { profileId: string, name: string, emoji: string, text: string, updatedAt: number }>, presence: Map<string, { profileId: string, name: string, lastSeenAt: number }>, locations: Map<string, any>, locationHistory: Array<any>, cleanupTimer: any }>} */
  const rooms = new Map();
  /** @type {WeakMap<any, { code: string, memberId: string }>} */
  const socketMeta = new WeakMap();
  const activeBackfills = new Set();
  const failedBackfillAt = new Map();
  const lastHistoryPrunedAt = new Map();
  const BACKFILL_FAIL_COOLDOWN_MS = 5 * 60 * 1000;
  const BACKFILL_MAX_CELLS = 8;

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
      const statuses = new Map();
      if (Array.isArray(savedRoom.statuses)) {
        for (const item of savedRoom.statuses) {
          const clean = sanitizeStatusRecord(item);
          if (clean) statuses.set(clean.profileId, clean);
        }
      }
      const presence = new Map();
      if (Array.isArray(savedRoom.presence)) {
        for (const item of savedRoom.presence) {
          const clean = sanitizePresenceRecord(item);
          if (clean) presence.set(clean.profileId, clean);
        }
      }
      const locations = new Map();
      if (Array.isArray(savedRoom.locations)) {
        for (const item of savedRoom.locations) {
          const clean = sanitizeLocationRecord(item);
          if (clean) locations.set(clean.profileId, clean);
        }
      }
      const locationHistory = Array.isArray(savedRoom.locationHistory)
        ? savedRoom.locationHistory
            .map(sanitizeLocationHistoryRecord)
            .filter(Boolean)
            .sort((a, b) => b.recordedAt - a.recordedAt)
            .slice(0, MAX_ROOM_LOCATION_HISTORY)
        : [];
      const specialRoomObj = {
        code: specialCode,
        destinationId: sanitizeDestination(savedRoom.destinationId),
        autoShow: false,
        updatedAt: Date.now(),
        members: new Map(),
        lanterns,
        statuses,
        presence,
        locations,
        locationHistory,
        cleanupTimer: null
      };
      trimRoomLocationHistory(specialRoomObj);
      rooms.set(specialCode, specialRoomObj);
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
          statuses: Array.from(room.statuses.values()).slice(-MAX_SAVED_STATUSES),
          presence: Array.from(room.presence.values()).slice(-MAX_SAVED_STATUSES),
          locations: Array.from(room.locations.values()).slice(-MAX_SAVED_LOCATIONS),
          locationHistory: room.locationHistory.slice(0, MAX_ROOM_LOCATION_HISTORY),
          updatedAt: Date.now()
        }
      };
      fs.writeFileSync(storagePath, JSON.stringify(payload, null, 2), "utf8");
    } catch {
      // Ignore read-only filesystem errors gracefully
    }
  }

  loadPersistedState();

  function hydrateSpecialRoom(opts = {}) {
    if (!store || !specialCode) return Promise.resolve();
    const force = Boolean(opts.force);
    const isRefresh = hydrated;
    if (
      hydrated &&
      !force &&
      !(syncFromStoreIntervalMs > 0 && Date.now() - lastHydratedAt >= syncFromStoreIntervalMs)
    ) {
      return Promise.resolve();
    }
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const remote = await store.loadRoom(specialCode, MAX_SAVED_LANTERNS);
        if (remote) {
          const room = ensureRoom(specialCode, remote.destinationId ?? "rayong");
          if (remote.destinationId) {
            room.destinationId = sanitizeDestination(remote.destinationId);
          }
          if (!isRefresh) {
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
            if (Array.isArray(remote.statuses) && remote.statuses.length > 0) {
              for (const item of remote.statuses) {
                const clean = sanitizeStatusRecord(item);
                if (!clean) continue;
                const existing = room.statuses.get(clean.profileId);
                if (!existing || clean.updatedAt >= existing.updatedAt) {
                  room.statuses.set(clean.profileId, clean);
                }
              }
              trimRoomStatuses(room);
            }
            if (Array.isArray(remote.presence) && remote.presence.length > 0) {
              for (const item of remote.presence) {
                const clean = sanitizePresenceRecord(item);
                if (!clean) continue;
                const existing = room.presence.get(clean.profileId);
                if (!existing || clean.lastSeenAt >= existing.lastSeenAt) {
                  room.presence.set(clean.profileId, clean);
                }
              }
              trimRoomPresence(room);
            }
            if (Array.isArray(remote.locations) && remote.locations.length > 0) {
              for (const item of remote.locations) {
                const clean = sanitizeLocationRecord(item);
                if (!clean) continue;
                const existing = room.locations.get(clean.profileId);
                if (!existing || clean.updatedAt >= existing.updatedAt) {
                  room.locations.set(clean.profileId, clean);
                }
              }
              trimRoomLocations(room);
            }
            if (Array.isArray(remote.locationHistory) && remote.locationHistory.length > 0) {
              const mergedHistory = new Map();
              for (const item of [...room.locationHistory, ...remote.locationHistory]) {
                const clean = sanitizeLocationHistoryRecord(item);
                if (clean) mergedHistory.set(clean.id, clean);
              }
              room.locationHistory = Array.from(mergedHistory.values());
              trimRoomLocationHistory(room);
            }
          } else {
            const onlineIds = getOnlineProfileIds(room);
            if (Array.isArray(remote.lanterns)) {
              room.lanterns = remote.lanterns
                .map(sanitizeLanternRecord)
                .filter(Boolean)
                .sort((a, b) => a.createdAt - b.createdAt)
                .slice(-MAX_SAVED_LANTERNS);
            }
            if (Array.isArray(remote.statuses)) {
              const nextStatuses = new Map();
              for (const item of remote.statuses) {
                const clean = sanitizeStatusRecord(item);
                if (clean) nextStatuses.set(clean.profileId, clean);
              }
              for (const [profileId, existing] of room.statuses.entries()) {
                if (!onlineIds.has(profileId)) continue;
                const remoteEntry = nextStatuses.get(profileId);
                if (!remoteEntry || existing.updatedAt > remoteEntry.updatedAt) {
                  nextStatuses.set(profileId, existing);
                }
              }
              room.statuses = nextStatuses;
              trimRoomStatuses(room);
            }
            if (Array.isArray(remote.presence)) {
              const nextPresence = new Map();
              for (const item of remote.presence) {
                const clean = sanitizePresenceRecord(item);
                if (clean) nextPresence.set(clean.profileId, clean);
              }
              for (const [profileId, existing] of room.presence.entries()) {
                if (!onlineIds.has(profileId)) continue;
                const remoteEntry = nextPresence.get(profileId);
                if (!remoteEntry || existing.lastSeenAt > remoteEntry.lastSeenAt) {
                  nextPresence.set(profileId, existing);
                }
              }
              room.presence = nextPresence;
              trimRoomPresence(room);
            }
            if (Array.isArray(remote.locations)) {
              const nextLocations = new Map();
              for (const item of remote.locations) {
                const clean = sanitizeLocationRecord(item);
                if (clean) nextLocations.set(clean.profileId, clean);
              }
              for (const [profileId, existing] of room.locations.entries()) {
                if (!onlineIds.has(profileId)) continue;
                const remoteEntry = nextLocations.get(profileId);
                if (!remoteEntry || existing.updatedAt > remoteEntry.updatedAt) {
                  nextLocations.set(profileId, existing);
                }
              }
              room.locations = nextLocations;
              trimRoomLocations(room);
            }
            if (Array.isArray(remote.locationHistory)) {
              const nextHistory = new Map();
              for (const item of remote.locationHistory) {
                const clean = sanitizeLocationHistoryRecord(item);
                if (clean) nextHistory.set(clean.id, clean);
              }
              for (const existing of room.locationHistory) {
                if (!onlineIds.has(existing.profileId)) continue;
                if (!nextHistory.has(existing.id)) {
                  nextHistory.set(existing.id, existing);
                }
              }
              room.locationHistory = Array.from(nextHistory.values());
              trimRoomLocationHistory(room);
            }
          }
          persistState();
          hydrated = true;
          lastHydratedAt = Date.now();
          maybePruneExpiredLocationHistory(specialCode);
          if (typeof reverseGeocode === "function") {
            const specialRoom = rooms.get(specialCode);
            if (specialRoom) {
              void backfillMissingPlaceNames(specialRoom);
            }
          }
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
        statuses: new Map(),
        presence: new Map(),
        locations: new Map(),
        locationHistory: [],
        cleanupTimer: null
      };
      rooms.set(code, room);
    }
    return room;
  }

  function getOnlineProfileIds(room) {
    const onlineIds = new Set();
    for (const m of room.members.values()) {
      if (m.profileId && (!m.ws || m.ws.readyState === 1)) {
        onlineIds.add(m.profileId);
      }
    }
    return onlineIds;
  }

  function trimRoomStatuses(room) {
    if (room.statuses.size <= MAX_SAVED_STATUSES) return;
    const onlineIds = getOnlineProfileIds(room);
    const entries = Array.from(room.statuses.values()).sort((a, b) => {
      const ao = onlineIds.has(a.profileId) ? 1 : 0;
      const bo = onlineIds.has(b.profileId) ? 1 : 0;
      if (ao !== bo) return ao - bo; // evict offline first
      return a.updatedAt - b.updatedAt; // evict oldest first
    });
    while (room.statuses.size > MAX_SAVED_STATUSES && entries.length > 0) {
      const victim = entries.shift();
      if (victim) room.statuses.delete(victim.profileId);
    }
  }

  function trimRoomPresence(room) {
    if (room.presence.size <= MAX_SAVED_STATUSES) return;
    const onlineIds = getOnlineProfileIds(room);
    const entries = Array.from(room.presence.values()).sort((a, b) => {
      const ao = onlineIds.has(a.profileId) ? 1 : 0;
      const bo = onlineIds.has(b.profileId) ? 1 : 0;
      if (ao !== bo) return ao - bo; // evict offline first
      return a.lastSeenAt - b.lastSeenAt; // evict oldest first
    });
    while (room.presence.size > MAX_SAVED_STATUSES && entries.length > 0) {
      const victim = entries.shift();
      if (victim) room.presence.delete(victim.profileId);
    }
  }

  function trimRoomLocations(room) {
    if (room.locations.size <= MAX_SAVED_LOCATIONS) return;
    const onlineIds = getOnlineProfileIds(room);
    const entries = Array.from(room.locations.values()).sort((a, b) => {
      const ao = onlineIds.has(a.profileId) ? 1 : 0;
      const bo = onlineIds.has(b.profileId) ? 1 : 0;
      if (ao !== bo) return ao - bo;
      return a.updatedAt - b.updatedAt;
    });
    while (room.locations.size > MAX_SAVED_LOCATIONS && entries.length > 0) {
      const victim = entries.shift();
      if (victim) room.locations.delete(victim.profileId);
    }
  }

  function trimRoomLocationHistory(room, now = Date.now()) {
    const minRecordedAt = locationHistoryRetentionMs > 0 ? now - locationHistoryRetentionMs : 0;
    const activeEntries =
      locationHistoryRetentionMs > 0
        ? room.locationHistory.filter((entry) => entry.recordedAt >= minRecordedAt)
        : room.locationHistory;
    activeEntries.sort((a, b) => b.recordedAt - a.recordedAt);
    const perProfileCount = new Map();
    const kept = [];
    for (const entry of activeEntries) {
      const count = perProfileCount.get(entry.profileId) ?? 0;
      if (count >= MAX_LOCATION_HISTORY_PER_PROFILE) continue;
      perProfileCount.set(entry.profileId, count + 1);
      kept.push(entry);
      if (kept.length >= MAX_ROOM_LOCATION_HISTORY) break;
    }
    room.locationHistory = kept;
  }

  function maybePruneExpiredLocationHistory(roomCode, now = Date.now()) {
    if (!isSpecialCode(roomCode) || locationHistoryRetentionMs <= 0) return;
    if (typeof store?.pruneOldLocationHistory !== "function") return;
    const lastPruned = lastHistoryPrunedAt.get(roomCode) ?? 0;
    if (lastPruned && now - lastPruned < historyPruneIntervalMs) return;
    lastHistoryPrunedAt.set(roomCode, now);
    void store.pruneOldLocationHistory(roomCode, now - locationHistoryRetentionMs);
  }

  function serializeLocations(room) {
    const onlineIds = getOnlineProfileIds(room);
    return Array.from(room.locations.values())
      .map((loc) => {
        const entry = {
          profileId: loc.profileId,
          name: loc.name,
          lat: loc.lat,
          lng: loc.lng,
          accuracy: loc.accuracy ?? null,
          placeName: loc.placeName ?? "",
          updatedAt: loc.updatedAt,
          online: onlineIds.has(loc.profileId)
        };
        const p = room.presence.get(loc.profileId);
        if (p) entry.lastSeenAt = p.lastSeenAt;
        return entry;
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }

  function serializeLocationHistory(room) {
    return room.locationHistory
      .slice()
      .sort((a, b) => b.recordedAt - a.recordedAt)
      .map((entry) => ({
        id: entry.id,
        profileId: entry.profileId,
        name: entry.name,
        lat: entry.lat,
        lng: entry.lng,
        accuracy: entry.accuracy ?? null,
        placeName: entry.placeName ?? "",
        recordedAt: entry.recordedAt
      }));
  }

  function hasMissingPlaceNames(room) {
    for (const loc of room.locations.values()) {
      if (!loc.placeName) return true;
    }
    for (const entry of room.locationHistory) {
      if (!entry.placeName) return true;
    }
    return false;
  }

  async function backfillMissingPlaceNames(room) {
    if (!room || typeof reverseGeocode !== "function") return;
    if (!hasMissingPlaceNames(room)) return;
    const roomCode = room.code;
    if (activeBackfills.has(roomCode)) return;
    activeBackfills.add(roomCode);

    try {
      const now = Date.now();
      /** @type {Map<string, { lat: number, lng: number }>} */
      const cellsToResolve = new Map();
      const collect = (lat, lng, placeName) => {
        if (placeName || cellsToResolve.size >= BACKFILL_MAX_CELLS) return;
        const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
        if (cellsToResolve.has(key)) return;
        const failedAt = failedBackfillAt.get(key) ?? 0;
        if (failedAt && now - failedAt < BACKFILL_FAIL_COOLDOWN_MS) return;
        cellsToResolve.set(key, { lat, lng });
      };

      for (const loc of room.locations.values()) {
        collect(loc.lat, loc.lng, loc.placeName);
      }
      for (const entry of room.locationHistory) {
        collect(entry.lat, entry.lng, entry.placeName);
      }
      if (cellsToResolve.size === 0) return;

      const special = isSpecialCode(roomCode);
      let anyChanged = false;

      for (const [cellKey, { lat, lng }] of cellsToResolve.entries()) {
        let resolvedPlace = "";
        try {
          resolvedPlace = sanitizePlaceName(await reverseGeocode(lat, lng));
        } catch {
          resolvedPlace = "";
        }
        if (!resolvedPlace) {
          failedBackfillAt.set(cellKey, Date.now());
          continue;
        }
        failedBackfillAt.delete(cellKey);

        const liveRoom = rooms.get(roomCode);
        if (!liveRoom) return;

        /** @type {Array<Promise<unknown>>} */
        const writes = [];
        for (const loc of liveRoom.locations.values()) {
          if (loc.placeName) continue;
          if (haversineMeters(loc.lat, loc.lng, lat, lng) < HISTORY_DEDUP_MIN_METERS) {
            loc.placeName = resolvedPlace;
            anyChanged = true;
            if (special && store?.upsertLocation) {
              writes.push(Promise.resolve(store.upsertLocation(roomCode, loc)));
            }
          }
        }
        for (const entry of liveRoom.locationHistory) {
          if (entry.placeName) continue;
          if (haversineMeters(entry.lat, entry.lng, lat, lng) < HISTORY_DEDUP_MIN_METERS) {
            entry.placeName = resolvedPlace;
            anyChanged = true;
            if (special && store?.updateLocationHistoryPlaceName) {
              writes.push(
                Promise.resolve(
                  store.updateLocationHistoryPlaceName(roomCode, entry.id, resolvedPlace)
                )
              );
            }
          }
        }
        if (writes.length > 0) {
          await Promise.allSettled(writes);
        }
      }

      const liveRoom = rooms.get(roomCode);
      if (anyChanged && liveRoom) {
        if (special) persistState();
        broadcast(liveRoom, {
          type: "locations_updated",
          locations: serializeLocations(liveRoom),
          locationHistory: serializeLocationHistory(liveRoom),
          updatedBy: null
        });
      }
    } finally {
      activeBackfills.delete(roomCode);
    }
  }

  function touchPresence(room, profileId, name, options = {}) {
    if (!profileId) return;
    const { persist = false, ts = Date.now() } = options;
    const record = {
      profileId,
      name: sanitizeName(name),
      lastSeenAt: ts
    };
    room.presence.set(profileId, record);
    trimRoomPresence(room);
    if (persist && isSpecialCode(room.code)) {
      persistState();
      store?.upsertPresence?.(room.code, record);
    }
  }

  function serializePresence(room) {
    const onlineIds = getOnlineProfileIds(room);
    return Array.from(room.presence.values())
      .map((p) => ({
        profileId: p.profileId,
        name: p.name,
        lastSeenAt: p.lastSeenAt,
        online: onlineIds.has(p.profileId)
      }))
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return b.lastSeenAt - a.lastSeenAt;
      });
  }

  function serializeStatuses(room) {
    const onlineIds = getOnlineProfileIds(room);
    return Array.from(room.statuses.values())
      .map((s) => {
        const entry = {
          profileId: s.profileId,
          name: s.name,
          emoji: s.emoji,
          text: s.text,
          updatedAt: s.updatedAt,
          online: onlineIds.has(s.profileId)
        };
        const p = room.presence.get(s.profileId);
        if (p) entry.lastSeenAt = p.lastSeenAt;
        return entry;
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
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
    return Array.from(room.members.values()).map((m) => {
      const saved = m.profileId ? room.statuses.get(m.profileId) : null;
      return {
        id: m.id,
        name: m.name,
        profileId: m.profileId,
        status: saved ? { emoji: saved.emoji, text: saved.text, updatedAt: saved.updatedAt } : null
      };
    });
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

  function leaveCurrentRoom(ws, options = {}) {
    const { explicitLeave = false } = options;
    const meta = socketMeta.get(ws);
    if (!meta) return;
    socketMeta.delete(ws);

    const room = rooms.get(meta.code);
    if (!room) return;

    const leaving = room.members.get(meta.memberId);
    room.members.delete(meta.memberId);
    pruneDeadMembers(room);
    room.updatedAt = Date.now();

    if (leaving?.profileId) {
      const stillPresent = Array.from(room.members.values()).some((m) => m.profileId === leaving.profileId);
      if (explicitLeave) {
        if (!stillPresent) {
          room.statuses.delete(leaving.profileId);
          room.presence.delete(leaving.profileId);
          room.locations.delete(leaving.profileId);
          room.locationHistory = room.locationHistory.filter(
            (item) => item.profileId !== leaving.profileId
          );
          if (isSpecialCode(room.code)) {
            persistState();
            store?.deleteStatus?.(room.code, leaving.profileId);
            store?.deletePresence?.(room.code, leaving.profileId);
            store?.deleteLocation?.(room.code, leaving.profileId);
            store?.deleteLocationHistory?.(room.code, leaving.profileId);
          }
        }
      } else if (isSpecialCode(room.code)) {
        touchPresence(room, leaving.profileId, leaving.name, { persist: true });
      } else if (!stillPresent) {
        room.statuses.delete(leaving.profileId);
        room.presence.delete(leaving.profileId);
        room.locations.delete(leaving.profileId);
        room.locationHistory = room.locationHistory.filter(
          (item) => item.profileId !== leaving.profileId
        );
      }
    }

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
        statuses: serializeStatuses(room),
        presence: serializePresence(room),
        locations: serializeLocations(room),
        locationHistory: serializeLocationHistory(room),
        leftName: leaving?.name ?? "เพื่อน"
      });
    }
  }

  function resolveMemberProfileId(profileKey, clientId, memberId) {
    const cleanKey = sanitizeProfileKey(profileKey);
    if (cleanKey.length >= 4) {
      return deriveProfileId(cleanKey);
    }
    if (clientId) {
      return deriveProfileId(`client:${clientId}`);
    }
    return memberId;
  }

  function joinMemberToRoom(ws, room, name, created, clientId = "", profileKey = "", hasCustomName = true) {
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
    const profileId = resolveMemberProfileId(profileKey, clientId, memberId);
    const savedStatus = room.statuses.get(profileId);
    const savedPresence = room.presence.get(profileId);
    const special = isSpecialCode(room.code);
    const cleanName =
      !hasCustomName && (savedStatus?.name || savedPresence?.name)
        ? savedStatus?.name || savedPresence?.name
        : sanitizeName(name);

    if (savedStatus && hasCustomName && savedStatus.name !== cleanName) {
      savedStatus.name = cleanName;
      if (special) {
        persistState();
        store?.upsertStatus?.(room.code, savedStatus);
      }
    }
    const savedLocation = room.locations.get(profileId);
    if (savedLocation && hasCustomName && savedLocation.name !== cleanName) {
      savedLocation.name = cleanName;
      if (special) {
        persistState();
        store?.upsertLocation?.(room.code, savedLocation);
      }
    }

    if (hasCustomName) {
      for (const existing of room.members.values()) {
        if (existing.profileId === profileId && existing.name !== cleanName) {
          existing.name = cleanName;
        }
      }
    }

    room.members.set(memberId, { id: memberId, name: cleanName, ws, clientId, profileId });
    room.updatedAt = Date.now();
    touchPresence(room, profileId, cleanName, { persist: true });
    socketMeta.set(ws, { code: room.code, memberId });

    const members = serializeMembers(room);
    const statuses = serializeStatuses(room);
    const presence = serializePresence(room);
    const locations = serializeLocations(room);
    const locationHistory = serializeLocationHistory(room);
    safeSend(ws, {
      type: "room_joined",
      code: room.code,
      memberId,
      profileId,
      resolvedName: cleanName,
      destinationId: room.destinationId,
      autoShow: Boolean(room.autoShow),
      members,
      statuses,
      presence,
      locations,
      locationHistory,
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
        members,
        statuses,
        presence,
        locations,
        locationHistory
      };
      if (!replacedExisting) {
        statePayload.joinedName = cleanName;
      }
      broadcast(room, statePayload, memberId);
    }

    if (typeof reverseGeocode === "function" && hasMissingPlaceNames(room)) {
      void backfillMissingPlaceNames(room);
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
      const pingMeta = socketMeta.get(ws);
      if (pingMeta) {
        const pingRoom = rooms.get(pingMeta.code);
        const pingMember = pingRoom?.members.get(pingMeta.memberId);
        if (pingRoom && pingMember) {
          touchPresence(pingRoom, pingMember.profileId, pingMember.name, { persist: false });
        }
      }
      safeSend(ws, { type: "pong", ts: Date.now() });
      return;
    }

    if (msg.type === "create_room") {
      leaveCurrentRoom(ws);
      const code = generateCode(rooms, specialCode);
      const room = ensureRoom(code, msg.destinationId);
      const hasCustomName = msg.hasCustomName !== false;
      joinMemberToRoom(ws, room, msg.name, true, sanitizeClientId(msg.clientId), msg.profileKey, hasCustomName);
      return;
    }

    if (msg.type === "check_room") {
      const code = sanitizeCode(msg.code);
      if (code.length < 4) {
        safeSend(ws, {
          type: "room_checked",
          code,
          isSpecial: false,
          exists: false,
          hasProfiles: false
        });
        return;
      }
      const special = isSpecialCode(code);
      const replyCheck = () => {
        if (ws.readyState !== 1) return;
        if (special) {
          const room = rooms.get(code);
          const hasProfiles = Boolean(room && (room.presence.size > 0 || room.statuses.size > 0));
          safeSend(ws, {
            type: "room_checked",
            code,
            isSpecial: true,
            exists: true,
            hasProfiles
          });
        } else {
          safeSend(ws, {
            type: "room_checked",
            code,
            isSpecial: false,
            exists: rooms.has(code),
            hasProfiles: false
          });
        }
      };
      const needsHydrate =
        special &&
        store &&
        (!hydrated ||
          (syncFromStoreIntervalMs > 0 && Date.now() - lastHydratedAt >= syncFromStoreIntervalMs));
      if (needsHydrate) {
        void hydrateSpecialRoom().then(replyCheck);
      } else {
        replyCheck();
      }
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
      const profileKey = msg.profileKey;
      const pinMode = msg.pinMode === "login" || msg.pinMode === "register" ? msg.pinMode : null;
      const hasCustomName = msg.hasCustomName !== false;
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

        let effectiveHasCustomName = hasCustomName;
        let effectiveName = msg.name;
        if (special && requirePinForSpecialRoom && !pinMode) {
          safeSend(ws, {
            type: "error",
            code: "PIN_REQUIRED",
            message: "กรุณารีเฟรชหน้าเว็บแล้วป้อนรหัส PIN 4 หลัก"
          });
          return;
        }
        if (special && pinMode) {
          const rawKey = String(profileKey ?? "").trim();
          if (!/^\d{4}$/.test(rawKey)) {
            safeSend(ws, {
              type: "pin_error",
              code: "INVALID_PIN",
              message: "กรุณากรอกรหัส PIN ตัวเลข 4 หลัก"
            });
            return;
          }
          const targetProfileId = deriveProfileId(rawKey);
          const profileExists =
            room.presence.has(targetProfileId) || room.statuses.has(targetProfileId);
          if (pinMode === "login") {
            if (!profileExists) {
              safeSend(ws, {
                type: "pin_error",
                code: "PIN_NOT_FOUND",
                message: "ไม่พบรหัส PIN นี้ในห้อง"
              });
              return;
            }
            effectiveHasCustomName = false;
          } else if (pinMode === "register") {
            const trimmedName = String(msg.name ?? "").trim();
            if (!trimmedName) {
              safeSend(ws, {
                type: "pin_error",
                code: "INVALID_NAME",
                message: "กรุณากรอกชื่อเล่นของคุณ"
              });
              return;
            }
            if (profileExists) {
              safeSend(ws, {
                type: "pin_error",
                code: "PIN_ALREADY_EXISTS",
                message: "รหัส PIN นี้มีผู้ใช้งานแล้ว กรุณาเลือกรหัสอื่น หรือเข้าสู่ระบบด้วย PIN เดิม"
              });
              return;
            }
            effectiveHasCustomName = true;
            effectiveName = trimmedName;
          }
        }

        // Idempotent rejoin on the exact same live socket
        const existingMeta = socketMeta.get(ws);
        if (existingMeta && existingMeta.code === code) {
          const existingMember = room.members.get(existingMeta.memberId);
          if (existingMember) {
            const prevProfileId = existingMember.profileId;
            const nextProfileId = resolveMemberProfileId(profileKey, clientId, existingMember.id);
            const profileChanged = prevProfileId !== nextProfileId;
            existingMember.profileId = nextProfileId;
            const savedStatus = room.statuses.get(nextProfileId);
            const savedPresence = room.presence.get(nextProfileId);
            const cleanName =
              !effectiveHasCustomName && (savedStatus?.name || savedPresence?.name)
                ? savedStatus?.name || savedPresence?.name
                : sanitizeName(effectiveName);
            const nameChanged = existingMember.name !== cleanName;
            existingMember.name = cleanName;
            if (clientId) existingMember.clientId = clientId;
            if (savedStatus && effectiveHasCustomName && savedStatus.name !== cleanName) {
              savedStatus.name = cleanName;
              if (special) {
                persistState();
                store?.upsertStatus?.(room.code, savedStatus);
              }
            }
            const savedLocation = room.locations.get(nextProfileId);
            if (savedLocation && effectiveHasCustomName && savedLocation.name !== cleanName) {
              savedLocation.name = cleanName;
              if (special) {
                persistState();
                store?.upsertLocation?.(room.code, savedLocation);
              }
            }
            if (effectiveHasCustomName) {
              for (const other of room.members.values()) {
                if (other.profileId === nextProfileId && other.name !== cleanName) {
                  other.name = cleanName;
                }
              }
            }
            room.updatedAt = Date.now();
            touchPresence(room, existingMember.profileId, cleanName, { persist: true });
            pruneDeadMembers(room);

            const members = serializeMembers(room);
            const statuses = serializeStatuses(room);
            const presence = serializePresence(room);
            const locations = serializeLocations(room);
            const locationHistory = serializeLocationHistory(room);
            safeSend(ws, {
              type: "room_joined",
              code: room.code,
              memberId: existingMember.id,
              profileId: existingMember.profileId,
              resolvedName: cleanName,
              destinationId: room.destinationId,
              autoShow: Boolean(room.autoShow),
              members,
              statuses,
              presence,
              locations,
              locationHistory,
              isSpecial: special,
              hasCloudStore: Boolean(store),
              lanterns: special ? room.lanterns : [],
              created: false
            });
            if (nameChanged || profileChanged) {
              broadcast(room, {
                type: "room_state",
                code: room.code,
                destinationId: room.destinationId,
                members,
                statuses,
                presence,
                locations,
                locationHistory
              });
            }
            return;
          }
        }

        leaveCurrentRoom(ws);
        joinMemberToRoom(
          ws,
          room,
          effectiveName,
          created,
          clientId,
          profileKey,
          effectiveHasCustomName
        );
      };

      const needsHydrate =
        special &&
        store &&
        (!hydrated ||
          (syncFromStoreIntervalMs > 0 && Date.now() - lastHydratedAt >= syncFromStoreIntervalMs));
      if (needsHydrate) {
        void hydrateSpecialRoom().then(proceedJoin);
        return;
      }

      proceedJoin();
      return;
    }

    if (msg.type === "leave_room") {
      leaveCurrentRoom(ws, { explicitLeave: true });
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
        for (const other of room.members.values()) {
          if (other.profileId === member.profileId && other.name !== newName) {
            other.name = newName;
          }
        }
        room.updatedAt = Date.now();
        touchPresence(room, member.profileId, newName, { persist: true });
        const existingStatus = room.statuses.get(member.profileId);
        if (existingStatus) {
          existingStatus.name = newName;
          if (special) {
            persistState();
            store?.upsertStatus?.(room.code, existingStatus);
          }
        }
        const existingLocation = room.locations.get(member.profileId);
        if (existingLocation) {
          existingLocation.name = newName;
          if (special) {
            persistState();
            store?.upsertLocation?.(room.code, existingLocation);
          }
        }
        broadcast(room, {
          type: "room_state",
          code: room.code,
          destinationId: room.destinationId,
          members: serializeMembers(room),
          statuses: serializeStatuses(room),
          presence: serializePresence(room),
          locations: serializeLocations(room),
          locationHistory: serializeLocationHistory(room)
        });
        break;
      }
      case "update_status": {
        const text = sanitizeStatusText(msg.text);
        const emoji = sanitizeStatusEmoji(msg.emoji);
        touchPresence(room, member.profileId, member.name, { persist: true });
        if (!text) {
          room.statuses.delete(member.profileId);
          room.updatedAt = Date.now();
          if (special) {
            persistState();
            store?.deleteStatus?.(room.code, member.profileId);
          }
          broadcast(room, {
            type: "statuses_updated",
            statuses: serializeStatuses(room),
            members: serializeMembers(room),
            presence: serializePresence(room),
            updatedBy: null
          });
          break;
        }
        const record = {
          profileId: member.profileId,
          name: member.name,
          emoji,
          text,
          updatedAt: Date.now()
        };
        room.statuses.set(member.profileId, record);
        trimRoomStatuses(room);
        room.updatedAt = Date.now();
        if (special) {
          persistState();
          store?.upsertStatus?.(room.code, record);
        }
        broadcast(room, {
          type: "statuses_updated",
          statuses: serializeStatuses(room),
          members: serializeMembers(room),
          presence: serializePresence(room),
          updatedBy: {
            profileId: record.profileId,
            name: record.name,
            emoji: record.emoji,
            text: record.text
          }
        });
        break;
      }
      case "delete_status": {
        const targetId = String(msg.profileId ?? "").trim();
        if (!targetId) return;
        if (targetId !== member.profileId) return;
        room.statuses.delete(targetId);
        room.updatedAt = Date.now();
        touchPresence(room, member.profileId, member.name, { persist: true });
        if (special) {
          persistState();
          store?.deleteStatus?.(room.code, targetId);
        }
        broadcast(room, {
          type: "statuses_updated",
          statuses: serializeStatuses(room),
          members: serializeMembers(room),
          presence: serializePresence(room),
          updatedBy: null
        });
        break;
      }
      case "update_location": {
        const lat = sanitizeCoord(msg.lat, -90, 90);
        const lng = sanitizeCoord(msg.lng, -180, 180);
        if (lat === null || lng === null) return;
        const accuracy = sanitizeAccuracy(msg.accuracy);
        let placeName = sanitizePlaceName(msg.placeName);
        const now = Date.now();

        touchPresence(room, member.profileId, member.name, { persist: true, ts: now });

        const previousLocation = room.locations.get(member.profileId);
        if (
          !placeName &&
          previousLocation?.placeName &&
          haversineMeters(previousLocation.lat, previousLocation.lng, lat, lng) <
            REUSE_PLACE_NAME_MAX_METERS
        ) {
          placeName = previousLocation.placeName;
        }

        const record = {
          profileId: member.profileId,
          name: member.name,
          lat,
          lng,
          accuracy,
          placeName,
          updatedAt: now
        };
        room.locations.set(member.profileId, record);
        trimRoomLocations(room);

        const lastHistory = room.locationHistory.find((item) => item.profileId === member.profileId);
        const shouldAppendHistory =
          !lastHistory ||
          haversineMeters(lastHistory.lat, lastHistory.lng, lat, lng) >= HISTORY_DEDUP_MIN_METERS ||
          now - lastHistory.recordedAt >= HISTORY_DEDUP_MIN_MS;

        let historyEntry = null;
        if (shouldAppendHistory) {
          historyEntry = {
            id: crypto.randomUUID(),
            profileId: member.profileId,
            name: member.name,
            lat,
            lng,
            accuracy,
            placeName,
            recordedAt: now
          };
          room.locationHistory.unshift(historyEntry);
          trimRoomLocationHistory(room);
        }

        room.updatedAt = now;
        /** @type {Array<Promise<unknown>>} */
        const initialWrites = [];
        if (special) {
          persistState();
          if (store?.upsertLocation) {
            initialWrites.push(Promise.resolve(store.upsertLocation(room.code, record)));
          }
          if (historyEntry && store?.insertLocationHistory) {
            initialWrites.push(
              Promise.resolve(store.insertLocationHistory(room.code, historyEntry))
            );
          }
          if (historyEntry) {
            maybePruneExpiredLocationHistory(room.code, now);
          }
        }

        broadcast(room, {
          type: "locations_updated",
          locations: serializeLocations(room),
          locationHistory: serializeLocationHistory(room),
          updatedBy: {
            profileId: record.profileId,
            name: record.name,
            placeName: record.placeName
          }
        });

        if (!record.placeName && typeof reverseGeocode === "function") {
          const roomCodeSnapshot = room.code;
          const profileIdSnapshot = member.profileId;
          const historyIdSnapshot = historyEntry?.id ?? null;
          Promise.resolve(reverseGeocode(lat, lng))
            .then(async (resolvedRaw) => {
              const resolvedPlace = sanitizePlaceName(resolvedRaw);
              if (!resolvedPlace) return;
              if (initialWrites.length > 0) {
                await Promise.allSettled(initialWrites);
              }
              const liveRoom = rooms.get(roomCodeSnapshot);
              if (!liveRoom) return;

              let changed = false;
              const latest = liveRoom.locations.get(profileIdSnapshot);
              if (
                latest &&
                (latest.updatedAt === now ||
                  (!latest.placeName &&
                    haversineMeters(latest.lat, latest.lng, lat, lng) <
                      REUSE_PLACE_NAME_MAX_METERS))
              ) {
                latest.placeName = resolvedPlace;
                changed = true;
                if (isSpecialCode(roomCodeSnapshot)) {
                  await Promise.resolve(store?.upsertLocation?.(roomCodeSnapshot, latest));
                }
              }

              if (historyIdSnapshot) {
                const targetHistory = liveRoom.locationHistory.find(
                  (item) => item.id === historyIdSnapshot
                );
                if (targetHistory) {
                  targetHistory.placeName = resolvedPlace;
                  changed = true;
                  if (isSpecialCode(roomCodeSnapshot)) {
                    await Promise.resolve(
                      store?.updateLocationHistoryPlaceName?.(
                        roomCodeSnapshot,
                        historyIdSnapshot,
                        resolvedPlace
                      )
                    );
                  }
                }
              }

              if (changed) {
                if (isSpecialCode(roomCodeSnapshot)) persistState();
                broadcast(liveRoom, {
                  type: "locations_updated",
                  locations: serializeLocations(liveRoom),
                  locationHistory: serializeLocationHistory(liveRoom),
                  updatedBy: null
                });
              }
            })
            .catch(() => {
              // Ignore reverse geocoding failures gracefully
            });
        }
        break;
      }
      case "delete_location": {
        const targetId = String(msg.profileId ?? "").trim();
        if (!targetId || targetId !== member.profileId) return;
        room.locations.delete(targetId);
        room.locationHistory = room.locationHistory.filter((item) => item.profileId !== targetId);
        room.updatedAt = Date.now();
        touchPresence(room, member.profileId, member.name, { persist: true });
        if (special) {
          persistState();
          store?.deleteLocation?.(room.code, targetId);
          store?.deleteLocationHistory?.(room.code, targetId);
        }
        broadcast(room, {
          type: "locations_updated",
          locations: serializeLocations(room),
          locationHistory: serializeLocationHistory(room),
          updatedBy: null
        });
        break;
      }
      case "switch_profile": {
        const cleanKey = sanitizeProfileKey(msg.profileKey);
        if (cleanKey.length < 4) {
          safeSend(ws, {
            type: "error",
            code: "INVALID_PROFILE_KEY",
            message: "รหัสส่วนตัวต้องมีตัวอักษรหรือตัวเลขอย่างน้อย 4 ตัว"
          });
          return;
        }
        const newProfileId = deriveProfileId(cleanKey);
        const hasCustomName = msg.hasCustomName !== false;
        const prevProfileId = member.profileId;
        member.profileId = newProfileId;
        const savedStatus = room.statuses.get(newProfileId);
        const savedPresence = room.presence.get(newProfileId);
        if (savedStatus) {
          if (!hasCustomName && savedStatus.name) {
            member.name = savedStatus.name;
          } else if (hasCustomName && savedStatus.name !== member.name) {
            savedStatus.name = member.name;
            if (special) {
              persistState();
              store?.upsertStatus?.(room.code, savedStatus);
            }
          }
        } else if (!hasCustomName && savedPresence?.name) {
          member.name = savedPresence.name;
        }
        if (hasCustomName) {
          const existingLoc = room.locations.get(newProfileId);
          if (existingLoc && existingLoc.name !== member.name) {
            existingLoc.name = member.name;
            if (special) {
              persistState();
              store?.upsertLocation?.(room.code, existingLoc);
            }
          }
          for (const other of room.members.values()) {
            if (other.profileId === newProfileId && other.name !== member.name) {
              other.name = member.name;
            }
          }
        }
        room.updatedAt = Date.now();
        touchPresence(room, newProfileId, member.name, { persist: true });
        if (prevProfileId && prevProfileId !== newProfileId) {
          const prevStillOnline = Array.from(room.members.values()).some(
            (m) => m.profileId === prevProfileId
          );
          if (!prevStillOnline && !room.statuses.has(prevProfileId)) {
            room.presence.delete(prevProfileId);
            if (special) {
              persistState();
              store?.deletePresence?.(room.code, prevProfileId);
            }
          }
        }
        const members = serializeMembers(room);
        const statuses = serializeStatuses(room);
        const presence = serializePresence(room);
        const locations = serializeLocations(room);
        const locationHistory = serializeLocationHistory(room);
        safeSend(ws, {
          type: "profile_switched",
          profileId: newProfileId,
          resolvedName: member.name,
          members,
          statuses,
          presence,
          locations,
          locationHistory
        });
        broadcast(
          room,
          {
            type: "room_state",
            code: room.code,
            destinationId: room.destinationId,
            members,
            statuses,
            presence,
            locations,
            locationHistory
          },
          member.id
        );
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
      default:
        break;
    }
  }

  return {
    handleMessage,
    handleClose: (ws) => leaveCurrentRoom(ws, { explicitLeave: false }),
    getRoomCount: () => rooms.size,
    getRoom: (code) => {
      const r = rooms.get(sanitizeCode(code));
      if (!r) return null;
      return {
        code: r.code,
        destinationId: r.destinationId,
        autoShow: Boolean(r.autoShow),
        members: serializeMembers(r),
        statuses: serializeStatuses(r),
        presence: serializePresence(r),
        locations: serializeLocations(r),
        locationHistory: serializeLocationHistory(r),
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
  const geocoder = createReverseGeocoder();
  const manager = createRoomManager({
    storagePath,
    store,
    reverseGeocode: geocoder.reverseGeocode,
    syncFromStoreIntervalMs: 5_000,
    requirePinForSpecialRoom: true
  });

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
