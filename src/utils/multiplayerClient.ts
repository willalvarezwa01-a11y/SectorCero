import { ArenaMode, EnemyRole } from '../types/game';

export type RoomMode = ArenaMode | 'ar_duel';

export interface PublicRoomSummary {
  code: string;
  mode: RoomMode;
  players: number;
  maxPlayers: number;
  round: number;
  bestRound: number;
  playerNames: string[];
}

export interface NetPlayer {
  id: string;
  name: string;
  rpgClass: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  crouching?: boolean;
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

export interface NetEnemy {
  id: string;
  role: EnemyRole;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  bossName?: string;
}

export interface NetRoomState {
  code: string;
  mode: RoomMode;
  round: number;
  bestRound: number;
  waveStatus: 'combat' | 'intermission' | 'gameover';
  intermissionEndsAt: number;
  zoneRadius?: number;
  zonePhase?: number;
  winnerName?: string | null;
  players: NetPlayer[];
  enemies: NetEnemy[];
}

export type ServerEvent =
  | { type: 'joined'; playerId: string; room: NetRoomState }
  | { type: 'room_sync'; room: NetRoomState }
  | {
      type: 'player_moved';
      playerId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      crouching?: boolean;
      hp: number;
      armor: number;
      alive: boolean;
      weaponId: string;
    }
  | {
      type: 'remote_shot';
      playerId: string;
      weaponId: string;
      origin?: [number, number, number];
      target?: [number, number, number];
    }
  | {
      type: 'enemy_damaged';
      enemyId: string;
      hp: number;
      alive: boolean;
      attackerId: string;
      attackerKills: number;
      attackerScore: number;
    }
  | {
      type: 'skill_triggered';
      playerId: string;
      playerName: string;
      skill: string;
      players: NetPlayer[];
    }
  | {
      type: 'ar_damage_event';
      attackerId: string;
      attackerName: string;
      targetId: string;
      targetName: string;
      armorLost: number;
      hpLost: number;
      isHeadshot: boolean;
      eliminated: boolean;
      players: NetPlayer[];
      winnerName?: string | null;
      waveStatus?: 'combat' | 'intermission' | 'gameover';
    }
  | {
      type: 'prop_damaged';
      propId: string;
      damage: number;
      destroyed: boolean;
      attackerId: string;
    }
  | {
      type: 'frag_throw';
      playerId: string;
      origin: [number, number, number];
      vel: [number, number, number];
    }
  | {
      type: 'airstrike_call';
      playerId: string;
      playerName: string;
      targetX: number;
      targetZ: number;
    }
  | { type: 'pong'; ts: number }
  | { type: 'error'; message: string };

const DEFAULT_PUBLIC_CLOUD_SERVER =
  'https://ais-pre-7gxzmygq4zjp5hmjsxq7es-800205625901.us-west2.run.app';

export function resolveHttpUrl(customServerUrl?: string): string {
  const raw = (customServerUrl || '').trim();
  if (raw) {
    try {
      const normalized = raw.startsWith('http') || raw.startsWith('ws') ? raw : `https://${raw}`;
      const u = new URL(normalized);
      const httpProto = u.protocol === 'wss:' || u.protocol === 'https:' ? 'https:' : 'http:';
      return `${httpProto}//${u.host}`;
    } catch {
      // Fallback below
    }
  }

  if (typeof window !== 'undefined' && window.location.host) {
    const isCapacitorLocal =
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:' ||
      (window.location.hostname === 'localhost' && !window.location.port);
    if (!isCapacitorLocal) {
      return `${window.location.protocol}//${window.location.host}`;
    }
  }
  return DEFAULT_PUBLIC_CLOUD_SERVER;
}

export function resolveWsUrl(customServerUrl?: string): string {
  const httpBase = resolveHttpUrl(customServerUrl);
  const u = new URL(httpBase);
  const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${u.host}/ws`;
}

export async function fetchPublicRooms(customServerUrl?: string): Promise<PublicRoomSummary[]> {
  try {
    const base = resolveHttpUrl(customServerUrl);
    const res = await fetch(`${base}/api/rooms`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<(evt: ServerEvent) => void>();
  private statusListeners = new Set<(connected: boolean) => void>();
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private manualClose = false;
  private reconnectAttempts = 0;

  public connect(
    customServerUrl: string | undefined,
    joinPayload: {
      mode: RoomMode;
      roomCode?: string;
      createNew?: boolean;
      quickMatch?: boolean;
      playerName: string;
      rpgClass: string;
      weaponId: string;
      maxHp: number;
      maxArmor: number;
    }
  ) {
    this.disconnect();
    this.manualClose = false;
    this.reconnectAttempts = 0;
    this.openSocket(customServerUrl, joinPayload);
  }

  private openSocket(
    customServerUrl: string | undefined,
    joinPayload: {
      mode: RoomMode;
      roomCode?: string;
      createNew?: boolean;
      quickMatch?: boolean;
      playerName: string;
      rpgClass: string;
      weaponId: string;
      maxHp: number;
      maxArmor: number;
    }
  ) {
    const url = resolveWsUrl(customServerUrl);
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.statusListeners.forEach((fn) => fn(true));
      this.send({ type: 'join_room', ...joinPayload });

      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping' });
      }, 8000);
    };

    socket.onmessage = (e) => {
      try {
        const evt = JSON.parse(String(e.data)) as ServerEvent;
        if (evt.type === 'pong') return;
        this.listeners.forEach((fn) => fn(evt));
      } catch {
        // Ignore malformed packets
      }
    };

    socket.onerror = () => {
      if (this.reconnectAttempts === 0) {
        this.listeners.forEach((fn) =>
          fn({
            type: 'error',
            message: 'Reconectando al servidor online...',
          })
        );
      }
    };

    socket.onclose = () => {
      this.statusListeners.forEach((fn) => fn(false));
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.manualClose && this.reconnectAttempts < 3) {
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => {
          if (!this.manualClose) {
            this.openSocket(customServerUrl, joinPayload);
          }
        }, 1400 * this.reconnectAttempts);
      }
    };
  }

  public send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public onEvent(fn: (evt: ServerEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public onStatus(fn: (connected: boolean) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  public disconnect() {
    this.manualClose = true;
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }
  }
}
