import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type RoomMode = 'survival' | 'ar_duel';

interface ServerPlayer {
  id: string;
  name: string;
  rpgClass: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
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
  players: Map<string, ServerPlayer>;
  enemies: Map<string, ServerEnemy>;
  sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, RoomState>();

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

const ARENA_SPAWN_RING: [number, number][] = [
  [-16, -24],
  [16, -24],
  [-22, -4],
  [22, -4],
  [-18, 18],
  [18, 18],
  [0, -26],
  [0, 24],
];

function spawnWaveEnemies(room: RoomState, round: number) {
  room.enemies.clear();
  const baseCount = Math.min(18, 4 + round * 2);
  const isBossRound = round % 3 === 0;

  for (let i = 0; i < baseCount; i++) {
    const pt = ARENA_SPAWN_RING[i % ARENA_SPAWN_RING.length];
    const jitterX = (Math.random() - 0.5) * 4.5;
    const jitterZ = (Math.random() - 0.5) * 4.5;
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
      z: -24,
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
    players: Array.from(room.players.values()),
    enemies: Array.from(room.enemies.values()),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values()).map((r) => ({
      code: r.code,
      mode: r.mode,
      players: r.players.size,
      round: r.round,
      bestRound: r.bestRound,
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

  wss.on('connection', (ws) => {
    let joinedRoomCode: string | null = null;
    let playerId: string = crypto.randomUUID();

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'join_room') {
        const mode: RoomMode = msg.mode === 'ar_duel' ? 'ar_duel' : 'survival';
        const requestedCode = sanitizeRoomCode(msg.roomCode);
        const createNew = Boolean(msg.createNew) || !requestedCode;
        const code = createNew ? requestedCode || generateRoomCode() : requestedCode;

        let room = rooms.get(code);
        if (!room) {
          if (!createNew && requestedCode) {
            ws.send(JSON.stringify({ type: 'error', message: 'Sala no encontrada. Verifica el código.' }));
            return;
          }
          room = {
            code,
            mode,
            createdAt: Date.now(),
            lastActivity: Date.now(),
            round: 1,
            bestRound: 1,
            waveStatus: 'combat',
            intermissionEndsAt: 0,
            players: new Map(),
            enemies: new Map(),
            sockets: new Map(),
          };
          if (mode === 'survival') {
            spawnWaveEnemies(room, 1);
          }
          rooms.set(code, room);
        } else if (room.mode !== mode) {
          ws.send(JSON.stringify({ type: 'error', message: 'Esa sala pertenece a otro modo de juego.' }));
          return;
        }

        if (room.players.size >= 4) {
          ws.send(JSON.stringify({ type: 'error', message: 'La sala está llena (máximo 4 jugadores).' }));
          return;
        }

        joinedRoomCode = room.code;
        const maxHp = clampNum(msg.maxHp, 80, 350, 120);
        const maxArmor = clampNum(msg.maxArmor, 40, 300, 100);
        const player: ServerPlayer = {
          id: playerId,
          name: sanitizeName(msg.playerName),
          rpgClass: typeof msg.rpgClass === 'string' ? msg.rpgClass.slice(0, 20) : 'vanguardia',
          weaponId: typeof msg.weaponId === 'string' ? msg.weaponId.slice(0, 24) : 'mp5a3',
          x: (room.players.size - 1) * 2.2,
          y: 1.68,
          z: 14,
          yaw: 0,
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
        player.x = clampNum(msg.x, -45, 45, player.x);
        player.y = clampNum(msg.y, 0.5, 10, player.y);
        player.z = clampNum(msg.z, -45, 45, player.z);
        player.yaw = clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);
        if (typeof msg.weaponId === 'string') {
          player.weaponId = msg.weaponId.slice(0, 24);
        }
        if (typeof msg.hp === 'number') {
          player.hp = clampNum(msg.hp, 0, player.maxHp, player.hp);
        }
        if (typeof msg.armor === 'number') {
          player.armor = clampNum(msg.armor, 0, player.maxArmor, player.armor);
        }
        if (typeof msg.alive === 'boolean') {
          player.alive = msg.alive;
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
            hp: player.hp,
            armor: player.armor,
            alive: player.alive,
            weaponId: player.weaponId,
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

        // Check wave clear
        const anyAlive = Array.from(room.enemies.values()).some((e) => e.alive);
        if (!anyAlive && room.waveStatus === 'combat') {
          room.waveStatus = 'intermission';
          room.intermissionEndsAt = Date.now() + 5500;
          // Revive downed teammates at round clear
          for (const p of room.players.values()) {
            p.alive = true;
            p.hp = Math.min(p.maxHp, Math.max(p.hp, Math.round(p.maxHp * 0.65)));
          }
          broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
        }
      } else if (type === 'team_skill' && room.mode === 'survival') {
        const skill = typeof msg.skill === 'string' ? msg.skill : 'heal';
        if (skill === 'heal') {
          for (const p of room.players.values()) {
            if (p.alive) p.hp = Math.min(p.maxHp, p.hp + 60);
          }
        } else if (skill === 'shield') {
          player.armor = Math.min(player.maxArmor, player.armor + 80);
        }
        broadcast(room, {
          type: 'skill_triggered',
          playerId,
          playerName: player.name,
          skill,
          players: Array.from(room.players.values()),
        });
      } else if (type === 'restart_survival' && room.mode === 'survival') {
        room.round = 1;
        for (const p of room.players.values()) {
          p.alive = true;
          p.hp = p.maxHp;
          p.armor = p.maxArmor;
          p.kills = 0;
          p.score = 0;
        }
        spawnWaveEnemies(room, 1);
        broadcast(room, { type: 'room_sync', room: serializeRoom(room) });
      } else if (type === 'ar_hit' && room.mode === 'ar_duel') {
        // Deduct damage from Friend's Armor (Blindaje) FIRST, then Health (Vida)!
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target =
          (targetId && room.players.get(targetId)) ||
          Array.from(room.players.values()).find((p) => p.id !== playerId && p.alive);
        if (!target || !target.alive) return;

        const rawDamage = clampNum(msg.damage, 5, 160, 28);
        const isHeadshot = Boolean(msg.isHeadshot);
        const armorPen = clampNum(msg.armorPen, 0.7, 1.5, 1.0);
        const totalDmg = Math.round(rawDamage * (isHeadshot ? 1.55 : 1.0));

        let armorLost = 0;
        let hpLost = 0;
        if (target.armor > 0) {
          // Armor absorbs 75% of hit, while 25% + overflow penetrates to HP
          const absorbed = Math.min(target.armor, Math.round(totalDmg * (0.78 / armorPen)));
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
          target.respawnAt = Date.now() + 3500;
          player.kills += 1;
          player.score += 250;
          eliminated = true;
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

  // Periodic Room Tick (intermission progression, AR respawns, cleanup)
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
      } else if (room.mode === 'ar_duel') {
        let changed = false;
        for (const p of room.players.values()) {
          if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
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
      }
    }
  }, 400);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
