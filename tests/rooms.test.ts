import { describe, expect, it } from "vitest";
// @ts-expect-error ESM server helper without separate .d.ts
import { createRoomManager } from "../server/rooms.mjs";

function makeFakeSocket() {
  const sent: Record<string, unknown>[] = [];
  return {
    readyState: 1,
    sent,
    send(raw: string) {
      sent.push(JSON.parse(raw));
    }
  };
}

describe("Watch Together room manager", () => {
  it("opens the env-configured special room automatically and persists wish lanterns", () => {
    const manager = createRoomManager({ specialRoomCode: "VIP999", cleanupGraceMs: 0 });
    const first = makeFakeSocket();
    const second = makeFakeSocket();

    // First member joins the special room directly without creating it first
    manager.handleMessage(first, JSON.stringify({
      type: "join_room",
      code: "vip999",
      name: "Host",
      destinationId: "fuji"
    }));
    expect(first.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "VIP999",
      destinationId: "fuji",
      isSpecial: true,
      lanterns: []
    });

    // First member leaves a wish lantern and disconnects
    manager.handleMessage(first, JSON.stringify({
      type: "send_lantern",
      text: "รอมาดูพลุด้วยกันนะ",
      tint: "rose"
    }));
    const savedReply = first.sent.at(-1);
    expect(savedReply?.type).toBe("lantern_saved");
    const lanternId = (savedReply?.lantern as { id: string }).id;
    expect(lanternId).toBeTruthy();

    manager.handleClose(first);
    // Special room remains alive even with 0 members
    expect(manager.getRoomCount()).toBe(1);
    expect(manager.getRoom("VIP999")?.lanterns).toHaveLength(1);

    // Second member joins later and receives saved lantern immediately
    manager.handleMessage(second, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Guest",
      destinationId: "rayong"
    }));
    const secondJoin = second.sent.at(-1);
    expect(secondJoin).toMatchObject({
      type: "room_joined",
      code: "VIP999",
      destinationId: "fuji",
      isSpecial: true
    });
    expect(secondJoin?.lanterns as unknown[]).toHaveLength(1);
    expect((secondJoin?.lanterns as { text: string; senderName: string; tint: string }[])[0]).toMatchObject({
      text: "รอมาดูพลุด้วยกันนะ",
      senderName: "Host",
      tint: "rose"
    });

    // Rename member updates room_state
    manager.handleMessage(second, JSON.stringify({ type: "update_name", name: "Guest2" }));
    expect(second.sent.at(-1)).toMatchObject({
      type: "room_state",
      members: [{ name: "Guest2" }]
    });

    // Delete lantern broadcasts updated list
    manager.handleMessage(second, JSON.stringify({ type: "delete_lantern", id: lanternId }));
    expect(second.sent.at(-1)).toMatchObject({
      type: "lanterns_updated",
      lanterns: []
    });
    expect(manager.getRoom("VIP999")?.lanterns).toHaveLength(0);
  });

  it("generates random codes for normal rooms, broadcasts events, and cleans up when empty", () => {
    const manager = createRoomManager({ specialRoomCode: "VIP999", cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();

    // Host creates random room
    manager.handleMessage(host, JSON.stringify({
      type: "create_room",
      name: "มิน",
      destinationId: "fuji"
    }));

    const createdMsg = host.sent.at(-1);
    expect(createdMsg?.type).toBe("room_joined");
    expect(createdMsg?.isSpecial).toBe(false);
    const code = createdMsg?.code as string;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(code).not.toBe("VIP999");
    expect(manager.getRoomCount()).toBe(1);

    // Guest joins unknown non-special code -> error
    manager.handleMessage(guest, JSON.stringify({ type: "join_room", code: "BAD999", name: "บอล" }));
    expect(guest.sent.at(-1)?.type).toBe("error");

    // Guest joins valid random room
    manager.handleMessage(guest, JSON.stringify({ type: "join_room", code, name: "บอล" }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "room_joined",
      destinationId: "fuji",
      isSpecial: false
    });
    expect(host.sent.at(-1)?.type).toBe("room_state");
    expect((host.sent.at(-1)?.members as unknown[]).length).toBe(2);

    // Switch destination broadcasts to peer only
    manager.handleMessage(host, JSON.stringify({ type: "switch_destination", destinationId: "paris" }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "destination_changed",
      destinationId: "paris",
      byName: "มิน"
    });

    // Firework broadcast clamps coordinates
    manager.handleMessage(guest, JSON.stringify({
      type: "launch_firework",
      xNorm: 1.5,
      yNorm: -0.2,
      shape: "kamuro",
      paletteId: "gold"
    }));
    expect(host.sent.at(-1)).toMatchObject({
      type: "firework",
      xNorm: 0.96,
      yNorm: 0.08,
      shape: "kamuro",
      senderName: "บอล"
    });

    // Normal room lanterns are ephemeral (not stored)
    manager.handleMessage(host, JSON.stringify({ type: "send_lantern", text: "สวัสดี", tint: "gold" }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "lantern",
      text: "สวัสดี",
      tint: "gold",
      senderName: "มิน"
    });
    expect(manager.getRoom(code)?.lanterns).toHaveLength(0);

    // Both leave -> normal room cleaned up
    manager.handleClose(host);
    expect(manager.getRoom(code)?.members).toHaveLength(1);
    manager.handleClose(guest);
    expect(manager.getRoomCount()).toBe(0);
  });

  it("hydrates special room lanterns from async store and writes through mutations", async () => {
    const saved: Record<string, unknown>[] = [];
    const deleted: string[] = [];
    let cleared = false;

    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "paris",
          lanterns: [
            {
              id: "11111111-1111-1111-1111-111111111111",
              text: "จากฐานข้อมูล",
              tint: "gold",
              senderName: "Host",
              createdAt: 1797950000000
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern(_code: string, lantern: Record<string, unknown>) {
        saved.push(lantern);
      },
      async upsertLanterns() {},
      async deleteLantern(_code: string, id: string) {
        deleted.push(id);
      },
      async clearLanterns() {
        cleared = true;
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "VIP999",
      store: mockStore,
      cleanupGraceMs: 0
    });
    const client = makeFakeSocket();

    // Wait for async hydration to finish when joining
    manager.handleMessage(client, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Guest",
      destinationId: "rayong"
    }));
    await new Promise((r) => setTimeout(r, 20));

    expect(client.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "VIP999",
      destinationId: "paris",
      isSpecial: true,
      hasCloudStore: true,
      lanterns: [{ text: "จากฐานข้อมูล", senderName: "Host" }]
    });

    manager.handleMessage(client, JSON.stringify({
      type: "send_lantern",
      text: "บันทึกใหม่",
      tint: "jade"
    }));
    expect(saved).toHaveLength(1);
    const newId = saved[0].id as string;

    manager.handleMessage(client, JSON.stringify({ type: "delete_lantern", id: newId }));
    expect(deleted).toEqual([newId]);

    manager.handleMessage(client, JSON.stringify({ type: "clear_lanterns" }));
    expect(cleared).toBe(true);
  });

  it("syncs new Thai destinations, auto-show, countdown, text fireworks, and choreography", () => {
    const manager = createRoomManager({ cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();
    const lateJoiner = makeFakeSocket();

    manager.handleMessage(host, JSON.stringify({
      type: "create_room",
      name: "Host",
      destinationId: "bangkok"
    }));
    const code = (host.sent.at(-1) as { code: string; destinationId: string }).code;
    expect(host.sent.at(-1)).toMatchObject({
      type: "room_joined",
      destinationId: "bangkok",
      autoShow: false
    });

    manager.handleMessage(guest, JSON.stringify({
      type: "join_room",
      code,
      name: "Guest"
    }));

    // Switch destination to chiangmai
    manager.handleMessage(host, JSON.stringify({
      type: "switch_destination",
      destinationId: "chiangmai"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "destination_changed",
      destinationId: "chiangmai",
      byName: "Host"
    });

    // Toggle auto-show broadcasts and persists on room for late joiners
    manager.handleMessage(host, JSON.stringify({ type: "toggle_auto_show", enabled: true }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "auto_show_changed",
      enabled: true,
      byName: "Host"
    });

    manager.handleMessage(lateJoiner, JSON.stringify({
      type: "join_room",
      code,
      name: "Late"
    }));
    expect(lateJoiner.sent.at(-1)).toMatchObject({
      type: "room_joined",
      destinationId: "chiangmai",
      autoShow: true
    });

    // Start countdown clamps seconds to 3..10
    manager.handleMessage(host, JSON.stringify({
      type: "start_countdown",
      seconds: 25,
      paletteId: "gold"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "countdown",
      seconds: 10,
      paletteId: "gold",
      senderName: "Host"
    });

    manager.handleMessage(host, JSON.stringify({
      type: "start_countdown",
      seconds: 1,
      paletteId: "rose"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "countdown",
      seconds: 3,
      paletteId: "rose"
    });

    // Text firework ignores empty and clamps length to 8
    const prevGuestCount = guest.sent.length;
    manager.handleMessage(host, JSON.stringify({ type: "launch_text_firework", text: "   " }));
    expect(guest.sent.length).toBe(prevGuestCount);

    manager.handleMessage(host, JSON.stringify({
      type: "launch_text_firework",
      text: "ABCDEFGHIJ",
      xNorm: 0.99,
      yNorm: 0.02,
      paletteId: "emerald"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "text_firework",
      text: "ABCDEFGH",
      xNorm: 0.84,
      yNorm: 0.14,
      paletteId: "emerald",
      senderName: "Host"
    });

    // Choreography validates presets
    manager.handleMessage(host, JSON.stringify({
      type: "launch_choreography",
      preset: "hanabi",
      paletteId: "mix"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "choreography",
      preset: "hanabi",
      paletteId: "mix",
      senderName: "Host"
    });

    manager.handleMessage(host, JSON.stringify({
      type: "launch_choreography",
      preset: "unknown-preset",
      paletteId: "rose"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "choreography",
      preset: "romantic",
      paletteId: "rose"
    });
  });

  it("accepts new destinations (iceland and taipei)", () => {
    const manager = createRoomManager({ cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();

    manager.handleMessage(host, JSON.stringify({
      type: "create_room",
      name: "Alice",
      destinationId: "iceland"
    }));
    const code = host.sent.at(-1)?.code as string;
    expect(host.sent.at(-1)).toMatchObject({ destinationId: "iceland" });

    manager.handleMessage(guest, JSON.stringify({
      type: "join_room",
      code,
      name: "Bob"
    }));

    // Switching to new landmark accepted
    manager.handleMessage(host, JSON.stringify({
      type: "switch_destination",
      destinationId: "taipei"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "destination_changed",
      destinationId: "taipei",
      byName: "Alice"
    });
  });

  it("supports shark lantern tint, shark choreography preset, and shark reactions", () => {
    const manager = createRoomManager({ specialRoomCode: "SHARK1", cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();

    manager.handleMessage(host, JSON.stringify({
      type: "join_room",
      code: "SHARK1",
      name: "Fin",
      destinationId: "rayong"
    }));
    manager.handleMessage(guest, JSON.stringify({
      type: "join_room",
      code: "SHARK1",
      name: "Bubbles",
      destinationId: "rayong"
    }));

    // Shark wish lantern tint preserved
    manager.handleMessage(host, JSON.stringify({
      type: "send_lantern",
      text: "ง่ำๆ ฉลามชอบพลุ",
      tint: "shark"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "lantern",
      tint: "shark",
      text: "ง่ำๆ ฉลามชอบพลุ"
    });

    // Shark choreography preset accepted
    manager.handleMessage(host, JSON.stringify({
      type: "launch_choreography",
      preset: "shark",
      paletteId: "sapphire"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "choreography",
      preset: "shark",
      paletteId: "sapphire"
    });

    // Shark reaction string (>8 chars) preserved
    manager.handleMessage(host, JSON.stringify({
      type: "send_reaction",
      emoji: "shark:heart",
      xNorm: 0.45
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "reaction",
      emoji: "shark:heart",
      xNorm: 0.45
    });

    // New lantern designs (lotus, heart, star, moon) are preserved; unknown tint falls back to gold
    for (const tint of ["lotus", "heart", "star", "moon"]) {
      manager.handleMessage(host, JSON.stringify({
        type: "send_lantern",
        text: `ทดสอบ ${tint}`,
        tint
      }));
      expect(guest.sent.at(-1)).toMatchObject({
        type: "lantern",
        tint,
        text: `ทดสอบ ${tint}`
      });
    }

    manager.handleMessage(host, JSON.stringify({
      type: "send_lantern",
      text: "ทดสอบ fallback",
      tint: "unknown-shape"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "lantern",
      tint: "gold",
      text: "ทดสอบ fallback"
    });
  });

  it("deduplicates special-room members by clientId, closes replaced socket with 4000, and avoids duplicate join toast", () => {
    const manager = createRoomManager({ specialRoomCode: "VIP999", cleanupGraceMs: 0 });
    const closedCodes: number[] = [];
    const firstSock = {
      readyState: 1,
      sent: [] as Record<string, unknown>[],
      send(raw: string) {
        this.sent.push(JSON.parse(raw));
      },
      close(code?: number) {
        this.readyState = 3;
        closedCodes.push(code ?? 1000);
      }
    };
    const peerSock = makeFakeSocket();
    const secondSock = makeFakeSocket();

    manager.handleMessage(firstSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: "client-alice"
    }));
    manager.handleMessage(peerSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Bob",
      clientId: "client-bob"
    }));
    expect(manager.getRoom("VIP999")?.members).toHaveLength(2);

    // Same clientId reconnects on a new socket before old socket closes
    manager.handleMessage(secondSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: "client-alice"
    }));

    expect(closedCodes).toEqual([4000]);
    expect(manager.getRoom("VIP999")?.members).toHaveLength(2);
    const peerUpdate = peerSock.sent.at(-1);
    expect(peerUpdate?.type).toBe("room_state");
    expect(peerUpdate?.joinedName).toBeUndefined();
    expect((peerUpdate?.members as unknown[])).toHaveLength(2);
  });

  it("does not add a closed socket after async hydration finishes and retries failed hydration", async () => {
    let calls = 0;
    const mockStore = {
      async loadRoom() {
        calls++;
        await new Promise((r) => setTimeout(r, 15));
        if (calls === 1) return null; // transient failure
        return {
          destinationId: "fuji",
          lanterns: [
            {
              id: "aaaa1111-1111-1111-1111-111111111111",
              text: "retry ok",
              tint: "shark",
              senderName: "Alice",
              createdAt: 1797950000000
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {}
    };

    const manager = createRoomManager({
      specialRoomCode: "VIP999",
      store: mockStore,
      cleanupGraceMs: 0
    });

    const ghostSock = makeFakeSocket();
    manager.handleMessage(ghostSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Ghost",
      clientId: "client-ghost"
    }));
    // Close before hydration finishes
    ghostSock.readyState = 3;
    await new Promise((r) => setTimeout(r, 35));

    expect(manager.getRoom("VIP999")?.members ?? []).toHaveLength(0);
    expect(ghostSock.sent).toHaveLength(0);

    // Next join retries hydration because first call returned null
    const realSock = makeFakeSocket();
    manager.handleMessage(realSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Real",
      clientId: "client-real"
    }));
    await new Promise((r) => setTimeout(r, 35));

    expect(calls).toBeGreaterThanOrEqual(2);
    expect(realSock.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "VIP999",
      destinationId: "fuji",
      isSpecial: true,
      lanterns: [{ text: "retry ok", tint: "shark" }]
    });
  });

  it("treats duplicate join_room on the exact same live socket as idempotent and prunes dead sockets", () => {
    const manager = createRoomManager({ specialRoomCode: "VIP999", cleanupGraceMs: 0 });
    const sock1 = makeFakeSocket();
    const deadSock = makeFakeSocket();

    manager.handleMessage(sock1, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: "c1"
    }));
    const firstId = (sock1.sent.at(-1) as { memberId: string }).memberId;

    // Duplicate join on the same socket keeps memberId and member count = 1
    manager.handleMessage(sock1, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: "c1"
    }));
    expect(sock1.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "VIP999",
      memberId: firstId,
      created: false
    });
    expect(manager.getRoom("VIP999")?.members).toHaveLength(1);

    // Add a second member whose socket dies silently (readyState = 3)
    manager.handleMessage(deadSock, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "DeadPeer",
      clientId: "c2"
    }));
    expect(manager.getRoom("VIP999")?.members).toHaveLength(2);
    deadSock.readyState = 3;

    // Next join/leave prunes the dead socket
    manager.handleMessage(sock1, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "Alice",
      clientId: "c1"
    }));
    expect(manager.getRoom("VIP999")?.members).toHaveLength(1);
    expect(manager.getRoom("VIP999")?.members[0].name).toBe("Alice");
  });

  it("persists statuses by deterministic profileId across devices, renames, and switch_profile", async () => {
    const upserted: Record<string, unknown>[] = [];
    const deleted: string[] = [];

    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [
            {
              profileId: "existing-profile-check",
              name: "SavedFriend",
              emoji: "🌊",
              text: "ออกไปดูทะเล",
              updatedAt: 1797950000000
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus(_code: string, status: Record<string, unknown>) {
        upserted.push({ ...status });
      },
      async deleteStatus(_code: string, profileId: string) {
        deleted.push(profileId);
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "VIP999",
      store: mockStore,
      cleanupGraceMs: 0
    });

    // Device 1 (phone) joins with PIN "MIN99"
    const phone = makeFakeSocket();
    manager.handleMessage(phone, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "มิน",
      clientId: "phone-1",
      profileKey: "min99",
      hasCustomName: true
    }));
    await new Promise((r) => setTimeout(r, 20));

    const phoneJoin = phone.sent.at(-1) as {
      type: string;
      profileId: string;
      statuses: Array<{ profileId: string; name: string; text: string }>;
    };
    expect(phoneJoin.type).toBe("room_joined");
    expect(phoneJoin.profileId).toBeTruthy();
    // Never leaks raw profileKey
    expect(JSON.stringify(phoneJoin)).not.toContain("MIN99");
    expect(JSON.stringify(phoneJoin)).not.toContain("min99");
    // Hydrated status from mockStore is present
    expect(phoneJoin.statuses.some((s) => s.text === "ออกไปดูทะเล")).toBe(true);

    // Phone sets status
    manager.handleMessage(phone, JSON.stringify({
      type: "update_status",
      emoji: "🏠",
      text: "ถึงบ้านแล้ว"
    }));
    const statusBroadcast = phone.sent.at(-1) as {
      type: string;
      statuses: Array<{ profileId: string; name: string; emoji: string; text: string; online: boolean }>;
      updatedBy: { profileId: string; name: string; emoji: string; text: string };
    };
    expect(statusBroadcast.type).toBe("statuses_updated");
    expect(statusBroadcast.updatedBy).toMatchObject({
      profileId: phoneJoin.profileId,
      name: "มิน",
      emoji: "🏠",
      text: "ถึงบ้านแล้ว"
    });
    expect(upserted.at(-1)).toMatchObject({
      profileId: phoneJoin.profileId,
      name: "มิน",
      emoji: "🏠",
      text: "ถึงบ้านแล้ว"
    });

    // Rename preserves exact same profileId and updates existing status record
    manager.handleMessage(phone, JSON.stringify({ type: "update_name", name: "มินเอง" }));
    const renamedState = phone.sent.at(-1) as {
      statuses: Array<{ profileId: string; name: string; text: string }>;
    };
    const minEntries = renamedState.statuses.filter((s) => s.profileId === phoneJoin.profileId);
    expect(minEntries).toHaveLength(1);
    expect(minEntries[0].name).toBe("มินเอง");
    expect(minEntries[0].text).toBe("ถึงบ้านแล้ว");

    // Phone disconnects; special room retains saved status offline
    manager.handleClose(phone);
    const offlineStatuses = manager.getRoom("VIP999")?.statuses ?? [];
    const offlineMin = offlineStatuses.find((s: { profileId: string }) => s.profileId === phoneJoin.profileId);
    expect(offlineMin).toMatchObject({ name: "มินเอง", text: "ถึงบ้านแล้ว", online: false });

    // Device 2 (laptop) joins with same PIN and no custom name -> resolves same profileId & saved name
    const laptop = makeFakeSocket();
    manager.handleMessage(laptop, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "เพื่อน",
      clientId: "laptop-1",
      profileKey: "MIN99",
      hasCustomName: false
    }));
    const laptopJoin = laptop.sent.at(-1) as {
      profileId: string;
      resolvedName: string;
      statuses: Array<{ profileId: string; name: string; text: string; online: boolean }>;
    };
    expect(laptopJoin.profileId).toBe(phoneJoin.profileId);
    expect(laptopJoin.resolvedName).toBe("มินเอง");
    expect(laptopJoin.statuses.filter((s) => s.profileId === phoneJoin.profileId)).toHaveLength(1);
    expect(laptopJoin.statuses.find((s) => s.profileId === phoneJoin.profileId)?.online).toBe(true);

    // Device 3 starts with another PIN, then calls switch_profile to MIN99
    const tablet = makeFakeSocket();
    manager.handleMessage(tablet, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "เพื่อน",
      clientId: "tablet-1",
      profileKey: "OTHER1",
      hasCustomName: false
    }));
    const otherProfileId = (tablet.sent.at(-1) as { profileId: string }).profileId;
    expect(otherProfileId).not.toBe(phoneJoin.profileId);

    manager.handleMessage(tablet, JSON.stringify({
      type: "switch_profile",
      profileKey: "MIN99",
      hasCustomName: false
    }));
    const switchedMsg = tablet.sent.at(-1) as {
      type: string;
      profileId: string;
      resolvedName: string;
    };
    expect(switchedMsg).toMatchObject({
      type: "profile_switched",
      profileId: phoneJoin.profileId,
      resolvedName: "มินเอง"
    });

    // Deleting another member's status is ignored even in a special room
    const beforeOtherDelete = manager.getRoom("VIP999")?.statuses.length ?? 0;
    manager.handleMessage(tablet, JSON.stringify({
      type: "delete_status",
      profileId: "existing-profile-check"
    }));
    expect(manager.getRoom("VIP999")?.statuses).toHaveLength(beforeOtherDelete);
    expect(deleted).not.toContain("existing-profile-check");

    // Deleting own status via delete_status succeeds and deletes from Supabase store
    manager.handleMessage(tablet, JSON.stringify({
      type: "delete_status",
      profileId: phoneJoin.profileId
    }));
    expect(deleted).toContain(phoneJoin.profileId);
    expect(
      (manager.getRoom("VIP999")?.statuses ?? []).some(
        (s: { profileId: string }) => s.profileId === phoneJoin.profileId
      )
    ).toBe(false);
  });

  it("clears non-special room status on disconnect and rejects short switch_profile PINs", () => {
    const manager = createRoomManager({ cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();

    manager.handleMessage(host, JSON.stringify({
      type: "create_room",
      name: "Host",
      profileKey: "HOST99"
    }));
    const code = (host.sent.at(-1) as { code: string }).code;

    manager.handleMessage(guest, JSON.stringify({
      type: "join_room",
      code,
      name: "Guest",
      profileKey: "GUES99"
    }));

    // Short PIN rejected
    manager.handleMessage(guest, JSON.stringify({
      type: "switch_profile",
      profileKey: "AB"
    }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "error",
      code: "INVALID_PROFILE_KEY"
    });

    // Guest sets status then leaves normal room -> status removed
    manager.handleMessage(guest, JSON.stringify({
      type: "update_status",
      emoji: "🚗",
      text: "กำลังเดินทาง"
    }));
    expect(manager.getRoom(code)?.statuses).toHaveLength(1);

    manager.handleClose(guest);
    expect(manager.getRoom(code)?.statuses).toHaveLength(0);
  });

  it("tracks persistent lastSeenAt presence in special rooms and clears it in normal rooms", async () => {
    const upsertedPresence: Array<{ profileId: string; name: string; lastSeenAt: number }> = [];
    const deletedStatuses: string[] = [];
    const deletedPresence: string[] = [];
    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [],
          presence: [
            {
              profileId: "old-friend",
              name: "บอล",
              lastSeenAt: 1798000000000
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus(_code: string, profileId: string) {
        deletedStatuses.push(profileId);
      },
      async upsertPresence(_code: string, p: { profileId: string; name: string; lastSeenAt: number }) {
        upsertedPresence.push({ ...p });
      },
      async deletePresence(_code: string, profileId: string) {
        deletedPresence.push(profileId);
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "VIP999",
      store: mockStore,
      cleanupGraceMs: 0
    });

    const alice = makeFakeSocket();
    manager.handleMessage(alice, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "อลิซ",
      clientId: "alice-1",
      profileKey: "ALICE1"
    }));
    await new Promise((r) => setTimeout(r, 20));

    const aliceJoin = alice.sent.at(-1) as {
      profileId: string;
      presence: Array<{ profileId: string; name: string; lastSeenAt: number; online: boolean }>;
    };
    expect(aliceJoin.presence.some((p) => p.profileId === "old-friend" && !p.online)).toBe(true);
    expect(aliceJoin.presence.some((p) => p.profileId === aliceJoin.profileId && p.online)).toBe(true);

    // Bob joins without setting any status, then disconnects -> Alice receives updated offline presence
    const bob = makeFakeSocket();
    manager.handleMessage(bob, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "บ็อบ",
      clientId: "bob-1",
      profileKey: "BOB999"
    }));
    const bobJoin = bob.sent.at(-1) as { profileId: string };

    // Wait briefly so disconnect lastSeenAt advances past join
    await new Promise((r) => setTimeout(r, 10));
    manager.handleClose(bob);

    const aliceAfterLeave = alice.sent.at(-1) as {
      type: string;
      presence: Array<{ profileId: string; name: string; lastSeenAt: number; online: boolean }>;
    };
    expect(aliceAfterLeave.type).toBe("room_state");
    const offlineBob = aliceAfterLeave.presence.find((p) => p.profileId === bobJoin.profileId);
    expect(offlineBob).toMatchObject({ name: "บ็อบ", online: false });
    expect(typeof offlineBob?.lastSeenAt).toBe("number");
    expect(upsertedPresence.some((p) => p.profileId === bobJoin.profileId)).toBe(true);

    // Normal member sets and deletes status -> presence remains tracked even after delete_status
    manager.handleMessage(alice, JSON.stringify({ type: "update_status", emoji: "🏠", text: "ถึงบ้านแล้ว" }));
    manager.handleMessage(alice, JSON.stringify({ type: "delete_status", profileId: aliceJoin.profileId }));
    expect(manager.getRoom("VIP999")?.statuses).toHaveLength(0);
    expect(
      (manager.getRoom("VIP999")?.presence ?? []).some(
        (p: { profileId: string }) => p.profileId === aliceJoin.profileId
      )
    ).toBe(true);

    // Last member leaving special room passively still persists lastSeenAt
    const beforeLastClose = upsertedPresence.filter((p) => p.profileId === aliceJoin.profileId).length;
    manager.handleClose(alice);
    const afterLastClose = upsertedPresence.filter((p) => p.profileId === aliceJoin.profileId).length;
    expect(afterLastClose).toBe(beforeLastClose + 1);

    // Explicit leave_room removes both presence and status from special room and notifies remaining members
    const observer = makeFakeSocket();
    const leaver = makeFakeSocket();
    manager.handleMessage(observer, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "ผู้สังเกต",
      clientId: "obs-1",
      profileKey: "OBSV99"
    }));
    manager.handleMessage(leaver, JSON.stringify({
      type: "join_room",
      code: "VIP999",
      name: "คนออก",
      clientId: "leaver-1",
      profileKey: "LEAV99"
    }));
    const leaverProfileId = (leaver.sent.at(-1) as { profileId: string }).profileId;
    manager.handleMessage(leaver, JSON.stringify({
      type: "update_status",
      emoji: "🌤️",
      text: "ออกไปข้างนอกนะ"
    }));
    expect(manager.getRoom("VIP999")?.presence.some((p: { profileId: string }) => p.profileId === leaverProfileId)).toBe(true);
    expect(manager.getRoom("VIP999")?.statuses.some((s: { profileId: string }) => s.profileId === leaverProfileId)).toBe(true);

    manager.handleMessage(leaver, JSON.stringify({ type: "leave_room" }));
    const observerAfterExplicitLeave = observer.sent.at(-1) as {
      type: string;
      presence: Array<{ profileId: string }>;
      statuses: Array<{ profileId: string }>;
    };
    expect(observerAfterExplicitLeave.type).toBe("room_state");
    expect(observerAfterExplicitLeave.presence.some((p) => p.profileId === leaverProfileId)).toBe(false);
    expect(observerAfterExplicitLeave.statuses.some((s) => s.profileId === leaverProfileId)).toBe(false);
    expect(deletedPresence).toContain(leaverProfileId);
    expect(deletedStatuses).toContain(leaverProfileId);

    // Normal room clears presence on disconnect
    const normalManager = createRoomManager({ cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();
    normalManager.handleMessage(host, JSON.stringify({ type: "create_room", name: "Host", profileKey: "HOST11" }));
    const code = (host.sent.at(-1) as { code: string }).code;
    normalManager.handleMessage(guest, JSON.stringify({ type: "join_room", code, name: "Guest", profileKey: "GUES11" }));
    expect(normalManager.getRoom(code)?.presence).toHaveLength(2);
    normalManager.handleClose(guest);
    expect(normalManager.getRoom(code)?.presence).toHaveLength(1);
  });

  it("uses 4-char PIN as primary identity across clients and cleans unused previous profileId on switch_profile", async () => {
    const deletedPresence: string[] = [];
    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [],
          presence: []
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus() {},
      async upsertPresence() {},
      async deletePresence(_code: string, profileId: string) {
        deletedPresence.push(profileId);
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "PHARAN",
      store: mockStore,
      cleanupGraceMs: 0
    });

    // Browser 1 joins with 4-char PIN "2526"
    const browser1 = makeFakeSocket();
    manager.handleMessage(browser1, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "M.Pharan",
      clientId: "b1",
      profileKey: "2526",
      hasCustomName: true
    }));
    await new Promise((r) => setTimeout(r, 20));
    const b1Join = browser1.sent.at(-1) as { profileId: string };

    // Browser 2 joins with the exact same 4-char PIN and a new custom name
    const browser2 = makeFakeSocket();
    manager.handleMessage(browser2, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "M.Pharan2",
      clientId: "b2",
      profileKey: "2526",
      hasCustomName: true
    }));
    const b2Join = browser2.sent.at(-1) as {
      profileId: string;
      members: Array<{ id: string; name: string; profileId: string }>;
      presence: Array<{ profileId: string; name: string; online: boolean }>;
    };
    expect(b2Join.profileId).toBe(b1Join.profileId);
    expect(b2Join.presence.filter((p) => p.profileId === b1Join.profileId)).toHaveLength(1);
    expect(b2Join.members.every((m) => m.name === "M.Pharan2")).toBe(true);

    // update_name keeps both live sockets sharing the same profileId in sync
    manager.handleMessage(browser1, JSON.stringify({
      type: "update_name",
      name: "Pharan"
    }));
    const afterRename = browser1.sent.at(-1) as {
      members: Array<{ profileId: string; name: string }>;
    };
    expect(
      afterRename.members
        .filter((m) => m.profileId === b1Join.profileId)
        .every((m) => m.name === "Pharan")
    ).toBe(true);

    // Browser 3 joins with a temporary PIN (no status), then switches to "2526"
    const browser3 = makeFakeSocket();
    manager.handleMessage(browser3, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "Temp",
      clientId: "b3",
      profileKey: "TEMP",
      hasCustomName: true
    }));
    const tempProfileId = (browser3.sent.at(-1) as { profileId: string }).profileId;
    expect(tempProfileId).not.toBe(b1Join.profileId);
    expect(
      (manager.getRoom("PHARAN")?.presence ?? []).some(
        (p: { profileId: string }) => p.profileId === tempProfileId
      )
    ).toBe(true);

    manager.handleMessage(browser3, JSON.stringify({
      type: "switch_profile",
      profileKey: "2526",
      hasCustomName: false
    }));
    expect(
      (manager.getRoom("PHARAN")?.presence ?? []).some(
        (p: { profileId: string }) => p.profileId === tempProfileId
      )
    ).toBe(false);
    expect(deletedPresence).toContain(tempProfileId);
  });

  it("supports check_room, special-room numeric pinMode login/register, and reconciles deleted offline rows from store", async () => {
    let remotePresence = [
      { profileId: "stale-offline-id", name: "OldGhost", lastSeenAt: 1798000000000 }
    ];
    let remoteStatuses: Array<{ profileId: string; name: string; emoji: string; text: string; updatedAt: number }> = [
      { profileId: "stale-offline-id", name: "OldGhost", emoji: "🏠", text: "เก่า", updatedAt: 1798000000000 }
    ];

    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [...remoteStatuses],
          presence: [...remotePresence]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus(_code: string, s: { profileId: string; name: string; emoji: string; text: string; updatedAt: number }) {
        remoteStatuses = remoteStatuses.filter((x) => x.profileId !== s.profileId);
        remoteStatuses.push({ ...s });
      },
      async deleteStatus(_code: string, id: string) {
        remoteStatuses = remoteStatuses.filter((x) => x.profileId !== id);
      },
      async upsertPresence(_code: string, p: { profileId: string; name: string; lastSeenAt: number }) {
        remotePresence = remotePresence.filter((x) => x.profileId !== p.profileId);
        remotePresence.push({ ...p });
      },
      async deletePresence(_code: string, id: string) {
        remotePresence = remotePresence.filter((x) => x.profileId !== id);
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "PHARAN",
      store: mockStore,
      cleanupGraceMs: 0,
      syncFromStoreIntervalMs: 15
    });

    const checker = makeFakeSocket();
    manager.handleMessage(checker, JSON.stringify({ type: "check_room", code: "pharan" }));
    await new Promise((r) => setTimeout(r, 25));
    expect(checker.sent.at(-1)).toMatchObject({
      type: "room_checked",
      code: "PHARAN",
      isSpecial: true,
      exists: true,
      hasProfiles: true
    });

    manager.handleMessage(checker, JSON.stringify({ type: "check_room", code: "NORMAL" }));
    expect(checker.sent.at(-1)).toMatchObject({
      type: "room_checked",
      code: "NORMAL",
      isSpecial: false,
      exists: false,
      hasProfiles: false
    });

    // Reject login for unknown PIN without creating ghost presence
    const s1 = makeFakeSocket();
    manager.handleMessage(s1, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "เพื่อน",
      clientId: "c1",
      profileKey: "9999",
      pinMode: "login"
    }));
    await new Promise((r) => setTimeout(r, 15));
    expect(s1.sent.at(-1)).toMatchObject({ type: "pin_error", code: "PIN_NOT_FOUND" });
    expect(manager.getRoom("PHARAN")?.presence).toHaveLength(1);

    // Reject non-numeric PIN and empty name on register
    manager.handleMessage(s1, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "P.Pharan",
      profileKey: "AB12",
      pinMode: "register"
    }));
    await new Promise((r) => setTimeout(r, 5));
    expect(s1.sent.at(-1)).toMatchObject({ type: "pin_error", code: "INVALID_PIN" });

    manager.handleMessage(s1, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "   ",
      profileKey: "2526",
      pinMode: "register"
    }));
    await new Promise((r) => setTimeout(r, 5));
    expect(s1.sent.at(-1)).toMatchObject({ type: "pin_error", code: "INVALID_NAME" });

    // Register valid profile with 4-digit numeric PIN
    manager.handleMessage(s1, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "P.Pharan",
      clientId: "c1",
      profileKey: "2526",
      pinMode: "register"
    }));
    await new Promise((r) => setTimeout(r, 15));
    expect(s1.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "PHARAN",
      resolvedName: "P.Pharan"
    });
    const registeredProfileId = (s1.sent.at(-1) as { profileId: string }).profileId;

    // Duplicate registration rejected
    const s2 = makeFakeSocket();
    manager.handleMessage(s2, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "Imposter",
      clientId: "c2",
      profileKey: "2526",
      pinMode: "register"
    }));
    await new Promise((r) => setTimeout(r, 15));
    expect(s2.sent.at(-1)).toMatchObject({ type: "pin_error", code: "PIN_ALREADY_EXISTS" });

    // Login from another device restores exact profileId & saved name
    manager.handleMessage(s2, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "เพื่อน",
      clientId: "c2",
      profileKey: "2526",
      pinMode: "login"
    }));
    await new Promise((r) => setTimeout(r, 15));
    expect(s2.sent.at(-1)).toMatchObject({
      type: "room_joined",
      profileId: registeredProfileId,
      resolvedName: "P.Pharan"
    });

    // Simulate admin deleting the offline stale row directly in Supabase
    remotePresence = remotePresence.filter((p) => p.profileId !== "stale-offline-id");
    remoteStatuses = remoteStatuses.filter((s) => s.profileId !== "stale-offline-id");

    // Wait past syncFromStoreIntervalMs and trigger check_room -> stale offline row is pruned while online user remains
    await new Promise((r) => setTimeout(r, 25));
    manager.handleMessage(checker, JSON.stringify({ type: "check_room", code: "PHARAN" }));
    await new Promise((r) => setTimeout(r, 20));

    const presenceIds = (manager.getRoom("PHARAN")?.presence ?? []).map((p: { profileId: string }) => p.profileId);
    expect(presenceIds).not.toContain("stale-offline-id");
    expect(presenceIds).toContain(registeredProfileId);
  });

  it("rejects legacy special-room join_room without pinMode when requirePinForSpecialRoom is enabled", async () => {
    const upsertedPresence: string[] = [];
    const mockStore = {
      async loadRoom() {
        return { destinationId: "rayong", lanterns: [], statuses: [], presence: [] };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus() {},
      async upsertPresence(_code: string, p: { profileId: string }) {
        upsertedPresence.push(p.profileId);
      },
      async deletePresence() {}
    };

    const manager = createRoomManager({
      specialRoomCode: "PHARAN",
      store: mockStore,
      cleanupGraceMs: 0,
      requirePinForSpecialRoom: true
    });

    const legacy = makeFakeSocket();
    manager.handleMessage(legacy, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "M.Pharan",
      clientId: "old-tab",
      profileKey: "OLD6CH"
    }));
    await new Promise((r) => setTimeout(r, 20));
    expect(legacy.sent.at(-1)).toMatchObject({ type: "error", code: "PIN_REQUIRED" });
    expect(manager.getRoom("PHARAN")?.members).toHaveLength(0);
    expect(manager.getRoom("PHARAN")?.presence).toHaveLength(0);
    expect(manager.getRoom("PHARAN")?.statuses).toHaveLength(0);
    expect(upsertedPresence).toHaveLength(0);

    const valid = makeFakeSocket();
    manager.handleMessage(valid, JSON.stringify({
      type: "join_room",
      code: "PHARAN",
      name: "M.Pharan",
      clientId: "new-tab",
      profileKey: "2526",
      pinMode: "register"
    }));
    await new Promise((r) => setTimeout(r, 15));
    expect(valid.sent.at(-1)).toMatchObject({
      type: "room_joined",
      code: "PHARAN",
      resolvedName: "M.Pharan"
    });
    expect(upsertedPresence).toHaveLength(1);
  });

  it("handles update_location with validation, history dedup, async reverseGeocode, special persistence, and delete_location", async () => {
    const upsertedLocations: Array<{ profileId: string; placeName: string }> = [];
    const insertedHistory: Array<{ id: string; placeName: string }> = [];
    const patchedHistory: Array<{ id: string; placeName: string }> = [];
    const deletedLocations: string[] = [];
    const deletedHistory: string[] = [];
    let geocodeCalls = 0;

    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [],
          presence: [],
          locations: [],
          locationHistory: []
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus() {},
      async upsertPresence() {},
      async deletePresence() {},
      async upsertLocation(_code: string, loc: { profileId: string; placeName: string }) {
        upsertedLocations.push({ profileId: loc.profileId, placeName: loc.placeName });
      },
      async deleteLocation(_code: string, profileId: string) {
        deletedLocations.push(profileId);
      },
      async insertLocationHistory(_code: string, entry: { id: string; placeName: string }) {
        insertedHistory.push({ id: entry.id, placeName: entry.placeName });
      },
      async updateLocationHistoryPlaceName(_code: string, id: string, placeName: string) {
        patchedHistory.push({ id, placeName });
      },
      async deleteLocationHistory(_code: string, profileId: string) {
        deletedHistory.push(profileId);
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "MAP999",
      store: mockStore,
      cleanupGraceMs: 0,
      reverseGeocode: async (lat: number, _lng: number) => {
        geocodeCalls++;
        return lat > 13.7 ? "พระนคร, กรุงเทพมหานคร" : "ปากน้ำ, ระยอง";
      }
    });

    const user = makeFakeSocket();
    manager.handleMessage(
      user,
      JSON.stringify({
        type: "join_room",
        code: "MAP999",
        name: "ฟ้า",
        clientId: "dev-1",
        profileKey: "1234"
      })
    );
    await new Promise((r) => setTimeout(r, 15));

    const joined = user.sent.find((m) => m.type === "room_joined");
    const profileId = String(joined?.profileId);

    // Rejects invalid / null coordinates
    const sentBeforeInvalid = user.sent.length;
    manager.handleMessage(user, JSON.stringify({ type: "update_location", lat: null, lng: 100.5 }));
    manager.handleMessage(user, JSON.stringify({ type: "update_location", lat: 999, lng: 100.5 }));
    expect(user.sent.length).toBe(sentBeforeInvalid);

    // Valid location triggers immediate broadcast + async reverse geocode update
    manager.handleMessage(
      user,
      JSON.stringify({ type: "update_location", lat: 13.7563, lng: 100.5018, accuracy: 20 })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(geocodeCalls).toBe(1);
    expect(manager.getRoom("MAP999")?.locations[0]).toMatchObject({
      profileId,
      name: "ฟ้า",
      placeName: "พระนคร, กรุงเทพมหานคร"
    });
    expect(manager.getRoom("MAP999")?.locationHistory).toHaveLength(1);
    expect(insertedHistory).toHaveLength(1);
    expect(patchedHistory).toHaveLength(1);
    expect(patchedHistory[0].placeName).toBe("พระนคร, กรุงเทพมหานคร");

    // Near-identical location within 150m & 10m reuses placeName and does NOT append history
    manager.handleMessage(
      user,
      JSON.stringify({ type: "update_location", lat: 13.7564, lng: 100.5019, accuracy: 15 })
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(geocodeCalls).toBe(1);
    expect(manager.getRoom("MAP999")?.locationHistory).toHaveLength(1);

    // Moving far away (>= 150m) appends a second history entry and geocodes again
    manager.handleMessage(
      user,
      JSON.stringify({ type: "update_location", lat: 12.6814, lng: 101.2816, accuracy: 30 })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(geocodeCalls).toBe(2);
    expect(manager.getRoom("MAP999")?.locationHistory).toHaveLength(2);
    expect(manager.getRoom("MAP999")?.locations[0].placeName).toBe("ปากน้ำ, ระยอง");

    // Normal disconnect keeps persisted locations in special room
    manager.handleClose(user);
    expect(manager.getRoom("MAP999")?.locations).toHaveLength(1);
    expect(manager.getRoom("MAP999")?.locationHistory).toHaveLength(2);

    // Rejoin & delete own location
    const user2 = makeFakeSocket();
    manager.handleMessage(
      user2,
      JSON.stringify({
        type: "join_room",
        code: "MAP999",
        name: "ฟ้า",
        clientId: "dev-2",
        profileKey: "1234"
      })
    );
    await new Promise((r) => setTimeout(r, 15));
    manager.handleMessage(user2, JSON.stringify({ type: "delete_location", profileId }));
    expect(manager.getRoom("MAP999")?.locations).toHaveLength(0);
    expect(manager.getRoom("MAP999")?.locationHistory).toHaveLength(0);
    expect(deletedLocations).toContain(profileId);
    expect(deletedHistory).toContain(profileId);
  });

  it("awaits initial store writes before geocoded updates and backfills empty placeNames on hydrate", async () => {
    const callOrder: string[] = [];
    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [],
          presence: [],
          locations: [
            {
              profileId: "pid-m",
              name: "M.Pharan",
              lat: 7.206,
              lng: 100.5919,
              accuracy: 20,
              placeName: "",
              updatedAt: Date.now() - 60_000
            }
          ],
          locationHistory: [
            {
              id: "hist-empty",
              profileId: "pid-m",
              name: "M.Pharan",
              lat: 7.206,
              lng: 100.5919,
              accuracy: 20,
              placeName: "",
              recordedAt: Date.now() - 60_000
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus() {},
      async upsertPresence() {},
      async deletePresence() {},
      async upsertLocation(_code: string, loc: { profileId: string; placeName: string }) {
        if (loc.profileId !== "pid-m") {
          callOrder.push(`upsert:${loc.placeName}`);
          if (!loc.placeName) {
            await new Promise((r) => setTimeout(r, 15));
            callOrder.push("upsert-empty-done");
          }
        } else {
          callOrder.push(`backfill-loc:${loc.placeName}`);
        }
      },
      async deleteLocation() {},
      async insertLocationHistory(_code: string, entry: { placeName: string }) {
        callOrder.push(`insert:${entry.placeName}`);
        await new Promise((r) => setTimeout(r, 15));
        callOrder.push("insert-done");
      },
      async updateLocationHistoryPlaceName(_code: string, id: string, placeName: string) {
        callOrder.push(`patch:${id}:${placeName}`);
      },
      async deleteLocationHistory() {}
    };

    const manager = createRoomManager({
      specialRoomCode: "PHR999",
      store: mockStore,
      cleanupGraceMs: 0,
      reverseGeocode: async (lat: number) =>
        lat < 10 ? "ตำบลบ่อยาง, จังหวัดสงขลา" : "จังหวัดสุโขทัย"
    });

    await new Promise((r) => setTimeout(r, 40));
    expect(manager.getRoom("PHR999")?.locations[0].placeName).toBe("ตำบลบ่อยาง, จังหวัดสงขลา");
    expect(manager.getRoom("PHR999")?.locationHistory[0].placeName).toBe(
      "ตำบลบ่อยาง, จังหวัดสงขลา"
    );
    expect(callOrder).toContain("backfill-loc:ตำบลบ่อยาง, จังหวัดสงขลา");
    expect(callOrder).toContain("patch:hist-empty:ตำบลบ่อยาง, จังหวัดสงขลา");

    callOrder.length = 0;
    const user = makeFakeSocket();
    manager.handleMessage(
      user,
      JSON.stringify({
        type: "join_room",
        code: "PHR999",
        name: "P.Pharan",
        clientId: "p-dev",
        profileKey: "5678"
      })
    );
    await new Promise((r) => setTimeout(r, 15));

    manager.handleMessage(
      user,
      JSON.stringify({
        type: "update_location",
        lat: 17.006,
        lng: 99.826,
        accuracy: 15
      })
    );
    await new Promise((r) => setTimeout(r, 50));

    const emptyUpsertDoneIdx = callOrder.indexOf("upsert-empty-done");
    const insertDoneIdx = callOrder.indexOf("insert-done");
    const geocodedUpsertIdx = callOrder.indexOf("upsert:จังหวัดสุโขทัย");
    const patchIdx = callOrder.findIndex((c) => c.startsWith("patch:") && c.endsWith("จังหวัดสุโขทัย"));
    expect(emptyUpsertDoneIdx).toBeGreaterThan(-1);
    expect(insertDoneIdx).toBeGreaterThan(-1);
    expect(geocodedUpsertIdx).toBeGreaterThan(emptyUpsertDoneIdx);
    expect(patchIdx).toBeGreaterThan(insertDoneIdx);
  });

  it("prunes location history older than 6 months on hydrate and throttles store prune calls", async () => {
    const pruneCalls: Array<{ code: string; olderThanMs: number }> = [];
    const now = Date.now();
    const oldTs = now - 190 * 24 * 60 * 60 * 1000;
    const recentTs = now - 30 * 24 * 60 * 60 * 1000;

    const mockStore = {
      async loadRoom() {
        return {
          destinationId: "rayong",
          lanterns: [],
          statuses: [],
          presence: [],
          locations: [],
          locationHistory: [
            {
              id: "hist-old",
              profileId: "pid-1",
              name: "ฟ้า",
              lat: 13.7563,
              lng: 100.5018,
              accuracy: 20,
              placeName: "กรุงเทพมหานคร",
              recordedAt: oldTs
            },
            {
              id: "hist-recent",
              profileId: "pid-1",
              name: "ฟ้า",
              lat: 17.006,
              lng: 99.826,
              accuracy: 20,
              placeName: "จังหวัดสุโขทัย",
              recordedAt: recentTs
            }
          ]
        };
      },
      async saveDestination() {},
      async insertLantern() {},
      async upsertLanterns() {},
      async deleteLantern() {},
      async clearLanterns() {},
      async upsertStatus() {},
      async deleteStatus() {},
      async upsertPresence() {},
      async deletePresence() {},
      async upsertLocation() {},
      async deleteLocation() {},
      async insertLocationHistory() {},
      async updateLocationHistoryPlaceName() {},
      async deleteLocationHistory() {},
      async pruneOldLocationHistory(code: string, olderThanMs: number) {
        pruneCalls.push({ code, olderThanMs });
      }
    };

    const manager = createRoomManager({
      specialRoomCode: "RET6MO",
      store: mockStore,
      cleanupGraceMs: 0
    });

    await new Promise((r) => setTimeout(r, 30));

    expect(manager.getRoom("RET6MO")?.locationHistory.map((e: { id: string }) => e.id)).toEqual([
      "hist-recent"
    ]);
    expect(pruneCalls).toHaveLength(1);
    expect(pruneCalls[0].code).toBe("RET6MO");
    const expectedCutoff = now - 180 * 24 * 60 * 60 * 1000;
    expect(Math.abs(pruneCalls[0].olderThanMs - expectedCutoff)).toBeLessThan(5_000);

    // Subsequent update_location within 24h must not call pruneOldLocationHistory again
    const user = makeFakeSocket();
    manager.handleMessage(
      user,
      JSON.stringify({
        type: "join_room",
        code: "RET6MO",
        name: "ฟ้า",
        clientId: "dev-ret",
        profileKey: "1234"
      })
    );
    await new Promise((r) => setTimeout(r, 15));
    manager.handleMessage(
      user,
      JSON.stringify({ type: "update_location", lat: 12.6814, lng: 101.2816, accuracy: 20 })
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(pruneCalls).toHaveLength(1);
  });
});
