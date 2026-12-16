import { EnemyRole } from '../types/game';

export type RoomMode = 'survival' | 'ar_duel';

export interface NetPlayer {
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
    }
  | { type: 'error'; message: string };

export function resolveWsUrl(customServerUrl?: string): string {
  const raw = (customServerUrl || '').trim();
  if (raw) {
    try {
      const normalized = raw.startsWith('http') || raw.startsWith('ws') ? raw : `https://${raw}`;
      const u = new URL(normalized);
      const wsProto = u.protocol === 'https:' || u.protocol === 'wss:' ? 'wss:' : 'ws:';
      return `${wsProto}//${u.host}/ws`;
    } catch {
      // Fallback to location below
    }
  }

  if (typeof window !== 'undefined' && window.location.host) {
    const isCapacitorLocal =
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:' ||
      (window.location.hostname === 'localhost' && !window.location.port);
    if (!isCapacitorLocal) {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${window.location.host}/ws`;
    }
  }
  return 'ws://10.0.2.2:3000/ws';
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<(evt: ServerEvent) => void>();
  private statusListeners = new Set<(connected: boolean) => void>();

  public connect(
    customServerUrl: string | undefined,
    joinPayload: {
      mode: RoomMode;
      roomCode?: string;
      createNew?: boolean;
      playerName: string;
      rpgClass: string;
      weaponId: string;
      maxHp: number;
      maxArmor: number;
    }
  ) {
    this.disconnect();
    const url = resolveWsUrl(customServerUrl);
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      this.statusListeners.forEach((fn) => fn(true));
      this.send({ type: 'join_room', ...joinPayload });
    };

    socket.onmessage = (e) => {
      try {
        const evt = JSON.parse(String(e.data)) as ServerEvent;
        this.listeners.forEach((fn) => fn(evt));
      } catch {
        // Ignore malformed packets
      }
    };

    socket.onerror = () => {
      this.listeners.forEach((fn) =>
        fn({
          type: 'error',
          message: 'No se pudo conectar al servidor online. Verifica la URL o la red.',
        })
      );
    };

    socket.onclose = () => {
      this.statusListeners.forEach((fn) => fn(false));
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
