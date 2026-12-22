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
  it("creates rooms, joins members, syncs destination/fireworks/lanterns, and cleans up", () => {
    const manager = createRoomManager({ cleanupGraceMs: 0 });
    const host = makeFakeSocket();
    const guest = makeFakeSocket();

    // Host creates room
    manager.handleMessage(host, JSON.stringify({
      type: "create_room",
      name: "มิน",
      destinationId: "fuji"
    }));

    const createdMsg = host.sent.at(-1);
    expect(createdMsg?.type).toBe("room_joined");
    const code = createdMsg?.code as string;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(manager.getRoomCount()).toBe(1);

    // Guest joins wrong code -> error
    manager.handleMessage(guest, JSON.stringify({ type: "join_room", code: "BAD999", name: "บอล" }));
    expect(guest.sent.at(-1)?.type).toBe("error");

    // Guest joins valid room
    manager.handleMessage(guest, JSON.stringify({ type: "join_room", code, name: "บอล" }));
    expect(guest.sent.at(-1)?.type).toBe("room_joined");
    expect(guest.sent.at(-1)?.destinationId).toBe("fuji");
    expect(host.sent.at(-1)?.type).toBe("room_state");
    expect((host.sent.at(-1)?.members as unknown[]).length).toBe(2);

    // Switch destination broadcasts to peer only
    manager.handleMessage(host, JSON.stringify({ type: "switch_destination", destinationId: "paris" }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "destination_changed",
      destinationId: "paris",
      byName: "มิน"
    });
    expect(manager.getRoom(code)?.destinationId).toBe("paris");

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

    // Lantern broadcast
    manager.handleMessage(host, JSON.stringify({ type: "send_lantern", text: "คิดถึงนะ", tint: "rose" }));
    expect(guest.sent.at(-1)).toMatchObject({
      type: "lantern",
      text: "คิดถึงนะ",
      tint: "rose",
      senderName: "มิน"
    });

    // Both leave -> room cleaned up
    manager.handleClose(host);
    expect(manager.getRoom(code)?.members).toHaveLength(1);
    manager.handleClose(guest);
    expect(manager.getRoomCount()).toBe(0);
  });
});
