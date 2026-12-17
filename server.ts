import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type RoomMode = 'survival' | 'pvp' | 'battle_royale' | 'ar_duel';

interface ServerPlayer {
  id: string;
  name: string;
  rpgClass: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  crouching: boolean;
  covering: boolean;
  vehicleId: string | null;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  respawnAt: number;
}

interface ServerEnemy {
  id: string;
  role: 'assault' | 'heavy' | 'sniper' | 'commander' | 'boss_juggernaut' | 'boss_titan';
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  bossName?: string;
}

interface RoomState {
  code: string;
  mode: RoomMode;
  createdAt: number;
  lastActivity: number;
  round: number;
  bestRound: number;
  waveStatus: 'combat' | 'intermission' | 'gameover';
  intermissionEndsAt: number;
  zoneRadius: number;
  zonePhase: number;
  nextShrinkAt: number;
  winnerName: string | null;
  players: Map<string, ServerPlayer>;
  enemies: Map<string, ServerEnemy>;
  sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, RoomState>();

const ARENA_SPAWN_RING: [number, number][] = [
  [-80, -175],
  [120, -168],
  [-175, -20],
  [175, 20],
  [-125, 155],
  [130, 158],
  [0, -182],
  [0, 178],
];

function maxPlayersForMode(mode: RoomMode): number {
  return mode === 'pvp' || mode === 'battle_royale' ? 8 : 4;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Operador';
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, 18);
  return cleaned || 'Operador';
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function parseMode(raw: unknown): RoomMode {
  if (raw === 'ar_duel' || raw === 'pvp' || raw === 'battle_royale') return raw;
  return 'survival';
}

function generateRoomCode(): string {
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

function spawnWaveEnemies(room: RoomState, round: number) {
  room.enemies.clear();
  const baseCount = Math.min(18, 4 + round * 2);
  const isBossRound = round % 3 === 0;

  for (let i = 0; i < baseCount; i++) {
    const pt = ARENA_SPAWN_RING[i % ARENA_SPAWN_RING.length];
    const jitterX = (Math.random() - 0.5) * 9.0;
    const jitterZ = (Math.random() - 0.5) * 9.0;
    let role: ServerEnemy['role'] = 'assault';
    if (round >= 2 && i % 4 === 1) role = 'heavy';
    if (round >= 3 && i % 5 === 2) role = 'sniper';
    if (round >= 4 && i === 0) role = 'commander';

    const hpScale = 1 + (round - 1) * 0.16;
    const baseHp =
      role === 'commander' ? 280 : role === 'heavy' ? 175 : role === 'sniper' ? 105 : 115;
    const maxHp = Math.round(baseHp * hpScale);

    const id = `r${round}_e${i}_${crypto.randomInt(100, 999)}`;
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

function broadcast(room: RoomState, payload: unknown, exceptPlayerId?: string) {
  const msg = JSON.stringify(payload);
  for (const [pid, ws] of room.sockets.entries()) {
    if (exceptPlayerId && pid === exceptPlayerId) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function serializeRoom(room: RoomState) {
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

function createRoom(code: string, mode: RoomMode): RoomState {
  const room: RoomState = {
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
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
    res.json({ rooms: publicRooms });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? request.url.split('?')[0] : '';
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws, req) => {
    req.socket?.setNoDelay?.(true);
    let joinedRoomCode: string | null = null;
    const playerId: string = crypto.randomUUID();

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (type === 'join_room') {
        const mode = parseMode(msg.mode);
        const quickMatch = Boolean(msg.quickMatch);
        const requestedCode = sanitizeRoomCode(msg.roomCode);
        const createNew = Boolean(msg.createNew) || (!requestedCode && !quickMatch);

        let room: RoomState | undefined;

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
              ws.send(JSON.stringify({ type: 'error', message: 'Sala no encontrada. Verifica el código o usa Partida Rápida.' }));
              return;
            }
            room = createRoom(code, mode);
          } else if (room.mode !== mode) {
            ws.send(JSON.stringify({ type: 'error', message: `Esa sala está en modo ${room.mode.toUpperCase()}.` }));
            return;
          }
        }

        if (room.players.size >= maxPlayersForMode(room.mode)) {
          ws.send(JSON.stringify({ type: 'error', message: 'La sala está llena.' }));
          return;
        }

        joinedRoomCode = room.code;
        const maxHp = clampNum(msg.maxHp, 80, 350, 120);
        const maxArmor = clampNum(msg.maxArmor, 40, 300, 100);
        const spawnPt = ARENA_SPAWN_RING[room.players.size % ARENA_SPAWN_RING.length];
        const spawnX = room.mode === 'survival' ? (room.players.size - 1) * 2.2 : spawnPt[0];
        const spawnZ = room.mode === 'survival' ? 14 : spawnPt[1];

        const player: ServerPlayer = {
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
        room.sockets.set(playerId, ws);
        room.lastActivity = Date.now();

        ws.send(
          JSON.stringify({
            type: 'joined',
            playerId,
            room: serializeRoom(room),
          })
        );
        broadcast(room, { type: 'room_sync', room: serializeRoom(room) }, playerId);
        return;
      }

      if (!joinedRoomCode) return;
      const room = rooms.get(joinedRoomCode);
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
        // In Co-op survival, client reports survival HP; in PvP/BR, server is authoritative on HP!
        if (room.mode === 'survival') {
          if (typeof msg.hp === 'number') {
            player.hp = clampNum(msg.hp, 0, player.maxHp, player.hp);
          }
          if (typeof msg.armor === 'number') {
            player.armor = clampNum(msg.armor, 0, player.maxArmor, player.armor);
          }
          if (typeof msg.alive === 'boolean') {
            player.alive = msg.alive;
          }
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
        if (kind === 'medkit') {
          player.hp = Math.min(player.maxHp, player.hp + 55);
        } else if (kind === 'armor') {
          player.armor = Math.min(player.maxArmor, player.armor + 65);
        }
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
        if (room.mode === 'survival') {
          spawnWaveEnemies(room, 1);
        }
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
    });

    ws.on('close', () => {
      if (!joinedRoomCode) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;
      room.players.delete(playerId);
      room.sockets.delete(playerId);
      if (room.players.size === 0) {
        rooms.delete(joinedRoomCode);
      } else {
        broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
      }
    });
  });

  // Periodic Room Tick (intermissions, PvP respawns, BR shrinking storm zone)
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
        if (changed) {
          broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
        }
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

  if (!IS_PROD) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        ws: disableHmr ? false : { server },
      },
      appType: 'spa',
    });
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send([
          'const sheetsMap = new Map();',
          'export class ErrorOverlay extends HTMLElement {}',
          'export function createHotContext() {',
          '  return { data: {}, accept() {}, acceptExports() {}, dispose() {}, prune() {}, invalidate() {}, decline() {}, on() {}, off() {}, send() {} };',
          '}',
          'export function injectQuery(url) { return url; }',
          'export function updateStyle(id, content) {',
          '  let style = sheetsMap.get(id);',
          '  if (!style) {',
          '    style = document.createElement("style");',
          '    style.setAttribute("type", "text/css");',
          '    style.setAttribute("data-vite-dev-id", id);',
          '    document.head.appendChild(style);',
          '    sheetsMap.set(id, style);',
          '  }',
          '  if (style.textContent !== content) style.textContent = content;',
          '}',
          'export function removeStyle(id) {',
          '  const style = sheetsMap.get(id);',
          '  if (style) { style.remove(); sheetsMap.delete(id); }',
          '}',
        ].join('\n'));
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sector Cero server running on http://0.0.0.0:${PORT}`);
    const ifaces = os.networkInterfaces();
    for (const [iface, entries] of Object.entries(ifaces)) {
      for (const entry of entries || []) {
        if (entry.family === 'IPv4' && !entry.internal) {
          console.log(`  LAN / Hotspot [${iface}]: http://${entry.address}:${PORT}`);
        }
      }
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
