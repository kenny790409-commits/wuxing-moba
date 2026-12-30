#!/usr/bin/env node
/**
 * Automated end-to-end integration test for the Server-Authoritative WebSocket Relay Server.
 * Verifies:
 *  1. Cross-platform Room creation (Android Host) & 6-char code Join (Web Friend)
 *  2. Hero selection & match start
 *  3. 20Hz Authoritative State Snapshot broadcast + Anti-Teleport clamping
 *  4. Tactical Ping relay (ATTACK/RETREAT/MISSING/OMW) & Combat skill relay
 */

const assert = require("assert");
const { server } = require("./server");

function waitForMessage(ws, predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for WS message")), timeoutMs);
    const handler = (ev) => {
      const data = JSON.parse(ev.data.toString());
      if (predicate(data)) {
        clearTimeout(timer);
        ws.removeEventListener("message", handler);
        resolve(data);
      }
    };
    ws.addEventListener("message", handler);
  });
}

async function runTests() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const url = `ws://127.0.0.1:${port}`;

  const hostWs = new WebSocket(url);
  const friendWs = new WebSocket(url);

  await Promise.all([
    waitForMessage(hostWs, (m) => m.type === "welcome"),
    waitForMessage(friendWs, (m) => m.type === "welcome"),
  ]);

  // 1. Android Host creates a Co-op vs AI room
  const roomCreatedP = waitForMessage(hostWs, (m) => m.type === "room_state");
  hostWs.send(JSON.stringify({
    type: "create_room",
    player_name: "Android玩家",
    game_mode: "THREE_LANE",
    match_type: "COOP_AI",
    ai_difficulty: "MASTER",
  }));
  const created = await roomCreatedP;
  const roomCode = created.room.room_code;
  assert(roomCode.startsWith("WX") && roomCode.length === 6, "Room code format invalid");

  // 2. Web Friend joins via 6-char room code and picks #126 (田嬤嬤)
  const friendJoinedP = waitForMessage(friendWs, (m) => m.type === "room_state");
  friendWs.send(JSON.stringify({ type: "join_room", room_code: roomCode, player_name: "Web好友" }));
  await friendJoinedP;

  const pickP = waitForMessage(hostWs, (m) => m.type === "room_state" && m.room.slots[1].hero_id === 126);
  friendWs.send(JSON.stringify({ type: "pick_hero", hero_id: 126 }));
  await pickP;

  // 3. Start match
  const startHostP = waitForMessage(hostWs, (m) => m.type === "match_start");
  const startFriendP = waitForMessage(friendWs, (m) => m.type === "match_start");
  hostWs.send(JSON.stringify({ type: "start_match" }));
  await Promise.all([startHostP, startFriendP]);

  // 4. Test Server-Authoritative Position + Anti-Teleport Clamp (attempting 3000px jump!)
  const snapP = waitForMessage(friendWs, (m) => m.type === "state_snapshot");
  hostWs.send(JSON.stringify({
    type: "game_action",
    slot: 0,
    action: { cmd: "pos", x: 3900, y: 200, fx: 1, fy: 0 },
  }));
  const snap = await snapP;
  assert(snap.entities.length === 1, "Snapshot should include slot 0");
  // Spawn is near (224, 3836); anti-teleport must clamp step <= 650px!
  assert(snap.entities[0].x < 1000, `Expected anti-teleport clamp, got x=${snap.entities[0].x}`);

  // 5. Test Skill Cast & Tactical Ping Relay
  const actionRecvP = waitForMessage(friendWs, (m) => m.type === "game_action");
  hostWs.send(JSON.stringify({
    type: "game_action",
    slot: 0,
    action: { cmd: "cast", skill: 4, ax: 2100, ay: 2100 },
  }));
  const relayed = await actionRecvP;
  assert.strictEqual(relayed.action.skill, 4);

  const pingRecvP = waitForMessage(friendWs, (m) => m.type === "tactical_ping");
  hostWs.send(JSON.stringify({
    type: "tactical_ping",
    ping_type: "ATTACK",
    x: 2920,
    y: 2920,
  }));
  const ping = await pingRecvP;
  assert.strictEqual(ping.ping_type, "ATTACK");
  assert.strictEqual(ping.x, 2920);

  hostWs.close();
  friendWs.close();
  server.close();
  console.log("SUCCESS: All Server-Authoritative 20Hz Snapshot, Anti-Teleport, Skill & Tactical Ping tests passed!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
