function isValidCoord(val, min, max) {
  if (val === null || val === undefined || val === "") return false;
  const n = Number(val);
  return Number.isFinite(n) && n >= min && n <= max;
}

const VALID_TINTS = new Set(["gold", "rose", "jade", "lotus", "heart", "star", "moon", "shark"]);

/**
 * Lightweight Supabase PostgREST persistence adapter using native Node fetch (zero dependencies).
 * Supports both modern `sb_secret_...` API keys and legacy JWT `service_role` keys.
 */
export function createSupabaseStore(options = {}) {
  const rawUrl = options.url ?? process.env.SUPABASE_URL ?? "";
  const baseUrl = String(rawUrl).trim().replace(/\/+$/, "").replace(/\/rest\/v1$/i, "");
  const apiKey = String(
    options.key ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
  ).trim();
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (!baseUrl || !apiKey || typeof fetchFn !== "function") {
    return null;
  }

  function buildHeaders(hasBody, extra = {}) {
    const headers = {
      apikey: apiKey,
      ...extra
    };
    if (hasBody) {
      headers["Content-Type"] = "application/json";
    }
    // Legacy Supabase JWT keys (`eyJ...`) require Authorization: Bearer; new `sb_secret_...` keys only need apikey.
    if (apiKey.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  async function request(pathname, init = {}) {
    const hasBody = init.body !== undefined && init.body !== null;
    const res = await fetchFn(`${baseUrl}/rest/v1${pathname}`, {
      ...init,
      headers: buildHeaders(hasBody, init.headers)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Supabase REST ${res.status}: ${detail.slice(0, 200)}`);
    }
    return res;
  }

  return {
    async loadRoom(roomCode, limit = 30) {
      const encodedRoom = encodeURIComponent(roomCode);
      try {
        const [roomRes, lanternsRes] = await Promise.all([
          request(`/sky_rooms?room_code=eq.${encodedRoom}&select=destination_id&limit=1`),
          request(
            `/sky_lanterns?room_code=eq.${encodedRoom}&select=id,text,tint,sender_name,created_at&order=created_at.desc&limit=${Math.max(1, Math.min(limit, 100))}`
          )
        ]);
        const roomRows = await roomRes.json();
        const lanternRows = await lanternsRes.json();

        const destinationId =
          Array.isArray(roomRows) && roomRows[0]?.destination_id
            ? String(roomRows[0].destination_id)
            : null;

        const lanterns = Array.isArray(lanternRows)
          ? lanternRows
              .map((row) => ({
                id: String(row.id ?? ""),
                text: String(row.text ?? ""),
                tint: VALID_TINTS.has(row.tint) ? row.tint : "gold",
                senderName: String(row.sender_name ?? "เพื่อน"),
                createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now()
              }))
              .filter((item) => item.id && item.text)
              .reverse() // oldest -> newest
          : [];

        // Load statuses independently so missing sky_statuses table never breaks room/lanterns loading
        let statuses = [];
        try {
          const statusesRes = await request(
            `/sky_statuses?room_code=eq.${encodedRoom}&select=profile_id,display_name,emoji,status_text,updated_at&order=updated_at.desc&limit=50`
          );
          if (statusesRes.status !== 204) {
            const statusRows = await statusesRes.json();
            if (Array.isArray(statusRows)) {
              statuses = statusRows
                .map((row) => ({
                  profileId: String(row.profile_id ?? "").trim(),
                  name: String(row.display_name ?? "เพื่อน").trim() || "เพื่อน",
                  emoji: String(row.emoji ?? "✨").trim() || "✨",
                  text: String(row.status_text ?? "").trim(),
                  updatedAt: row.updated_at ? Date.parse(row.updated_at) || Date.now() : Date.now()
                }))
                .filter((item) => item.profileId && item.text);
            }
          }
        } catch (statusErr) {
          console.warn(
            "Supabase loadStatuses skipped:",
            statusErr instanceof Error ? statusErr.message : statusErr
          );
        }

        // Load presence independently so missing sky_presence table never breaks room/lanterns/statuses loading
        let presence = [];
        try {
          const presenceRes = await request(
            `/sky_presence?room_code=eq.${encodedRoom}&select=profile_id,display_name,last_seen_at&order=last_seen_at.desc&limit=50`
          );
          if (presenceRes.status !== 204) {
            const presenceRows = await presenceRes.json();
            if (Array.isArray(presenceRows)) {
              presence = presenceRows
                .map((row) => ({
                  profileId: String(row.profile_id ?? "").trim(),
                  name: String(row.display_name ?? "เพื่อน").trim() || "เพื่อน",
                  lastSeenAt: row.last_seen_at ? Date.parse(row.last_seen_at) || Date.now() : Date.now()
                }))
                .filter((item) => item.profileId);
            }
          }
        } catch (presenceErr) {
          console.warn(
            "Supabase loadPresence skipped:",
            presenceErr instanceof Error ? presenceErr.message : presenceErr
          );
        }

        // Load locations independently so missing sky_locations table never breaks room loading
        let locations = [];
        try {
          const locationsRes = await request(
            `/sky_locations?room_code=eq.${encodedRoom}&select=profile_id,display_name,lat,lng,accuracy,place_name,updated_at&order=updated_at.desc&limit=50`
          );
          if (locationsRes.status !== 204) {
            const locationRows = await locationsRes.json();
            if (Array.isArray(locationRows)) {
              locations = locationRows
                .filter((row) => isValidCoord(row?.lat, -90, 90) && isValidCoord(row?.lng, -180, 180))
                .map((row) => ({
                  profileId: String(row.profile_id ?? "").trim(),
                  name: String(row.display_name ?? "เพื่อน").trim() || "เพื่อน",
                  lat: Number(row.lat),
                  lng: Number(row.lng),
                  accuracy:
                    row.accuracy !== null && row.accuracy !== undefined && Number.isFinite(Number(row.accuracy))
                      ? Math.max(0, Math.min(100_000, Number(row.accuracy)))
                      : null,
                  placeName: String(row.place_name ?? "").trim().slice(0, 64),
                  updatedAt: row.updated_at ? Date.parse(row.updated_at) || Date.now() : Date.now()
                }))
                .filter((item) => item.profileId);
            }
          }
        } catch (locationErr) {
          console.warn(
            "Supabase loadLocations skipped:",
            locationErr instanceof Error ? locationErr.message : locationErr
          );
        }

        // Load location history independently so missing sky_location_history table never breaks room loading
        let locationHistory = [];
        try {
          const historyRes = await request(
            `/sky_location_history?room_code=eq.${encodedRoom}&select=id,profile_id,display_name,lat,lng,accuracy,place_name,recorded_at&order=recorded_at.desc&limit=1000`
          );
          if (historyRes.status !== 204) {
            const historyRows = await historyRes.json();
            if (Array.isArray(historyRows)) {
              locationHistory = historyRows
                .filter((row) => isValidCoord(row?.lat, -90, 90) && isValidCoord(row?.lng, -180, 180))
                .map((row) => ({
                  id: String(row.id ?? "").trim(),
                  profileId: String(row.profile_id ?? "").trim(),
                  name: String(row.display_name ?? "เพื่อน").trim() || "เพื่อน",
                  lat: Number(row.lat),
                  lng: Number(row.lng),
                  accuracy:
                    row.accuracy !== null && row.accuracy !== undefined && Number.isFinite(Number(row.accuracy))
                      ? Math.max(0, Math.min(100_000, Number(row.accuracy)))
                      : null,
                  placeName: String(row.place_name ?? "").trim().slice(0, 64),
                  recordedAt: row.recorded_at ? Date.parse(row.recorded_at) || Date.now() : Date.now()
                }))
                .filter((item) => item.id && item.profileId);
            }
          }
        } catch (historyErr) {
          console.warn(
            "Supabase loadLocationHistory skipped:",
            historyErr instanceof Error ? historyErr.message : historyErr
          );
        }

        return { destinationId, lanterns, statuses, presence, locations, locationHistory };
      } catch (err) {
        console.warn("Supabase loadRoom failed:", err instanceof Error ? err.message : err);
        return null;
      }
    },

    async saveDestination(roomCode, destinationId) {
      try {
        await request("/sky_rooms?on_conflict=room_code", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            room_code: roomCode,
            destination_id: destinationId,
            updated_at: new Date().toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase saveDestination failed:", err instanceof Error ? err.message : err);
      }
    },

    async insertLantern(roomCode, lantern) {
      try {
        await request("/sky_lanterns", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            id: lantern.id,
            room_code: roomCode,
            text: lantern.text,
            tint: lantern.tint,
            sender_name: lantern.senderName,
            created_at: new Date(lantern.createdAt).toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase insertLantern failed:", err instanceof Error ? err.message : err);
      }
    },

    async upsertLanterns(roomCode, lanterns) {
      if (!Array.isArray(lanterns) || lanterns.length === 0) return;
      try {
        await request("/sky_lanterns?on_conflict=id", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
          body: JSON.stringify(
            lanterns.map((lantern) => ({
              id: lantern.id,
              room_code: roomCode,
              text: lantern.text,
              tint: lantern.tint,
              sender_name: lantern.senderName,
              created_at: new Date(lantern.createdAt).toISOString()
            }))
          )
        });
      } catch (err) {
        console.warn("Supabase upsertLanterns failed:", err instanceof Error ? err.message : err);
      }
    },

    async deleteLantern(roomCode, id) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedId = encodeURIComponent(id);
      try {
        await request(`/sky_lanterns?room_code=eq.${encodedRoom}&id=eq.${encodedId}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } catch (err) {
        console.warn("Supabase deleteLantern failed:", err instanceof Error ? err.message : err);
      }
    },

    async clearLanterns(roomCode) {
      const encodedRoom = encodeURIComponent(roomCode);
      try {
        await request(`/sky_lanterns?room_code=eq.${encodedRoom}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } catch (err) {
        console.warn("Supabase clearLanterns failed:", err instanceof Error ? err.message : err);
      }
    },

    async upsertStatus(roomCode, status) {
      try {
        await request("/sky_statuses?on_conflict=room_code,profile_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            room_code: roomCode,
            profile_id: status.profileId,
            display_name: status.name,
            emoji: status.emoji,
            status_text: status.text,
            updated_at: new Date(status.updatedAt).toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase upsertStatus failed:", err instanceof Error ? err.message : err);
      }
    },

    async deleteStatus(roomCode, profileId) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedProfileId = encodeURIComponent(profileId);
      try {
        await request(`/sky_statuses?room_code=eq.${encodedRoom}&profile_id=eq.${encodedProfileId}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } catch (err) {
        console.warn("Supabase deleteStatus failed:", err instanceof Error ? err.message : err);
      }
    },

    async upsertPresence(roomCode, presence) {
      try {
        await request("/sky_presence?on_conflict=room_code,profile_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            room_code: roomCode,
            profile_id: presence.profileId,
            display_name: presence.name,
            last_seen_at: new Date(presence.lastSeenAt).toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase upsertPresence failed:", err instanceof Error ? err.message : err);
      }
    },

    async deletePresence(roomCode, profileId) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedProfileId = encodeURIComponent(profileId);
      try {
        await request(`/sky_presence?room_code=eq.${encodedRoom}&profile_id=eq.${encodedProfileId}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } catch (err) {
        console.warn("Supabase deletePresence failed:", err instanceof Error ? err.message : err);
      }
    },

    async upsertLocation(roomCode, location) {
      try {
        await request("/sky_locations?on_conflict=room_code,profile_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            room_code: roomCode,
            profile_id: location.profileId,
            display_name: location.name,
            lat: location.lat,
            lng: location.lng,
            accuracy: location.accuracy ?? null,
            place_name: location.placeName ?? "",
            updated_at: new Date(location.updatedAt).toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase upsertLocation failed:", err instanceof Error ? err.message : err);
      }
    },

    async deleteLocation(roomCode, profileId) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedProfileId = encodeURIComponent(profileId);
      try {
        await request(`/sky_locations?room_code=eq.${encodedRoom}&profile_id=eq.${encodedProfileId}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } catch (err) {
        console.warn("Supabase deleteLocation failed:", err instanceof Error ? err.message : err);
      }
    },

    async insertLocationHistory(roomCode, entry) {
      try {
        await request("/sky_location_history", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            id: entry.id,
            room_code: roomCode,
            profile_id: entry.profileId,
            display_name: entry.name,
            lat: entry.lat,
            lng: entry.lng,
            accuracy: entry.accuracy ?? null,
            place_name: entry.placeName ?? "",
            recorded_at: new Date(entry.recordedAt).toISOString()
          })
        });
      } catch (err) {
        console.warn("Supabase insertLocationHistory failed:", err instanceof Error ? err.message : err);
      }
    },

    async updateLocationHistoryPlaceName(roomCode, id, placeName) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedId = encodeURIComponent(id);
      try {
        await request(`/sky_location_history?room_code=eq.${encodedRoom}&id=eq.${encodedId}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            place_name: String(placeName ?? "").trim().slice(0, 64)
          })
        });
      } catch (err) {
        console.warn(
          "Supabase updateLocationHistoryPlaceName failed:",
          err instanceof Error ? err.message : err
        );
      }
    },

    async deleteLocationHistory(roomCode, profileId) {
      const encodedRoom = encodeURIComponent(roomCode);
      const encodedProfileId = encodeURIComponent(profileId);
      try {
        await request(
          `/sky_location_history?room_code=eq.${encodedRoom}&profile_id=eq.${encodedProfileId}`,
          {
            method: "DELETE",
            headers: { Prefer: "return=minimal" }
          }
        );
      } catch (err) {
        console.warn("Supabase deleteLocationHistory failed:", err instanceof Error ? err.message : err);
      }
    },

    async pruneOldLocationHistory(roomCode, olderThanMs) {
      if (!Number.isFinite(olderThanMs)) return;
      const encodedRoom = encodeURIComponent(roomCode);
      const cutoffIso = encodeURIComponent(new Date(olderThanMs).toISOString());
      try {
        await request(
          `/sky_location_history?room_code=eq.${encodedRoom}&recorded_at=lt.${cutoffIso}`,
          {
            method: "DELETE",
            headers: { Prefer: "return=minimal" }
          }
        );
      } catch (err) {
        console.warn(
          "Supabase pruneOldLocationHistory failed:",
          err instanceof Error ? err.message : err
        );
      }
    }
  };
}
