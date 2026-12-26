import { describe, expect, it, vi } from "vitest";
// @ts-expect-error ESM server helper without separate .d.ts
import { createSupabaseStore } from "../server/supabaseStore.mjs";

describe("Supabase persistence store", () => {
  it("returns null when URL or key is missing", () => {
    expect(createSupabaseStore({ url: "", key: "" })).toBeNull();
    expect(createSupabaseStore({ url: "https://demo.supabase.co", key: "" })).toBeNull();
  });

  it("uses apikey only for modern sb_secret_ keys and adds Bearer for legacy JWT keys", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const modern = createSupabaseStore({
      url: "https://demo.supabase.co/rest/v1/",
      key: "sb_secret_test_123",
      fetchImpl: fetchMock
    });
    await modern.saveDestination("VIP999", "paris");
    const modernHeaders = calls[0].init.headers as Record<string, string>;
    expect(modernHeaders.apikey).toBe("sb_secret_test_123");
    expect(modernHeaders["Content-Type"]).toBe("application/json");
    expect(modernHeaders.Authorization).toBeUndefined();
    expect(calls[0].url).toBe("https://demo.supabase.co/rest/v1/sky_rooms?on_conflict=room_code");

    const legacy = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "eyJtest.legacy.jwt",
      fetchImpl: fetchMock
    });
    await legacy.saveDestination("VIP999", "fuji");
    const legacyHeaders = calls[1].init.headers as Record<string, string>;
    expect(legacyHeaders.apikey).toBe("eyJtest.legacy.jwt");
    expect(legacyHeaders.Authorization).toBe("Bearer eyJtest.legacy.jwt");
  });

  it("loads room & reverses lanterns to oldest-first and persists CRUD mutations", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "dubai" }]), { status: 200 });
      }
      if (url.includes("/sky_lanterns?")) {
        return new Response(
          JSON.stringify([
            {
              id: "22222222-2222-2222-2222-222222222222",
              text: "ล่าสุด",
              tint: "jade",
              sender_name: "B",
              created_at: "2026-12-22T15:05:00.000Z"
            },
            {
              id: "11111111-1111-1111-1111-111111111111",
              text: "แรกสุด",
              tint: "rose",
              sender_name: "A",
              created_at: "2026-12-22T15:00:00.000Z"
            }
          ]),
          { status: 200 }
        );
      }
      return new Response(null, { status: 204 });
    });

    const store = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: fetchMock
    });

    const loaded = await store.loadRoom("VIP999", 30);
    expect(loaded.destinationId).toBe("dubai");
    expect(loaded.lanterns.map((l: { text: string }) => l.text)).toEqual(["แรกสุด", "ล่าสุด"]);

    // Preserves shark tint when loading from Supabase
    const sharkFetch = vi.fn(async (url: string) => {
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "rayong" }]), { status: 200 });
      }
      return new Response(
        JSON.stringify([
          {
            id: "44444444-4444-4444-4444-444444444444",
            text: "ฉลามน่ารัก",
            tint: "shark",
            sender_name: "Fin",
            created_at: "2026-12-22T16:00:00.000Z"
          }
        ]),
        { status: 200 }
      );
    });
    const sharkStore = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: sharkFetch
    });
    const sharkLoaded = await sharkStore.loadRoom("VIP999", 30);
    expect(sharkLoaded.lanterns[0].tint).toBe("shark");

    await store.insertLantern("VIP999", {
      id: "33333333-3333-3333-3333-333333333333",
      text: "hello",
      tint: "gold",
      senderName: "A",
      createdAt: 1797954000000
    });
    await store.deleteLantern("VIP999", "33333333-3333-3333-3333-333333333333");
    await store.clearLanterns("VIP999");

    const deleteCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");
    expect(deleteCalls).toHaveLength(2);
    for (const [, init] of deleteCalls) {
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    }
  });

  it("loads sky_statuses cleanly, ignores missing table errors, and supports upsert/delete status", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "rayong" }]), { status: 200 });
      }
      if (url.includes("/sky_lanterns?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/sky_statuses?") && (!init.method || init.method === "GET")) {
        return new Response(
          JSON.stringify([
            {
              profile_id: "abc123",
              display_name: "มิน",
              emoji: "🏠",
              status_text: "ถึงบ้านแล้ว",
              updated_at: "2026-12-26T04:00:00.000Z"
            }
          ]),
          { status: 200 }
        );
      }
      return new Response(null, { status: 204 });
    });

    const store = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: fetchMock
    });

    const loaded = await store.loadRoom("VIP999", 30);
    expect(loaded.statuses).toEqual([
      {
        profileId: "abc123",
        name: "มิน",
        emoji: "🏠",
        text: "ถึงบ้านแล้ว",
        updatedAt: Date.parse("2026-12-26T04:00:00.000Z")
      }
    ]);

    await store.upsertStatus("VIP999", {
      profileId: "abc123",
      name: "มิน",
      emoji: "🌊",
      text: "ออกไปดูทะเล",
      updatedAt: 1798257600000
    });
    const upsertCall = calls.find((c) => c.init.method === "POST" && c.url.includes("/sky_statuses"));
    expect(upsertCall?.url).toBe(
      "https://demo.supabase.co/rest/v1/sky_statuses?on_conflict=room_code,profile_id"
    );
    expect((upsertCall?.init.headers as Record<string, string>).Prefer).toBe(
      "resolution=merge-duplicates,return=minimal"
    );

    await store.deleteStatus("VIP999", "abc123");
    const delCall = calls.find((c) => c.init.method === "DELETE" && c.url.includes("/sky_statuses"));
    expect(delCall?.url).toBe(
      "https://demo.supabase.co/rest/v1/sky_statuses?room_code=eq.VIP999&profile_id=eq.abc123"
    );
    expect((delCall?.init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();

    // Missing table (404) on sky_statuses must not break loadRoom
    const missingTableFetch = vi.fn(async (url: string) => {
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "fuji" }]), { status: 200 });
      }
      if (url.includes("/sky_lanterns?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    });
    const fallbackStore = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: missingTableFetch
    });
    const fallbackLoaded = await fallbackStore.loadRoom("VIP999", 30);
    expect(fallbackLoaded.destinationId).toBe("fuji");
    expect(fallbackLoaded.statuses).toEqual([]);
    expect(fallbackLoaded.presence).toEqual([]);
  });

  it("loads sky_presence cleanly, ignores missing table errors, and supports upsertPresence", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "rayong" }]), { status: 200 });
      }
      if (url.includes("/sky_lanterns?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/sky_statuses?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/sky_presence?") && (!init.method || init.method === "GET")) {
        return new Response(
          JSON.stringify([
            {
              profile_id: "pid-1",
              display_name: "ฟ้า",
              last_seen_at: "2026-12-26T07:30:00.000Z"
            }
          ]),
          { status: 200 }
        );
      }
      return new Response(null, { status: 204 });
    });

    const store = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: fetchMock
    });

    const loaded = await store.loadRoom("VIP999", 30);
    expect(loaded.presence).toEqual([
      {
        profileId: "pid-1",
        name: "ฟ้า",
        lastSeenAt: Date.parse("2026-12-26T07:30:00.000Z")
      }
    ]);

    await store.upsertPresence("VIP999", {
      profileId: "pid-1",
      name: "ฟ้า",
      lastSeenAt: Date.parse("2026-12-26T08:00:00.000Z")
    });
    const upsertCall = calls.find((c) => c.init.method === "POST" && c.url.includes("/sky_presence"));
    expect(upsertCall?.url).toBe(
      "https://demo.supabase.co/rest/v1/sky_presence?on_conflict=room_code,profile_id"
    );
    expect((upsertCall?.init.headers as Record<string, string>).Prefer).toBe(
      "resolution=merge-duplicates,return=minimal"
    );
    expect(JSON.parse(String(upsertCall?.init.body))).toEqual({
      room_code: "VIP999",
      profile_id: "pid-1",
      display_name: "ฟ้า",
      last_seen_at: "2026-12-26T08:00:00.000Z"
    });

    await store.deletePresence("VIP999", "pid-1");
    const delCall = calls.find((c) => c.init.method === "DELETE" && c.url.includes("/sky_presence"));
    expect(delCall?.url).toBe(
      "https://demo.supabase.co/rest/v1/sky_presence?room_code=eq.VIP999&profile_id=eq.pid-1"
    );
    expect((delCall?.init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();

    // Missing table (404) on sky_presence must not break loadRoom
    const missingTableFetch = vi.fn(async (url: string) => {
      if (url.includes("/sky_rooms?")) {
        return new Response(JSON.stringify([{ destination_id: "paris" }]), { status: 200 });
      }
      if (url.includes("/sky_lanterns?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/sky_statuses?")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    });
    const fallbackStore = createSupabaseStore({
      url: "https://demo.supabase.co",
      key: "sb_secret_demo",
      fetchImpl: missingTableFetch
    });
    const fallbackLoaded = await fallbackStore.loadRoom("VIP999", 30);
    expect(fallbackLoaded.destinationId).toBe("paris");
    expect(fallbackLoaded.presence).toEqual([]);
  });
});
