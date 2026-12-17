#!/usr/bin/env node
/**
 * SECTOR CERO — Servidor Local / Hotspot LAN (Sin Internet)
 * Cero dependencias externas: usa únicamente módulos nativos de Node.js.
 * Ideal para Termux en Android (compartiendo Hotspot) o PC en red privada.
 * Uso: node hotspot-server.mjs
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const rooms = new Map();

const ARENA_SPAWN_RING = [
  [-80, -175],
  [120, -168],
  [-175, -20],
  [175, 20],
  [-125, 155],
  [130, 158],
  [0, -182],
  [0, 178],
];

function maxPlayersForMode(mode) {
  return mode === 'pvp' || mode === 'battle_royale' ? 8 : 4;
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Operador';
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, 18);
  return cleaned || 'Operador';
}

function sanitizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function clampNum(val, min, max, fallback) {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function parseMode(raw) {
  if (raw === 'ar_duel' || raw === 'pvp' || raw === 'battle_royale') return raw;
  return 'survival';
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `SC${crypto.randomInt(100, 999)}`;
}

function spawnWaveEnemies(room, round) {
  room.enemies.clear();
  const baseCount = Math.min(18, 4 + round * 2);
  const isBossRound = round % 3 === 0;

  for (let i = 0; i < baseCount; i++) {
    const pt = ARENA_SPAWN_RING[i % ARENA_SPAWN_RING.length];
    const jitterX = (Math.random() - 0.5) * 9.0;
    const jitterZ = (Math.random() - 0.5) * 9.0;
    const roll = Math.random();
    const role =
      round >= 2 && roll > 0.78
        ? 'heavy'
        : round >= 2 && roll > 0.56
        ? 'sniper'
        : round >= 4 && roll > 0.44
        ? 'commander'
        : 'assault';

    const maxHp = Math.round(
      (role === 'commander' ? 250 : role === 'heavy' ? 165 : role === 'sniper' ? 85 : 100) *
        (1 + (round - 1) * 0.14)
    );
    const id = `r${round}_e${i}`;
    room.enemies.set(id, {
      id,
      role,
      x: pt[0] + jitterX,
      z: pt[1] + jitterZ,
      hp: maxHp,
      maxHp,
      alive: true,
    });
  }

  if (isBossRound) {
    const isTitan = round >= 6;
    const bossHp = Math.round((isTitan ? 1300 : 820) * (1 + (round - 3) * 0.18));
    const bossId = `r${round}_boss`;
    room.enemies.set(bossId, {
      id: bossId,
      role: isTitan ? 'boss_titan' : 'boss_juggernaut',
      x: 0,
      z: -118,
      hp: bossHp,
      maxHp: bossHp,
      alive: true,
      bossName: isTitan ? `TITÁN RONDA ${round}` : `JUGGERNAUT RONDA ${round}`,
    });
  }

  room.waveStatus = 'combat';
  room.bestRound = Math.max(room.bestRound, round);
}

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len <= 65535) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function sendWsJson(client, payload) {
  if (!client || client.closed || !client.socket.writable) return;
  try {
    const data = Buffer.from(JSON.stringify(payload), 'utf8');
    client.socket.write(encodeWsFrame(0x1, data));
  } catch {
    // ignore broken pipe
  }
}

function broadcast(room, payload, exceptPlayerId) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  const frame = encodeWsFrame(0x1, data);
  for (const [pid, client] of room.sockets.entries()) {
    if (exceptPlayerId && pid === exceptPlayerId) continue;
    if (!client.closed && client.socket.writable) {
      try {
        client.socket.write(frame);
      } catch {
        // ignore broken pipe
      }
    }
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    round: room.round,
    bestRound: room.bestRound,
    waveStatus: room.waveStatus,
    intermissionEndsAt: room.intermissionEndsAt,
    zoneRadius: room.zoneRadius,
    zonePhase: room.zonePhase,
    winnerName: room.winnerName,
    players: Array.from(room.players.values()),
    enemies: Array.from(room.enemies.values()),
  };
}

function createRoom(code, mode) {
  const room = {
    code,
    mode,
    createdAt: Date.now(),
    lastActivity: Date.now(),
    round: 1,
    bestRound: 1,
    waveStatus: 'combat',
    intermissionEndsAt: 0,
    zoneRadius: 210,
    zonePhase: 1,
    nextShrinkAt: Date.now() + 26000,
    winnerName: null,
    players: new Map(),
    enemies: new Map(),
    sockets: new Map(),
  };
  if (mode === 'survival') {
    spawnWaveEnemies(room, 1);
  }
  rooms.set(code, room);
  return room;
}

function handleMessage(client, playerId, state, rawText) {
  let msg;
  try {
    msg = JSON.parse(rawText);
  } catch {
    return;
  }
  const type = typeof msg.type === 'string' ? msg.type : '';

  if (type === 'ping') {
    sendWsJson(client, { type: 'pong', ts: Date.now() });
    return;
  }

  if (type === 'join_room') {
    const mode = parseMode(msg.mode);
    const quickMatch = Boolean(msg.quickMatch);
    const requestedCode = sanitizeRoomCode(msg.roomCode);
    const createNew = Boolean(msg.createNew) || (!requestedCode && !quickMatch);

    let room;
    if (quickMatch && !requestedCode) {
      for (const candidate of rooms.values()) {
        if (
          candidate.mode === mode &&
          candidate.players.size < maxPlayersForMode(mode) &&
          candidate.waveStatus !== 'gameover'
        ) {
          room = candidate;
          break;
        }
      }
      if (!room) {
        room = createRoom(generateRoomCode(), mode);
      }
    } else {
      const code = createNew ? requestedCode || generateRoomCode() : requestedCode;
      room = rooms.get(code);
      if (!room) {
        if (!createNew && requestedCode) {
          sendWsJson(client, {
            type: 'error',
            message: 'Sala no encontrada en Hotspot. Verifica el código o usa Partida Rápida.',
          });
          return;
        }
        room = createRoom(code, mode);
      } else if (room.mode !== mode) {
        sendWsJson(client, {
          type: 'error',
          message: `Esa sala está en modo ${room.mode.toUpperCase()}.`,
        });
        return;
      }
    }

    if (room.players.size >= maxPlayersForMode(room.mode)) {
      sendWsJson(client, { type: 'error', message: 'La sala está llena.' });
      return;
    }

    state.joinedRoomCode = room.code;
    const maxHp = clampNum(msg.maxHp, 80, 350, 120);
    const maxArmor = clampNum(msg.maxArmor, 40, 300, 100);
    const spawnPt = ARENA_SPAWN_RING[room.players.size % ARENA_SPAWN_RING.length];
    const spawnX = room.mode === 'survival' ? (room.players.size - 1) * 2.2 : spawnPt[0];
    const spawnZ = room.mode === 'survival' ? 14 : spawnPt[1];

    const player = {
      id: playerId,
      name: sanitizeName(msg.playerName),
      rpgClass: typeof msg.rpgClass === 'string' ? msg.rpgClass.slice(0, 20) : 'vanguardia',
      weaponId: typeof msg.weaponId === 'string' ? msg.weaponId.slice(0, 24) : 'mp5a3',
      x: spawnX,
      y: 1.68,
      z: spawnZ,
      yaw: room.mode === 'survival' ? 0 : Math.atan2(spawnX, spawnZ),
      crouching: false,
      covering: false,
      vehicleId: null,
      hp: maxHp,
      maxHp,
      armor: maxArmor,
      maxArmor,
      kills: 0,
      deaths: 0,
      score: 0,
      alive: true,
      respawnAt: 0,
    };

    room.players.set(playerId, player);
    room.sockets.set(playerId, client);
    room.lastActivity = Date.now();

    sendWsJson(client, { type: 'joined', playerId, room: serializeRoom(room) });
    broadcast(room, { type: 'room_sync', room: serializeRoom(room) }, playerId);
    return;
  }

  if (!state.joinedRoomCode) return;
  const room = rooms.get(state.joinedRoomCode);
  if (!room) return;
  const player = room.players.get(playerId);
  if (!player) return;
  room.lastActivity = Date.now();

  if (type === 'player_update') {
    player.x = clampNum(msg.x, -212, 212, player.x);
    player.y = clampNum(msg.y, 0.5, 120, player.y);
    player.z = clampNum(msg.z, -212, 212, player.z);
    player.yaw = clampNum(msg.yaw, -Math.PI * 8, Math.PI * 8, player.yaw);
    player.crouching = Boolean(msg.crouching);
    player.covering = Boolean(msg.covering);
    player.vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : null;
    if (typeof msg.weaponId === 'string') {
      player.weaponId = msg.weaponId.slice(0, 24);
    }
    if (room.mode === 'survival') {
      if (typeof msg.hp === 'number') player.hp = clampNum(msg.hp, 0, player.maxHp, player.hp);
      if (typeof msg.armor === 'number') player.armor = clampNum(msg.armor, 0, player.maxArmor, player.armor);
      if (typeof msg.alive === 'boolean') player.alive = msg.alive;
    }
    broadcast(
      room,
      {
        type: 'player_moved',
        playerId,
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: player.yaw,
        crouching: player.crouching,
        covering: player.covering,
        vehicleId: player.vehicleId,
        hp: player.hp,
        armor: player.armor,
        alive: player.alive,
        weaponId: player.weaponId,
      },
      playerId
    );
  } else if (type === 'vehicle_sync') {
    const vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : '';
    if (!vehicleId) return;
    broadcast(
      room,
      {
        type: 'vehicle_sync',
        vehicleId,
        x: clampNum(msg.x, -212, 212, 0),
        y: clampNum(msg.y, -2, 120, 0),
        z: clampNum(msg.z, -212, 212, 0),
        yaw: clampNum(msg.yaw, -Math.PI * 8, Math.PI * 8, 0),
        altitude: clampNum(msg.altitude, 0, 100, 0),
        driverId: msg.driverId ? playerId : null,
        hp: clampNum(msg.hp, 0, 1000, 300),
        destroyed: Boolean(msg.destroyed),
      },
      playerId
    );
  } else if (type === 'player_shot') {
    broadcast(
      room,
      {
        type: 'remote_shot',
        playerId,
        weaponId: player.weaponId,
        origin: msg.origin,
        target: msg.target,
      },
      playerId
    );
  } else if (type === 'pickup_supply' && (room.mode === 'pvp' || room.mode === 'battle_royale')) {
    if (!player.alive) return;
    const kind = typeof msg.kind === 'string' ? msg.kind : 'medkit';
    if (kind === 'medkit') player.hp = Math.min(player.maxHp, player.hp + 55);
    else if (kind === 'armor') player.armor = Math.min(player.maxArmor, player.armor + 65);
    broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
  } else if (type === 'enemy_hit' && room.mode === 'survival') {
    const enemyId = typeof msg.enemyId === 'string' ? msg.enemyId : '';
    const enemy = room.enemies.get(enemyId);
    if (!enemy || !enemy.alive) return;
    const dmg = clampNum(msg.damage, 1, 600, 25);
    enemy.hp = Math.max(0, enemy.hp - dmg);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      player.kills += 1;
      player.score += enemy.role.startsWith('boss_') ? 1500 : 120;
    }
    broadcast(room, {
      type: 'enemy_damaged',
      enemyId,
      hp: enemy.hp,
      alive: enemy.alive,
      attackerId: playerId,
      attackerKills: player.kills,
      attackerScore: player.score,
    });
    const anyAlive = Array.from(room.enemies.values()).some((e) => e.alive);
    if (!anyAlive && room.waveStatus === 'combat') {
      room.waveStatus = 'intermission';
      room.intermissionEndsAt = Date.now() + 5500;
      for (const p of room.players.values()) {
        p.alive = true;
        p.hp = Math.min(p.maxHp, Math.max(p.hp, Math.round(p.maxHp * 0.65)));
      }
      broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
    }
  } else if (type === 'team_skill') {
    const skill = typeof msg.skill === 'string' ? msg.skill : 'heal';
    if (skill === 'heal') {
      if (room.mode === 'survival') {
        for (const p of room.players.values()) {
          if (p.alive) p.hp = Math.min(p.maxHp, p.hp + 60);
        }
      } else if (player.alive) {
        player.hp = Math.min(player.maxHp, player.hp + 45);
      }
    } else if (skill === 'shield' && player.alive) {
      player.armor = Math.min(player.maxArmor, player.armor + 65);
    }
    broadcast(room, {
      type: 'skill_triggered',
      playerId,
      playerName: player.name,
      skill,
      players: Array.from(room.players.values()),
    });
  } else if (type === 'prop_damaged') {
    const propId = typeof msg.propId === 'string' ? msg.propId.slice(0, 48) : '';
    if (!propId) return;
    broadcast(
      room,
      {
        type: 'prop_damaged',
        propId,
        damage: clampNum(msg.damage, 1, 500, 35),
        destroyed: Boolean(msg.destroyed),
        attackerId: playerId,
      },
      playerId
    );
  } else if (type === 'frag_throw') {
    broadcast(
      room,
      {
        type: 'frag_throw',
        playerId,
        origin: msg.origin,
        vel: msg.vel,
      },
      playerId
    );
  } else if (type === 'airstrike_call') {
    broadcast(room, {
      type: 'airstrike_call',
      playerId,
      playerName: player.name,
      targetX: clampNum(msg.targetX, -205, 205, 0),
      targetZ: clampNum(msg.targetZ, -205, 205, 0),
    });
  } else if (type === 'restart_survival') {
    room.round = 1;
    room.zoneRadius = 210;
    room.zonePhase = 1;
    room.nextShrinkAt = Date.now() + 26000;
    room.winnerName = null;
    room.waveStatus = 'combat';
    let idx = 0;
    for (const p of room.players.values()) {
      const sp = ARENA_SPAWN_RING[idx % ARENA_SPAWN_RING.length];
      if (room.mode !== 'survival') {
        p.x = sp[0];
        p.z = sp[1];
      }
      p.alive = true;
      p.hp = p.maxHp;
      p.armor = p.maxArmor;
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.respawnAt = 0;
      idx++;
    }
    if (room.mode === 'survival') spawnWaveEnemies(room, 1);
    broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
  } else if (
    (type === 'ar_hit' || type === 'pvp_hit') &&
    (room.mode === 'ar_duel' || room.mode === 'pvp' || room.mode === 'battle_royale')
  ) {
    if (!player.alive) return;
    const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
    const target =
      (targetId && room.players.get(targetId)) ||
      (room.mode === 'ar_duel'
        ? Array.from(room.players.values()).find((p) => p.id !== playerId && p.alive)
        : undefined);
    if (!target || !target.alive || target.id === playerId) return;

    const rawDamage = clampNum(msg.damage, 5, 220, 28);
    const isHeadshot = Boolean(msg.isHeadshot);
    const armorPen = clampNum(msg.armorPen, 0.7, 1.5, 1.0);
    const totalDmg = Math.round(rawDamage * (isHeadshot ? 1.55 : 1.0));

    let armorLost = 0;
    let hpLost = 0;
    if (target.armor > 0) {
      const absorbed = Math.min(target.armor, Math.round(totalDmg * (0.75 / armorPen)));
      target.armor = Math.max(0, target.armor - absorbed);
      armorLost = absorbed;
      const remaining = Math.max(0, totalDmg - absorbed);
      hpLost = Math.min(target.hp, remaining);
      target.hp = Math.max(0, target.hp - hpLost);
    } else {
      hpLost = Math.min(target.hp, totalDmg);
      target.hp = Math.max(0, target.hp - hpLost);
    }

    let eliminated = false;
    if (target.hp <= 0) {
      target.alive = false;
      target.deaths += 1;
      target.respawnAt = room.mode === 'battle_royale' ? 0 : Date.now() + 3400;
      player.kills += 1;
      player.score += 250;
      eliminated = true;

      if (room.mode === 'battle_royale') {
        const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
        if (room.players.size >= 2 && alivePlayers.length === 1) {
          room.waveStatus = 'gameover';
          room.winnerName = alivePlayers[0].name;
        }
      }
    }

    broadcast(room, {
      type: 'ar_damage_event',
      attackerId: playerId,
      attackerName: player.name,
      targetId: target.id,
      targetName: target.name,
      armorLost,
      hpLost,
      isHeadshot,
      eliminated,
      players: Array.from(room.players.values()),
      winnerName: room.winnerName,
      waveStatus: room.waveStatus,
    });
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, lan: true }));
    return;
  }

  if (reqPath === '/api/rooms') {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => ({
        code: r.code,
        mode: r.mode,
        players: r.players.size,
        maxPlayers: maxPlayersForMode(r.mode),
        round: r.round,
        bestRound: r.bestRound,
        playerNames: Array.from(r.players.values()).map((p) => p.name),
      }));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ rooms: publicRooms }));
    return;
  }

  // Optional static serving from ./dist so players without APK can open Chrome directly on Hotspot
  if (fs.existsSync(DIST_DIR)) {
    const safeRel = path.normalize(reqPath === '/' ? 'index.html' : reqPath).replace(/^(\.\.[/\\])+/, '');
    let targetFile = path.join(DIST_DIR, safeRel);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(DIST_DIR, 'index.html');
    }
    if (fs.existsSync(targetFile)) {
      const ext = path.extname(targetFile).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(targetFile).pipe(res);
      return;
    }
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Sector Cero Hotspot LAN Server OK (conecta tus APK usando esta IP y puerto ' + PORT + ')');
});

server.on('upgrade', (req, socket) => {
  const reqPath = (req.url || '').split('?')[0];
  if (reqPath !== '/ws') {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key || typeof key !== 'string') {
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );
  socket.setNoDelay(true);

  const playerId = crypto.randomUUID();
  const state = { joinedRoomCode: null };
  const client = { socket, closed: false };
  let rxBuffer = Buffer.alloc(0);
  let fragChunks = [];

  const cleanup = () => {
    if (client.closed) return;
    client.closed = true;
    if (state.joinedRoomCode) {
      const room = rooms.get(state.joinedRoomCode);
      if (room) {
        room.players.delete(playerId);
        room.sockets.delete(playerId);
        if (room.players.size === 0) {
          rooms.delete(state.joinedRoomCode);
        } else {
          broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
        }
      }
    }
  };

  socket.on('data', (chunk) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);
    while (rxBuffer.length >= 2) {
      const b0 = rxBuffer[0];
      const b1 = rxBuffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (rxBuffer.length < 4) return;
        payloadLen = rxBuffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (rxBuffer.length < 10) return;
        payloadLen = Number(rxBuffer.readBigUInt64BE(2));
        offset = 10;
      }

      if (payloadLen > 128 * 1024) {
        socket.destroy();
        cleanup();
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (rxBuffer.length < offset + maskLen + payloadLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = rxBuffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(rxBuffer.subarray(offset, offset + payloadLen));
      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }
      rxBuffer = rxBuffer.subarray(offset + payloadLen);

      if (opcode === 0x8) {
        try {
          socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
        } catch {
          // ignore
        }
        socket.end();
        cleanup();
        return;
      }
      if (opcode === 0x9) {
        try {
          socket.write(encodeWsFrame(0xA, payload));
        } catch {
          // ignore
        }
        continue;
      }
      if (opcode === 0xA) continue;

      if (opcode === 0x1 || opcode === 0x0) {
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks).toString('utf8');
          fragChunks = [];
          handleMessage(client, playerId, state, full);
        }
      }
    }
  });

  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > 30 * 60 * 1000 && room.players.size === 0) {
      rooms.delete(code);
      continue;
    }
    if (room.mode === 'survival') {
      if (room.waveStatus === 'intermission' && now >= room.intermissionEndsAt) {
        room.round += 1;
        spawnWaveEnemies(room, room.round);
        broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
      } else if (room.waveStatus === 'combat' && room.players.size > 0) {
        const anyPlayerAlive = Array.from(room.players.values()).some((p) => p.alive);
        if (!anyPlayerAlive) {
          room.waveStatus = 'gameover';
          broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
        }
      }
    } else if (room.mode === 'ar_duel' || room.mode === 'pvp') {
      let changed = false;
      for (const p of room.players.values()) {
        if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
          const sp = ARENA_SPAWN_RING[crypto.randomInt(0, ARENA_SPAWN_RING.length)];
          p.x = sp[0];
          p.z = sp[1];
          p.alive = true;
          p.hp = p.maxHp;
          p.armor = p.maxArmor;
          p.respawnAt = 0;
          changed = true;
        }
      }
      if (changed) broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
    } else if (room.mode === 'battle_royale' && room.waveStatus === 'combat') {
      let changed = false;
      if (now >= room.nextShrinkAt && room.zoneRadius > 18) {
        room.zoneRadius = Math.max(18, room.zoneRadius - 26);
        room.zonePhase += 1;
        room.nextShrinkAt = now + 20000;
        changed = true;
      }
      for (const p of room.players.values()) {
        if (!p.alive) continue;
        const dist = Math.hypot(p.x, p.z);
        if (dist > room.zoneRadius) {
          p.hp = Math.max(0, p.hp - 4);
          changed = true;
          if (p.hp <= 0) {
            p.alive = false;
            p.deaths += 1;
          }
        }
      }
      if (changed) {
        const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
        if (room.players.size >= 2 && alivePlayers.length === 1) {
          room.waveStatus = 'gameover';
          room.winnerName = alivePlayers[0].name;
        }
        broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
      }
    }
  }
}, 600);

function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        ips.push({ iface: name, address: entry.address });
      }
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanAddresses();
  console.log('\n====================================================');
  console.log('  SECTOR CERO · SERVIDOR HOTSPOT / RED LOCAL (SIN RED)');
  console.log('====================================================');
  console.log(`  Localhost: http://127.0.0.1:${PORT}`);
  if (ips.length === 0) {
    console.log(`  Hotspot Android típico: http://192.168.43.1:${PORT}`);
  } else {
    for (const item of ips) {
      console.log(`  [${item.iface}] -> http://${item.address}:${PORT}`);
    }
  }
  console.log('  En el APK de tus amigos: abre Multijugador -> Buscar en Hotspot');
  console.log('  O escribe una de las IP anteriores arriba.');
  console.log('====================================================\n');
});
