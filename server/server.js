#!/usr/bin/env node
/**
 * 《五行靈域：百將亂鬥》 Cross-Platform Server-Authoritative WebSocket Relay Server
 * Zero external npm dependencies (pure Node.js RFC 6455 WebSocket + HTTP health endpoint).
 * Features:
 *  - Android APK (Godot WebSocketPeer) & Web HTML5 cross-platform rooms (6-char codes)
 *  - Co-op vs AI & PvP + automatic AI backfill for 3-Lane Rift and ARAM
 *  - Server-Authoritative 20Hz Match Simulation & Anti-Cheat Validation:
 *      * Validates movement speed / map boundaries (clamps illegal teleports)
 *      * Tracks authoritative cooldowns & positions per hero slot
 *      * Broadcasts authoritative `state_snapshot` ticks to keep Android & Web in sync
 *  - Tactical Ping (ATTACK/RETREAT/MISSING/OMW) & Quick-Voice Callout relay
 */

const http = require("http");
const crypto = require("crypto");

const PORT = parseInt(process.env.PORT || "8765", 10);
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TICK_MS = 50; // 20Hz authoritative snapshot loop
const MAX_STEP_DIST = 650; // Allows dashes/blinks while blocking arbitrary map teleports

// --- Minimal RFC 6455 WebSocket Framing Helpers ---

function encodeTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodePongFrame(payload) {
  const len = Math.min(payload.length, 125);
  return Buffer.concat([Buffer.from([0x8a, len]), payload.subarray(0, len)]);
}

function decodeFrames(buffer) {
  const messages = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLen = secondByte & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    const frameLen = headerLen + maskLen + payloadLen;
    if (offset + frameLen > buffer.length) break;

    let payload = buffer.subarray(offset + headerLen + maskLen, offset + frameLen);
    if (masked) {
      const maskKey = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ maskKey[i % 4];
      }
      payload = unmasked;
    }

    messages.push({ opcode, payload });
    offset += frameLen;
  }

  return { messages, remaining: buffer.subarray(offset) };
}

// --- Room & Authoritative State Management ---

const clients = new Map(); // peerId -> { peerId, socket, roomCode, name, buffer }
const rooms = new Map();   // roomCode -> roomObj

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "WX";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function rollUniqueHeroIds(count) {
  const pool = Array.from({ length: 200 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

function getMapBounds(gameMode) {
  return gameMode === "ARAM"
    ? { minX: 120, maxX: 3480, minY: 260, maxY: 840, blueSpawn: { x: 240, y: 550 }, redSpawn: { x: 3360, y: 550 } }
    : { minX: 140, maxX: 4060, minY: 140, maxY: 4060, blueSpawn: { x: 340, y: 3860 }, redSpawn: { x: 3860, y: 340 } };
}

function createInitialSlots(gameMode) {
  const defaultHeroes = gameMode === "ARAM"
    ? rollUniqueHeroIds(10)
    : [1, 26, 51, 76, 126, 101, 151, 176, 81, 127];

  return Array.from({ length: 10 }, (_, idx) => {
    const team = idx < 5 ? 0 : 1;
    return {
      slot: idx,
      team,
      is_ai: true,
      peer_id: "",
      name: team === 0 ? `藍方AI-${idx + 1}` : `紅方AI-${idx - 4}`,
      hero_id: defaultHeroes[idx],
      ready: true,
    };
  });
}

function initAuthoritativeEntities(room) {
  const bounds = getMapBounds(room.gameMode);
  room.tick = 0;
  room.entities = {};
  for (const s of room.slots) {
    const base = s.team === 0 ? bounds.blueSpawn : bounds.redSpawn;
    const i = s.slot % 5;
    room.entities[s.slot] = {
      slot: s.slot,
      x: base.x + (i - 2) * 58,
      y: base.y + (i % 2) * 48 - 24,
      fx: s.team === 0 ? 1 : -1,
      fy: 0,
      lastCastAt: { 1: 0, 2: 0, 3: 0, 4: 0 },
      dirty: false,
    };
  }
}

function sendToClient(client, obj) {
  if (!client || client.socket.destroyed) return;
  client.socket.write(encodeTextFrame(JSON.stringify(obj)));
}

function broadcastRoom(room, obj, excludePeerId = null) {
  for (const peerId of room.peers) {
    if (peerId === excludePeerId) continue;
    const c = clients.get(peerId);
    if (c) sendToClient(c, obj);
  }
}

function serializeRoom(room) {
  return {
    room_code: room.code,
    host_id: room.hostId,
    game_mode: room.gameMode,
    match_type: room.matchType,
    ai_difficulty: room.aiDifficulty,
    in_match: room.inMatch,
    slots: room.slots,
  };
}

function findAvailableSlot(room) {
  if (room.matchType === "COOP_AI") {
    for (let i = 0; i < 5; i++) {
      if (room.slots[i].is_ai) return i;
    }
  }
  const blueHumans = room.slots.slice(0, 5).filter((s) => !s.is_ai).length;
  const redHumans = room.slots.slice(5, 10).filter((s) => !s.is_ai).length;
  const order = blueHumans <= redHumans
    ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    : [5, 6, 7, 8, 9, 0, 1, 2, 3, 4];
  for (const idx of order) {
    if (room.slots[idx].is_ai) return idx;
  }
  return -1;
}

function removeClientFromRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.peers.delete(client.peerId);
  for (const s of room.slots) {
    if (s.peer_id === client.peerId) {
      s.is_ai = true;
      s.peer_id = "";
      s.name = s.team === 0 ? `藍方AI-${s.slot + 1}` : `紅方AI-${s.slot - 4}`;
      s.ready = true;
    }
  }

  if (room.peers.size === 0) {
    if (room.loopTimer) clearInterval(room.loopTimer);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.peerId) {
    room.hostId = Array.from(room.peers)[0];
  }
  broadcastRoom(room, { type: "room_state", room: serializeRoom(room) });
}

function startAuthoritativeLoop(room) {
  if (room.loopTimer) clearInterval(room.loopTimer);
  initAuthoritativeEntities(room);

  room.loopTimer = setInterval(() => {
    if (!room.inMatch || room.peers.size === 0) return;
    room.tick += 1;
    const updated = [];
    for (const key of Object.keys(room.entities)) {
      const e = room.entities[key];
      if (e.dirty) {
        updated.push({ slot: e.slot, x: Math.round(e.x), y: Math.round(e.y), fx: e.fx, fy: e.fy });
        e.dirty = false;
      }
    }
    if (updated.length > 0) {
      broadcastRoom(room, {
        type: "state_snapshot",
        tick: room.tick,
        entities: updated,
      });
    }
  }, TICK_MS);
}

function validateAndApplyAction(room, client, slotIdx, action) {
  const slotObj = room.slots[slotIdx];
  if (!slotObj || slotObj.peer_id !== client.peerId) {
    return false; // Spoofed slot rejected by server authority!
  }
  const ent = room.entities && room.entities[slotIdx];
  if (!ent) return false;
  const bounds = getMapBounds(room.gameMode);

  if (action.cmd === "pos") {
    const reqX = Math.max(bounds.minX, Math.min(bounds.maxX, Number(action.x) || ent.x));
    const reqY = Math.max(bounds.minY, Math.min(bounds.maxY, Number(action.y) || ent.y));
    const dx = reqX - ent.x;
    const dy = reqY - ent.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_STEP_DIST) {
      // Anti-teleport clamp toward requested direction
      const ratio = MAX_STEP_DIST / dist;
      ent.x += dx * ratio;
      ent.y += dy * ratio;
    } else {
      ent.x = reqX;
      ent.y = reqY;
    }
    ent.fx = Number(action.fx) || ent.fx;
    ent.fy = Number(action.fy) || ent.fy;
    ent.dirty = true;
    return true;
  }

  if (action.cmd === "cast") {
    const skIdx = parseInt(action.skill, 10);
    if (skIdx < 1 || skIdx > 4) return false;
    const now = Date.now();
    // Server-side minimum cooldown guard (prevents rapid-fire packet spam)
    if (now - (ent.lastCastAt[skIdx] || 0) < 600) {
      return false;
    }
    ent.lastCastAt[skIdx] = now;
    broadcastRoom(room, { type: "game_action", slot: slotIdx, action }, client.peerId);
    return true;
  }

  if (action.cmd === "smite") {
    broadcastRoom(room, { type: "game_action", slot: slotIdx, action }, client.peerId);
    return true;
  }

  return false;
}

function handleMessage(client, msg) {
  switch (msg.type) {
    case "ping":
      sendToClient(client, { type: "pong" });
      break;

    case "create_room": {
      removeClientFromRoom(client);
      const code = generateRoomCode();
      const gameMode = msg.game_mode === "ARAM" ? "ARAM" : "THREE_LANE";
      const matchType = msg.match_type === "PVP_ROOM" ? "PVP_ROOM" : "COOP_AI";
      const aiDifficulty = ["EASY", "NORMAL", "MASTER"].includes(msg.ai_difficulty)
        ? msg.ai_difficulty
        : "NORMAL";
      client.name = String(msg.player_name || "召喚師").slice(0, 24);

      const slots = createInitialSlots(gameMode);
      slots[0].is_ai = false;
      slots[0].peer_id = client.peerId;
      slots[0].name = client.name;
      slots[0].ready = true;

      const room = {
        code,
        hostId: client.peerId,
        gameMode,
        matchType,
        aiDifficulty,
        inMatch: false,
        slots,
        peers: new Set([client.peerId]),
        entities: {},
        tick: 0,
        loopTimer: null,
      };
      rooms.set(code, room);
      client.roomCode = code;
      sendToClient(client, { type: "room_state", room: serializeRoom(room) });
      break;
    }

    case "join_room": {
      const code = String(msg.room_code || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendToClient(client, { type: "error", message: `找不到房間 ${code}` });
        return;
      }
      if (room.inMatch) {
        sendToClient(client, { type: "error", message: "該房間已經開始對戰" });
        return;
      }
      const freeSlot = findAvailableSlot(room);
      if (freeSlot === -1) {
        sendToClient(client, { type: "error", message: "房間已滿（最多 10 名玩家）" });
        return;
      }
      removeClientFromRoom(client);
      client.name = String(msg.player_name || "召喚師").slice(0, 24);
      client.roomCode = code;
      room.peers.add(client.peerId);
      room.slots[freeSlot].is_ai = false;
      room.slots[freeSlot].peer_id = client.peerId;
      room.slots[freeSlot].name = client.name;
      room.slots[freeSlot].ready = false;

      broadcastRoom(room, { type: "room_state", room: serializeRoom(room) });
      break;
    }

    case "pick_hero": {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const heroId = Math.max(1, Math.min(200, parseInt(msg.hero_id, 10) || 1));
      const slot = room.slots.find((s) => s.peer_id === client.peerId);
      if (slot) {
        slot.hero_id = heroId;
        broadcastRoom(room, { type: "room_state", room: serializeRoom(room) });
      }
      break;
    }

    case "switch_slot": {
      const room = rooms.get(client.roomCode);
      if (!room || room.inMatch) return;
      const targetIdx = parseInt(msg.slot, 10);
      if (targetIdx < 0 || targetIdx >= 10 || !room.slots[targetIdx].is_ai) return;
      const current = room.slots.find((s) => s.peer_id === client.peerId);
      if (!current) return;
      const heroId = current.hero_id;
      current.is_ai = true;
      current.peer_id = "";
      current.name = current.team === 0 ? `藍方AI-${current.slot + 1}` : `紅方AI-${current.slot - 4}`;
      current.ready = true;

      room.slots[targetIdx].is_ai = false;
      room.slots[targetIdx].peer_id = client.peerId;
      room.slots[targetIdx].name = client.name;
      room.slots[targetIdx].hero_id = heroId;
      broadcastRoom(room, { type: "room_state", room: serializeRoom(room) });
      break;
    }

    case "update_settings": {
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.peerId) return;
      if (msg.game_mode === "ARAM" || msg.game_mode === "THREE_LANE") {
        room.gameMode = msg.game_mode;
        if (room.gameMode === "ARAM") {
          const rolled = rollUniqueHeroIds(10);
          room.slots.forEach((s, i) => { s.hero_id = rolled[i]; });
        }
      }
      if (["EASY", "NORMAL", "MASTER"].includes(msg.ai_difficulty)) {
        room.aiDifficulty = msg.ai_difficulty;
      }
      broadcastRoom(room, { type: "room_state", room: serializeRoom(room) });
      break;
    }

    case "start_match": {
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.peerId) return;
      room.inMatch = true;
      startAuthoritativeLoop(room);
      broadcastRoom(room, { type: "match_start", room: serializeRoom(room) });
      break;
    }

    case "game_action": {
      const room = rooms.get(client.roomCode);
      if (!room || !room.inMatch) return;
      validateAndApplyAction(room, client, parseInt(msg.slot, 10), msg.action || {});
      break;
    }

    case "tactical_ping": {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const validTypes = ["ATTACK", "RETREAT", "MISSING", "OMW"];
      const pingType = validTypes.includes(msg.ping_type) ? msg.ping_type : "ATTACK";
      broadcastRoom(
        room,
        {
          type: "tactical_ping",
          sender: client.name,
          ping_type: pingType,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
        },
        client.peerId
      );
      break;
    }

    case "chat": {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      broadcastRoom(room, {
        type: "chat",
        sender: client.name,
        message: String(msg.message || "").slice(0, 200),
      });
      break;
    }
  }
}

// --- HTTP + WebSocket Server ---

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      status: "ok",
      service: "wuxing-moba-authoritative-relay",
      tick_hz: Math.round(1000 / TICK_MS),
      active_clients: clients.size,
      active_rooms: rooms.size,
    }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("WuXing Rift MOBA Authoritative WebSocket Server is running.\n");
});

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const peerId = crypto.randomUUID().slice(0, 8);
  const client = { peerId, socket, roomCode: null, name: "召喚師", buffer: Buffer.alloc(0) };
  clients.set(peerId, client);
  sendToClient(client, { type: "welcome", peer_id: peerId });

  socket.on("data", (chunk) => {
    client.buffer = Buffer.concat([client.buffer, chunk]);
    const { messages, remaining } = decodeFrames(client.buffer);
    client.buffer = remaining;

    for (const frame of messages) {
      if (frame.opcode === 0x8) {
        socket.end();
        return;
      } else if (frame.opcode === 0x9) {
        socket.write(encodePongFrame(frame.payload));
      } else if (frame.opcode === 0x1) {
        try {
          const parsed = JSON.parse(frame.payload.toString("utf8"));
          handleMessage(client, parsed);
        } catch (_err) {
          sendToClient(client, { type: "error", message: "Invalid JSON payload" });
        }
      }
    }
  });

  const cleanup = () => {
    removeClientFromRoom(client);
    clients.delete(peerId);
  };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
});

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[WuXing Authoritative Server] ws://0.0.0.0:${PORT} @ ${1000 / TICK_MS}Hz`);
  });
}

module.exports = { server };
