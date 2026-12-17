import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Crosshair,
  Flame,
  Home,
  Move,
  Pause,
  Radar,
  RotateCcw,
  RotateCw,
  Shield,
  ShoppingBag,
  Sliders,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { RPG_CLASSES } from '../data/rpg';
import {
  ActiveBossHud,
  ArenaMode,
  CustomHudLayout,
  GearTier,
  HudControlId,
  OpticId,
  RpgClassId,
  VehicleKind,
  WeatherType,
} from '../types/game';
import { NetPlayer } from '../utils/multiplayerClient';
import { DEFAULT_HUD_LAYOUT } from '../utils/storage';
import { getShortWeaponName } from '../data/weapons';

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'enemy' | 'ally' | 'loot' | 'boss';
}

export interface SurvivalHudState {
  arenaMode: ArenaMode;
  round: number;
  waveStatus: 'combat' | 'intermission' | 'gameover';
  enemiesRemaining: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  maxAmmo: number;
  reserveAmmo: number;
  maxReserveAmmo: number;
  helmetLevel: GearTier;
  helmetHp: number;
  maxHelmetHp: number;
  vestLevel: GearTier;
  packLevel: GearTier;
  isReloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isCovering: boolean;
  nearCover: boolean;
  activeSlot: 'primary' | 'secondary' | 'rpg';
  weaponName: string;
  optic: OpticId;
  kills: number;
  score: number;
  matchCredits: number;
  skillCooldownLeft: number;
  skillActiveLeft: number;
  damageFlash: number;
  hitMarkerType: 'none' | 'normal' | 'headshot' | 'kill';
  targetLocked: boolean;
  alertMessage: string | null;
  activeBoss: ActiveBossHud | null;
  roomCode: string | null;
  connected: boolean;
  connectedPlayers: NetPlayer[];
  projectedEntities: {
    id: string;
    name: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    armor?: number;
    alive: boolean;
    isEnemy: boolean;
  }[];
  zoneRadius: number;
  zonePhase: number;
  outsideZone: boolean;
  winnerName: string | null;
  killFeed: string[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  radarBlips: RadarBlip[];
  grenadeCount: number;
  streakKills: number;
  uavActiveLeft: number;
  airstrikeReady: boolean;
  crosshairSpread: number;
  damageAngleDeg: number | null;
  medalBanner: string | null;
  weather: WeatherType;
  timeOfDayHours: number;
  timeLabel: string;
  lightningFlash: number;
  nearVehicleName: string | null;
  inVehicle: {
    kind: VehicleKind;
    name: string;
    hp: number;
    maxHp: number;
    speedKmh: number;
    altitude: number;
  } | null;
  musicEnabled: boolean;
}

export interface SurvivalControlsHandle {
  setMoveStick: (dx: number, dy: number) => void;
  setSprint: (sprinting: boolean) => void;
  triggerJump: () => void;
  toggleCrouch: () => void;
  toggleCover: () => void;
  toggleVehicle: () => void;
  setHeliAltitudeInput: (dir: -1 | 0 | 1) => void;
  applyLookDelta: (dx: number, dy: number) => void;
  setFiring: (firing: boolean) => void;
  toggleAds: () => void;
  triggerReload: () => void;
  triggerInspect: () => void;
  throwGrenade: () => void;
  triggerStreak: () => void;
  switchSlot: (slot: 'primary' | 'secondary' | 'rpg') => void;
  triggerSkill: () => void;
  buySupply: (item: 'medkit' | 'armor' | 'ammo' | 'rpg_ammo' | 'grenade' | 'vest' | 'helmet' | 'pack') => boolean;
  cycleWeather: () => void;
  cycleTimeOfDay: () => void;
  toggleMusic: () => void;
  restartMatch: () => void;
  setAutoFire: (enabled: boolean) => void;
}

interface SurvivalHUDProps {
  hud: SurvivalHudState;
  rpgClass: RpgClassId;
  primaryWeaponId: string;
  secondaryWeaponId: string;
  isOnline: boolean;
  hudLayout: CustomHudLayout;
  autoFire: boolean;
  onSaveHudSettings: (layout: CustomHudLayout, autoFire: boolean) => void;
  controlsRef: React.RefObject<SurvivalControlsHandle | null>;
  muted: boolean;
  onToggleMute: () => void;
  onExit: () => void;
}

const CONTROL_LABELS: Record<HudControlId, string> = {
  joystick: 'Joystick',
  fire: 'Disparar (Derecha)',
  fireLeft: 'Disparar (Izquierda)',
  ads: 'Apuntar (Mira)',
  reload: 'Recargar',
  jump: 'Saltar',
  crouch: 'Agachar / Deslizar',
  cover: 'Cubrirse',
  sprint: 'Correr',
  skill: 'Habilidad RPG',
  weapons: 'Armas + Munición',
  grenade: 'Granada Frag',
  streak: 'Racha (UAV / Ataque)',
};

export function SurvivalHUD({
  hud,
  rpgClass,
  primaryWeaponId,
  secondaryWeaponId,
  isOnline,
  hudLayout,
  autoFire,
  onSaveHudSettings,
  controlsRef,
  muted,
  onToggleMute,
  onExit,
}: SurvivalHUDProps) {
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [shopOpen, setShopOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // CoD Mobile HUD Layout Editor state
  const [editingLayout, setEditingLayout] = useState(false);
  const [draftLayout, setDraftLayout] = useState<CustomHudLayout>(hudLayout);
  const [draftAutoFire, setDraftAutoFire] = useState(autoFire);
  const [selectedControl, setSelectedControl] = useState<HudControlId>('fire');
  const layoutDragRef = useRef<{
    control: HudControlId | null;
    pointerId: number | null;
  }>({ control: null, pointerId: null });

  const stickPointerRef = useRef<{ id: number | null; cx: number; cy: number }>({
    id: null,
    cx: 0,
    cy: 0,
  });
  const fireDragRef = useRef<{ id: number | null; lastX: number; lastY: number }>({
    id: null,
    lastX: 0,
    lastY: 0,
  });
  const fireLeftDragRef = useRef<{ id: number | null; lastX: number; lastY: number }>({
    id: null,
    lastX: 0,
    lastY: 0,
  });

  const activeLayout = editingLayout ? draftLayout : hudLayout;
  const cls = RPG_CLASSES[rpgClass];
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armor / Math.max(1, hud.maxArmor)) * 100));
  const skillReady = hud.skillCooldownLeft <= 0.05;

  const handleCopyCode = () => {
    if (!hud.roomCode) return;
    navigator.clipboard?.writeText(hud.roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const openLayoutEditor = () => {
    setDraftLayout(hudLayout);
    setDraftAutoFire(autoFire);
    setPaused(false);
    setEditingLayout(true);
  };

  const makeDraggableStyle = (id: HudControlId): React.CSSProperties => {
    const cfg = activeLayout[id] || DEFAULT_HUD_LAYOUT[id];
    return {
      position: 'fixed',
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
      zIndex: editingLayout ? 40 : 12,
    };
  };

  const startControlDrag = (id: HudControlId, e: React.PointerEvent) => {
    if (!editingLayout) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedControl(id);
    layoutDragRef.current = { control: id, pointerId: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveControlDrag = (e: React.PointerEvent) => {
    if (!editingLayout || layoutDragRef.current.pointerId !== e.pointerId || !layoutDragRef.current.control) return;
    e.stopPropagation();
    const id = layoutDragRef.current.control;
    const xPct = Math.max(6, Math.min(94, (e.clientX / Math.max(1, window.innerWidth)) * 100));
    const yPct = Math.max(12, Math.min(94, (e.clientY / Math.max(1, window.innerHeight)) * 100));
    setDraftLayout((prev) => ({
      ...prev,
      [id]: { ...prev[id], xPct: Math.round(xPct * 10) / 10, yPct: Math.round(yPct * 10) / 10 },
    }));
  };

  const endControlDrag = (e: React.PointerEvent) => {
    if (layoutDragRef.current.pointerId === e.pointerId) {
      layoutDragRef.current = { control: null, pointerId: null };
    }
  };

  const editHighlightClass = (id: HudControlId) =>
    editingLayout
      ? `ring-2 ${selectedControl === id ? 'ring-amber-400 bg-amber-500/20' : 'ring-sky-400/70'} rounded-xl`
      : '';

  // Minimap coordinate converter (world radius ~214m -> 44px radar radius)
  const radarScale = 44 / 214;
  const spreadPx = Math.max(3, Math.min(26, hud.crosshairSpread));
  const weatherLabel =
    hud.weather === 'rain'
      ? 'Lluvia'
      : hud.weather === 'fog'
      ? 'Niebla'
      : hud.weather === 'sandstorm'
      ? 'Tormenta Arena'
      : 'Despejado';
  const clockHours = Math.floor(hud.timeOfDayHours) % 24;
  const clockMins = Math.floor((hud.timeOfDayHours - Math.floor(hud.timeOfDayHours)) * 60);
  const clockStr = `${String(clockHours).padStart(2, '0')}:${String(clockMins).padStart(2, '0')}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between select-none touch-none">
      {/* Lightning Flash Overlay */}
      {hud.lightningFlash > 0.05 && (
        <div
          className="pointer-events-none fixed inset-0 bg-white"
          style={{ opacity: Math.min(0.42, hud.lightningFlash * 0.42) }}
        />
      )}

      {/* Damage Red Vignette or Storm Vignette */}
      {(hud.damageFlash > 0.01 || hud.outsideZone) && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: Math.max(hud.damageFlash * 0.78, hud.outsideZone ? 0.55 : 0),
            background:
              'radial-gradient(circle at center, transparent 46%, rgba(220, 38, 38, 0.78) 100%)',
          }}
        />
      )}

      {/* Directional Hit Arc */}
      {hud.damageFlash > 0.08 && hud.damageAngleDeg !== null && (
        <div
          className="pointer-events-none fixed inset-0 flex items-center justify-center"
          style={{ opacity: Math.min(1, hud.damageFlash) }}
        >
          <div
            className="w-44 h-44 rounded-full border-t-[6px] border-t-red-500 border-x-transparent border-b-transparent"
            style={{ transform: `rotate(${hud.damageAngleDeg}deg)` }}
          />
        </div>
      )}

      {/* Active Skill Vignette */}
      {hud.skillActiveLeft > 0 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            border: `2px solid ${cls.accentHex}`,
            boxShadow: `inset 0 0 42px ${cls.accentHex}33`,
          }}
        />
      )}

      {/* Floating 3D Nameplates (Enemies in PvP/BR, Allies in Co-op) */}
      {!editingLayout &&
        hud.projectedEntities.map((ent) => (
          <div
            key={ent.id}
            className="pointer-events-none fixed -translate-x-1/2 -translate-y-full"
            style={{ left: `${ent.x}px`, top: `${ent.y}px` }}
          >
            <div
              className={`px-2 py-0.5 rounded bg-[#090b0f]/88 border text-[10px] font-bold whitespace-nowrap text-center ${
                ent.isEnemy ? 'border-red-500/70 text-red-300' : 'border-sky-400/60 text-sky-300'
              }`}
            >
              {ent.name} {!ent.alive && '(ABATIDO)'}
              <div className="h-1 w-14 bg-slate-800 rounded-sm overflow-hidden mt-0.5 mx-auto">
                <div
                  className={`h-full ${ent.isEnemy ? 'bg-red-500' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.max(0, Math.min(100, (ent.hp / Math.max(1, ent.maxHp)) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        ))}

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-2 safe-area-hud sm:p-4">
        {/* Top Left: Compact Radar Minimap + Vitals */}
        <div className="pointer-events-auto flex items-start gap-2">
          {/* Circular CoD-style Tactical Radar */}
          <div
            className={`relative w-[94px] h-[94px] rounded-full bg-[#090b0f]/88 border-2 overflow-hidden shrink-0 ${
              hud.uavActiveLeft > 0 ? 'border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.45)]' : 'border-white/20'
            }`}
          >
            <div className="absolute inset-0 border border-white/10 rounded-full scale-50" />
            {hud.uavActiveLeft > 0 && (
              <div className="absolute inset-1 rounded-full border border-cyan-400/60 animate-ping" />
            )}
            {hud.arenaMode === 'battle_royale' && (
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/80 bg-sky-500/5"
                style={{
                  width: `${Math.max(12, Math.min(92, hud.zoneRadius * 2 * radarScale))}px`,
                  height: `${Math.max(12, Math.min(92, hud.zoneRadius * 2 * radarScale))}px`,
                }}
              />
            )}
            {hud.radarBlips.map((b, idx) => {
              const dx = b.x * radarScale;
              const dz = b.z * radarScale;
              const dist = Math.hypot(dx, dz);
              const cap = 41;
              const rx = 47 + (dist > cap ? (dx / dist) * cap : dx);
              const rz = 47 + (dist > cap ? (dz / dist) * cap : dz);
              return (
                <div
                  key={idx}
                  className={`absolute w-1.5 h-1.5 rounded-full -translate-x-1/2 -translate-y-1/2 ${
                    b.kind === 'boss'
                      ? 'bg-amber-400 w-2.5 h-2.5'
                      : b.kind === 'enemy'
                      ? 'bg-red-500'
                      : b.kind === 'ally'
                      ? 'bg-sky-400'
                      : 'bg-emerald-400'
                  }`}
                  style={{ left: `${rx}px`, top: `${rz}px` }}
                />
              );
            })}
            {/* Local Player Dot + Look Direction */}
            <div
              className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${Math.max(6, Math.min(88, 47 + hud.playerX * radarScale))}px`,
                top: `${Math.max(6, Math.min(88, 47 + hud.playerZ * radarScale))}px`,
                transform: `translate(-50%, -50%) rotate(${-hud.playerYaw}rad)`,
              }}
            >
              <div className="w-0 h-0 border-l-[4px] border-r-[4px] border-b-[9px] border-l-transparent border-r-transparent border-b-amber-400 mx-auto" />
            </div>
          </div>

          {/* Vitals Card */}
          <div className="min-w-[148px] sm:min-w-[185px] rounded-lg bg-[#0a0c10]/85 border border-white/12 px-2.5 py-2">
            <div className="flex items-center justify-between text-[10px] mb-1">
              <span className="font-bold tracking-wide" style={{ color: cls.accentHex }}>
                {cls.name.toUpperCase()}
              </span>
              <span className="font-mono-num text-amber-400 font-bold">{hud.matchCredits} CR</span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>VIDA</span>
              <span className="font-mono-num font-bold text-white">
                {Math.ceil(hud.hp)}/{hud.maxHp}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden mb-1">
              <div
                className="h-full transition-transform duration-100 origin-left"
                style={{
                  transform: `scaleX(${hpPct / 100})`,
                  backgroundColor: hpPct < 35 ? '#ef4444' : '#22c55e',
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>BLINDAJE</span>
              <span className="font-mono-num text-sky-300">
                {Math.ceil(hud.armor)}/{hud.maxArmor}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden mb-1.5">
              <div
                className="h-full bg-sky-400 transition-transform duration-100 origin-left"
                style={{ transform: `scaleX(${armorPct / 100})` }}
              />
            </div>

            {/* Tactical Gear Strip (Casco / Chaleco / Mochila) */}
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold">
              <span className={`px-1.5 py-0.5 rounded border ${hud.helmetLevel > 0 ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-slate-900 border-white/10 text-slate-500'}`}>
                C{hud.helmetLevel} {hud.helmetLevel > 0 ? `${Math.round(hud.helmetHp)}` : ''}
              </span>
              <span className={`px-1.5 py-0.5 rounded border ${hud.vestLevel > 0 ? 'bg-sky-500/20 border-sky-400/50 text-sky-300' : 'bg-slate-900 border-white/10 text-slate-500'}`}>
                CH{hud.vestLevel}
              </span>
              <span className={`px-1.5 py-0.5 rounded border ${hud.packLevel > 0 ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-slate-900 border-white/10 text-slate-500'}`}>
                MOCH{hud.packLevel}
              </span>
            </div>
          </div>
        </div>

        {/* Top Center: Match Status + Room Code + Connected Pill */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="pointer-events-auto rounded-lg bg-[#0a0c10]/90 border border-white/15 px-3 py-1.5 text-center">
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
              <span className="text-amber-400">
                {hud.arenaMode === 'battle_royale'
                  ? `ZONA FASE ${hud.zonePhase} (${Math.round(hud.zoneRadius)}m)`
                  : hud.arenaMode === 'pvp'
                  ? 'DUELO PvP'
                  : `RONDA ${hud.round}`}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-slate-200">
                {hud.arenaMode === 'battle_royale'
                  ? `${hud.enemiesRemaining + (hud.hp > 0 ? 1 : 0)} VIVOS`
                  : hud.arenaMode === 'pvp'
                  ? `${hud.kills} BAJAS`
                  : hud.waveStatus === 'intermission'
                  ? 'SIGUIENTE OLEADA...'
                  : `${hud.enemiesRemaining} HOSTILES`}
              </span>

              {isOnline && (
                <>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => (hud.roomCode ? handleCopyCode() : undefined)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono-num border cursor-pointer ${
                      hud.connected
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                    }`}
                  >
                    <span>{hud.roomCode ? `SALA ${hud.roomCode}` : hud.connected ? 'ONLINE' : 'CONECTANDO...'}</span>
                    {hud.roomCode && (copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />)}
                  </button>
                </>
              )}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 font-mono-num">
              {clockStr} · {hud.timeLabel} · {weatherLabel}
              {hud.isCovering ? ' · EN COBERTURA (-40% DAÑO)' : ''}
            </div>
          </div>

          {hud.inVehicle && (
            <div className="pointer-events-auto rounded-lg bg-[#090b0f]/92 border border-amber-400/60 px-3 py-1.5 flex items-center gap-3 text-xs">
              <span className="font-bold text-amber-300">{hud.inVehicle.name}</span>
              <span className="font-mono-num text-emerald-300">
                HP {Math.round(hud.inVehicle.hp)}/{hud.inVehicle.maxHp}
              </span>
              <span className="font-mono-num text-sky-300">{Math.round(hud.inVehicle.speedKmh)} km/h</span>
              {hud.inVehicle.kind === 'heli' && (
                <span className="font-mono-num text-amber-200">ALT {hud.inVehicle.altitude.toFixed(1)}m</span>
              )}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  controlsRef.current?.toggleVehicle();
                }}
                className="px-2.5 py-1 rounded bg-red-500 hover:bg-red-400 text-white font-bold text-[11px] cursor-pointer"
              >
                Bajar [E]
              </button>
            </div>
          )}

          {!hud.inVehicle && hud.nearVehicleName && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                controlsRef.current?.toggleVehicle();
              }}
              className="pointer-events-auto px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg cursor-pointer"
            >
              Subir a {hud.nearVehicleName} [E]
            </button>
          )}

          {hud.outsideZone && (
            <div className="px-3 py-1 rounded bg-red-600/95 text-white font-bold text-[11px] animate-pulse">
              ¡FUERA DE LA ZONA SEGURA! CORRE AL CENTRO
            </div>
          )}

          {hud.activeBoss && (
            <div className="w-[240px] sm:w-[340px] rounded-lg bg-[#090b0f]/92 border border-red-500/45 px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-red-400">{hud.activeBoss.name}</span>
                <span className="font-mono-num text-slate-200">
                  {Math.max(0, Math.round(hud.activeBoss.hp))} / {hud.activeBoss.maxHp}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden mt-1">
                <div
                  className="h-full transition-transform duration-100 origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, hud.activeBoss.hp / hud.activeBoss.maxHp)})`,
                    backgroundColor: hud.activeBoss.enraged ? '#ef4444' : '#f97316',
                  }}
                />
              </div>
            </div>
          )}

          {hud.medalBanner && (
            <div className="px-4 py-1 rounded bg-[#090b0f]/92 border border-amber-400/80 text-amber-300 font-display font-bold text-xs tracking-widest shadow-[0_0_20px_rgba(245,158,11,0.4)]">
              ★ {hud.medalBanner} ★
            </div>
          )}

          {hud.alertMessage && (
            <div className="px-3 py-1 rounded bg-amber-500/95 text-slate-950 font-display font-bold text-xs tracking-wide">
              {hud.alertMessage}
            </div>
          )}
        </div>

        {/* Top Right: Connected Players, HUD Layout Editor, Shop & Pause */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            {isOnline && (
              <button
                type="button"
                onClick={() => setRosterOpen((v) => !v)}
                className="h-9 px-2.5 rounded-lg bg-sky-500/20 border border-sky-400/50 text-sky-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{Math.max(1, hud.connectedPlayers.length)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={openLayoutEditor}
              title="Editar botones y tamaño estilo CoD Mobile"
              className="h-9 px-2.5 rounded-lg bg-[#0a0c10]/85 border border-white/15 text-slate-200 font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">HUD</span>
            </button>
            <button
              type="button"
              onClick={() => setShopOpen((v) => !v)}
              className="h-9 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tienda</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="h-9 w-9 rounded-lg bg-[#0a0c10]/85 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="h-9 w-9 rounded-lg bg-[#0a0c10]/85 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Score + Kill Feed */}
          <div className="rounded-lg bg-[#0a0c10]/85 border border-white/12 px-2.5 py-1 text-right">
            <div className="font-mono-num text-xs font-bold text-white">
              {hud.score.toLocaleString('es-ES')} PTS · {hud.kills} BAJAS
            </div>
          </div>

          {hud.killFeed.slice(0, 3).map((kf, idx) => (
            <div
              key={idx}
              className="px-2 py-0.5 rounded bg-[#0a0c10]/85 border border-white/10 text-[10px] text-amber-300"
            >
              {kf}
            </div>
          ))}

          {/* Connected Players Panel (Always visible when toggled OR when online with teammates/opponents) */}
          {isOnline && (rosterOpen || hud.connectedPlayers.length > 0) && (
            <div className="w-48 rounded-lg bg-[#0a0c10]/90 border border-sky-500/35 px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center justify-between text-[10px] font-bold text-sky-300 mb-1">
                <span>CONECTADOS ({hud.connectedPlayers.length})</span>
                <span className="text-emerald-400">{hud.connected ? 'EN LÍNEA' : 'RECONECTANDO'}</span>
              </div>
              {hud.connectedPlayers.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-0.5">
                  <span className={`truncate ${p.alive ? 'text-white' : 'text-red-400 line-through'}`}>
                    {p.name}
                  </span>
                  <span className="font-mono-num text-emerald-400 shrink-0">
                    {p.kills}B · {Math.round(p.hp)}HP
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Strict Dead-Center Dynamic Expanding Crosshair matching Three.js (0,0) NDC */}
      {!editingLayout && (
        <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center">
          <div className="relative w-16 h-16 flex items-center justify-center">
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                hud.targetLocked
                  ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)] scale-125'
                  : 'bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.9)]'
              }`}
            />
            <div
              className={`absolute h-[2px] w-2.5 ${hud.targetLocked ? 'bg-red-400' : 'bg-white/90'}`}
              style={{ transform: `translateX(${-(spreadPx + 6)}px)` }}
            />
            <div
              className={`absolute h-[2px] w-2.5 ${hud.targetLocked ? 'bg-red-400' : 'bg-white/90'}`}
              style={{ transform: `translateX(${spreadPx + 6}px)` }}
            />
            <div
              className={`absolute w-[2px] h-2.5 ${hud.targetLocked ? 'bg-red-400' : 'bg-white/90'}`}
              style={{ transform: `translateY(${-(spreadPx + 6)}px)` }}
            />
            <div
              className={`absolute w-[2px] h-2.5 ${hud.targetLocked ? 'bg-red-400' : 'bg-white/90'}`}
              style={{ transform: `translateY(${spreadPx + 6}px)` }}
            />

            {hud.hitMarkerType !== 'none' && (
              <svg viewBox="0 0 36 36" className="absolute inset-0 w-full h-full">
                <g
                  stroke={
                    hud.hitMarkerType === 'kill'
                      ? '#ef4444'
                      : hud.hitMarkerType === 'headshot'
                      ? '#f59e0b'
                      : '#ffffff'
                  }
                  strokeWidth="2.5"
                  strokeLinecap="round"
                >
                  <line x1="8" y1="8" x2="13" y2="13" />
                  <line x1="28" y1="8" x2="23" y2="13" />
                  <line x1="8" y1="28" x2="13" y2="23" />
                  <line x1="28" y1="28" x2="23" y2="23" />
                </g>
              </svg>
            )}
          </div>

          {hud.isReloading && (
            <div className="mt-1 w-24">
              <div className="text-[9px] font-bold text-center text-amber-300 tracking-wider mb-0.5">
                RECARGANDO
              </div>
              <div className="h-1 w-full rounded bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, Math.min(1, hud.reloadProgress))})` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* HUD Layout Editor Top Control Strip */}
      {editingLayout && (
        <div className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,540px)] rounded-xl bg-[#090b0f]/95 border border-amber-400/70 p-3 flex flex-col gap-2.5 shadow-2xl">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 font-bold text-amber-300">
              <Move className="w-4 h-4" />
              <span>Editor HUD CoD · Arrastra cualquier botón</span>
            </div>
            <span className="text-slate-300 font-semibold">{CONTROL_LABELS[selectedControl]}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 flex-1 min-w-[170px] text-slate-200">
              <span>Tamaño:</span>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={draftLayout[selectedControl].scale}
                onChange={(e) => {
                  const scale = Number(e.target.value);
                  setDraftLayout((prev) => ({
                    ...prev,
                    [selectedControl]: { ...prev[selectedControl], scale },
                  }));
                }}
                className="flex-1 accent-amber-400"
              />
              <span className="font-mono-num w-10 text-right">
                {Math.round(draftLayout[selectedControl].scale * 100)}%
              </span>
            </label>

            <button
              type="button"
              onClick={() => setDraftAutoFire((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer ${
                draftAutoFire
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                  : 'bg-slate-800 text-slate-300 border-white/15'
              }`}
            >
              Auto-Disparo: {draftAutoFire ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDraftLayout({ ...DEFAULT_HUD_LAYOUT })}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Restablecer
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveHudSettings(draftLayout, draftAutoFire);
                controlsRef.current?.setAutoFire(draftAutoFire);
                setEditingLayout(false);
              }}
              className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Guardar Layout
            </button>
          </div>
        </div>
      )}

      {/* === INDIVIDUALLY DRAGGABLE & SCALABLE CoD MOBILE CONTROLS === */}

      {/* 1. Virtual Move Joystick */}
      <div
        style={makeDraggableStyle('joystick')}
        className={`pointer-events-auto touch-none ${editHighlightClass('joystick')}`}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('joystick', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          const rect = e.currentTarget.getBoundingClientRect();
          stickPointerRef.current = {
            id: e.pointerId,
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2,
          };
        }}
        onPointerMove={(e) => {
          if (editingLayout) {
            moveControlDrag(e);
            return;
          }
          if (stickPointerRef.current.id !== e.pointerId) return;
          const maxR = 42;
          const rawX = e.clientX - stickPointerRef.current.cx;
          const rawY = e.clientY - stickPointerRef.current.cy;
          const dist = Math.hypot(rawX, rawY) || 1;
          const clamped = Math.min(maxR, dist);
          const nx = (rawX / dist) * (clamped / maxR);
          const ny = (rawY / dist) * (clamped / maxR);
          setStickOffset({ x: nx * maxR, y: ny * maxR });
          controlsRef.current?.setMoveStick(nx, -ny);
        }}
        onPointerUp={(e) => {
          if (editingLayout) {
            endControlDrag(e);
            return;
          }
          if (stickPointerRef.current.id === e.pointerId) {
            stickPointerRef.current.id = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            setStickOffset({ x: 0, y: 0 });
            controlsRef.current?.setMoveStick(0, 0);
          }
        }}
        onPointerCancel={(e) => {
          endControlDrag(e);
          if (stickPointerRef.current.id === e.pointerId) {
            stickPointerRef.current.id = null;
            setStickOffset({ x: 0, y: 0 });
            controlsRef.current?.setMoveStick(0, 0);
          }
        }}
      >
        <div className="relative w-28 h-28 rounded-full bg-[#0a0c10]/70 border-2 border-white/20 flex items-center justify-center">
          <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
          <div
            className="w-12 h-12 rounded-full bg-amber-500/85 border-2 border-amber-200 shadow-lg pointer-events-none"
            style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
          />
        </div>
      </div>

      {/* 2. Sprint */}
      <button
        type="button"
        style={makeDraggableStyle('sprint')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('sprint', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.setSprint(!hud.isSprinting);
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 px-3 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
          hud.isSprinting
            ? 'bg-amber-500 text-slate-950 border-amber-300'
            : 'bg-[#0a0c10]/85 text-slate-200 border-white/15'
        } ${editHighlightClass('sprint')}`}
      >
        <Zap className="w-3.5 h-3.5" />
        <span>Correr</span>
      </button>

      {/* 3. RPG Skill */}
      <button
        type="button"
        style={makeDraggableStyle('skill')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('skill', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          if (skillReady) controlsRef.current?.triggerSkill();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 px-3 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
          skillReady
            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
            : 'bg-[#0a0c10]/85 text-slate-400 border-white/15'
        } ${editHighlightClass('skill')}`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>{skillReady ? cls.skillName : `${Math.ceil(hud.skillCooldownLeft)}s`}</span>
      </button>

      {/* 4. Weapons Bar + Limited Reserve Ammo */}
      <div
        style={makeDraggableStyle('weapons')}
        onPointerDown={(e) => startControlDrag('weapons', e)}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none flex flex-col items-center gap-1 ${editHighlightClass('weapons')}`}
      >
        <div className="rounded-lg bg-[#0a0c10]/85 border border-white/15 px-2.5 py-1 flex items-center gap-2 text-xs">
          <span className="text-slate-300 truncate max-w-[95px]">{hud.weaponName}</span>
          <span
            className={`font-mono-num font-bold ${
              hud.ammo === 0 && hud.reserveAmmo === 0 ? 'text-red-400 animate-pulse' : 'text-amber-300'
            }`}
          >
            {hud.isReloading ? '...' : `${hud.ammo} / ${hud.reserveAmmo}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onPointerDown={(e) => {
              if (editingLayout) return;
              e.stopPropagation();
              e.preventDefault();
              controlsRef.current?.switchSlot('primary');
            }}
            className={`touch-none px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
              hud.activeSlot === 'primary'
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
            }`}
          >
            {getShortWeaponName(primaryWeaponId as never)}
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              if (editingLayout) return;
              e.stopPropagation();
              e.preventDefault();
              controlsRef.current?.switchSlot('secondary');
            }}
            className={`touch-none px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
              hud.activeSlot === 'secondary'
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
            }`}
          >
            {getShortWeaponName(secondaryWeaponId as never)}
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              if (editingLayout) return;
              e.stopPropagation();
              e.preventDefault();
              controlsRef.current?.switchSlot('rpg');
            }}
            className={`touch-none px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
              hud.activeSlot === 'rpg'
                ? 'bg-red-500 text-white border-red-300'
                : 'bg-[#0a0c10]/85 text-red-300 border-red-500/35'
            }`}
          >
            RPG
          </button>
        </div>
      </div>

      {/* 5. Reload */}
      <button
        type="button"
        style={makeDraggableStyle('reload')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('reload', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.triggerReload();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 w-11 rounded-full bg-[#0a0c10]/85 border border-white/20 text-white flex items-center justify-center cursor-pointer ${editHighlightClass('reload')}`}
      >
        <RotateCw className="w-4 h-4" />
      </button>

      {/* 6. Crouch */}
      <button
        type="button"
        style={makeDraggableStyle('crouch')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('crouch', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.toggleCrouch();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 w-11 rounded-full border flex items-center justify-center cursor-pointer ${
          hud.isCrouching
            ? 'bg-sky-500 text-slate-950 border-sky-300'
            : 'bg-[#0a0c10]/85 text-white border-white/20'
        } ${editHighlightClass('crouch')}`}
      >
        <ArrowDown className="w-4 h-4" />
      </button>

      {/* 7. Jump */}
      <button
        type="button"
        style={makeDraggableStyle('jump')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('jump', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.triggerJump();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 w-11 rounded-full bg-[#0a0c10]/85 border border-white/20 text-white flex items-center justify-center cursor-pointer ${editHighlightClass('jump')}`}
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      {/* 8. ADS Scope */}
      <button
        type="button"
        style={makeDraggableStyle('ads')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('ads', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.toggleAds();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-12 w-12 rounded-full border flex items-center justify-center cursor-pointer ${
          hud.isAds
            ? 'bg-sky-500 text-slate-950 border-sky-300'
            : 'bg-[#0a0c10]/85 text-white border-white/20'
        } ${editHighlightClass('ads')}`}
      >
        <Crosshair className="w-5 h-5" />
      </button>

      {/* 9. Primary Right Fire Trigger with Drag-to-Aim */}
      <button
        type="button"
        style={makeDraggableStyle('fire')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('fire', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          fireDragRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          controlsRef.current?.setFiring(true);
        }}
        onPointerMove={(e) => {
          if (editingLayout) {
            moveControlDrag(e);
            return;
          }
          if (fireDragRef.current.id !== e.pointerId) return;
          const dx = e.clientX - fireDragRef.current.lastX;
          const dy = e.clientY - fireDragRef.current.lastY;
          fireDragRef.current.lastX = e.clientX;
          fireDragRef.current.lastY = e.clientY;
          controlsRef.current?.applyLookDelta(dx, dy);
        }}
        onPointerUp={(e) => {
          if (editingLayout) {
            endControlDrag(e);
            return;
          }
          if (fireDragRef.current.id === e.pointerId) {
            fireDragRef.current.id = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            controlsRef.current?.setFiring(false);
          }
        }}
        onPointerCancel={(e) => {
          endControlDrag(e);
          if (fireDragRef.current.id === e.pointerId) {
            fireDragRef.current.id = null;
            controlsRef.current?.setFiring(false);
          }
        }}
        className={`pointer-events-auto touch-none w-[82px] h-[82px] rounded-full bg-red-600/92 active:bg-red-500 border-2 border-red-300/85 shadow-[0_0_24px_rgba(239,68,68,0.45)] flex flex-col items-center justify-center text-white font-display font-bold text-[11px] cursor-pointer select-none ${editHighlightClass('fire')}`}
      >
        <Crosshair className="w-6 h-6 mb-0.5" />
        <span>DISPARAR</span>
      </button>

      {/* 9B. Secondary Left-Hand Fire Button (CoD Mobile 2nd Trigger!) */}
      <button
        type="button"
        style={makeDraggableStyle('fireLeft')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('fireLeft', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          fireLeftDragRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          controlsRef.current?.setFiring(true);
        }}
        onPointerMove={(e) => {
          if (editingLayout) {
            moveControlDrag(e);
            return;
          }
          if (fireLeftDragRef.current.id !== e.pointerId) return;
          const dx = e.clientX - fireLeftDragRef.current.lastX;
          const dy = e.clientY - fireLeftDragRef.current.lastY;
          fireLeftDragRef.current.lastX = e.clientX;
          fireLeftDragRef.current.lastY = e.clientY;
          controlsRef.current?.applyLookDelta(dx, dy);
        }}
        onPointerUp={(e) => {
          if (editingLayout) {
            endControlDrag(e);
            return;
          }
          if (fireLeftDragRef.current.id === e.pointerId) {
            fireLeftDragRef.current.id = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            controlsRef.current?.setFiring(false);
          }
        }}
        onPointerCancel={(e) => {
          endControlDrag(e);
          if (fireLeftDragRef.current.id === e.pointerId) {
            fireLeftDragRef.current.id = null;
            controlsRef.current?.setFiring(false);
          }
        }}
        className={`pointer-events-auto touch-none w-[64px] h-[64px] rounded-full bg-amber-500/90 active:bg-amber-400 border-2 border-amber-200 shadow-[0_0_18px_rgba(245,158,11,0.4)] flex flex-col items-center justify-center text-slate-950 font-display font-bold text-[9px] cursor-pointer select-none ${editHighlightClass('fireLeft')}`}
      >
        <Crosshair className="w-5 h-5 mb-0.5" />
        <span>FUEGO</span>
      </button>

      {/* 9C. Tactical Cover Button (Behind Parapets & Walls) */}
      <button
        type="button"
        style={makeDraggableStyle('cover')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('cover', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.toggleCover();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 px-2.5 rounded-full border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
          hud.isCovering
            ? 'bg-emerald-500 text-slate-950 border-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.5)]'
            : hud.nearCover
            ? 'bg-cyan-500/85 text-slate-950 border-cyan-200 animate-pulse'
            : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
        } ${editHighlightClass('cover')}`}
      >
        <Shield className="w-3.5 h-3.5" />
        <span>{hud.isCovering ? 'CUBIERTO' : 'CUBRIR'}</span>
      </button>

      {/* Helicopter Altitude Controls while piloting */}
      {!editingLayout && hud.inVehicle?.kind === 'heli' && (
        <div className="pointer-events-auto fixed right-5 top-1/2 -translate-y-1/2 flex flex-col gap-2 z-20">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              controlsRef.current?.setHeliAltitudeInput(1);
            }}
            onPointerUp={() => controlsRef.current?.setHeliAltitudeInput(0)}
            onPointerCancel={() => controlsRef.current?.setHeliAltitudeInput(0)}
            className="touch-none h-12 w-12 rounded-xl bg-sky-500/90 text-slate-950 font-bold text-xs flex flex-col items-center justify-center border border-sky-200 shadow-lg cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
            <span>SUBIR</span>
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              controlsRef.current?.setHeliAltitudeInput(-1);
            }}
            onPointerUp={() => controlsRef.current?.setHeliAltitudeInput(0)}
            onPointerCancel={() => controlsRef.current?.setHeliAltitudeInput(0)}
            className="touch-none h-12 w-12 rounded-xl bg-slate-800/90 text-white font-bold text-xs flex flex-col items-center justify-center border border-white/25 shadow-lg cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
            <span>BAJAR</span>
          </button>
        </div>
      )}

      {/* 10. Frag Grenade */}
      <button
        type="button"
        style={makeDraggableStyle('grenade')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('grenade', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.throwGrenade();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-11 px-2.5 rounded-full border text-xs font-bold flex items-center gap-1 cursor-pointer ${
          hud.grenadeCount > 0
            ? 'bg-orange-500/90 hover:bg-orange-400 text-slate-950 border-orange-200'
            : 'bg-[#0a0c10]/80 text-slate-500 border-white/15'
        } ${editHighlightClass('grenade')}`}
      >
        <Flame className="w-4 h-4" />
        <span className="font-mono-num">{hud.grenadeCount}</span>
      </button>

      {/* 11. CoD Mobile Scorestreak (3 Kills = UAV, 5 Kills = Airstrike) */}
      <button
        type="button"
        style={makeDraggableStyle('streak')}
        onPointerDown={(e) => {
          if (editingLayout) {
            startControlDrag('streak', e);
            return;
          }
          e.stopPropagation();
          e.preventDefault();
          controlsRef.current?.triggerStreak();
        }}
        onPointerMove={moveControlDrag}
        onPointerUp={endControlDrag}
        className={`pointer-events-auto touch-none h-10 px-3 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
          hud.airstrikeReady
            ? 'bg-red-600 hover:bg-red-500 text-white border-red-300 shadow-[0_0_16px_rgba(239,68,68,0.5)]'
            : hud.streakKills >= 3
            ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 border-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.45)]'
            : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
        } ${editHighlightClass('streak')}`}
      >
        <Radar className="w-3.5 h-3.5" />
        <span>
          {hud.airstrikeReady
            ? 'ATAQUE AÉREO [X]'
            : hud.streakKills >= 3
            ? 'UAV LISTO [X]'
            : `RACHA ${hud.streakKills}/3`}
        </span>
      </button>

      {/* Tactical Supply Shop Modal */}
      {shopOpen && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-[#090b0f]/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-xl bg-[#10141d] border border-white/15 p-5 flex flex-col gap-2.5 my-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-amber-400">CAJA DE SUMINISTROS</div>
                <h3 className="font-display text-lg font-bold text-white">Tienda Táctica y Equipo</h3>
              </div>
              <span className="font-mono-num font-bold text-amber-400">{hud.matchCredits} CR</span>
            </div>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('medkit')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold">Botiquín de Campaña (+75 Salud)</span>
              <span className="font-mono-num text-amber-400 font-bold">80 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('armor')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span>Placas de Kevlar (+80 Blindaje)</span>
              </span>
              <span className="font-mono-num text-amber-400 font-bold">90 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('vest')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-sky-500/35 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-sky-200 font-semibold">Chaleco Táctico Nv.{Math.min(3, hud.vestLevel + 1)} (+Máx Blindaje)</span>
              <span className="font-mono-num text-amber-400 font-bold">140 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('helmet')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-amber-500/35 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-amber-200 font-semibold">Casco Balístico Nv.{Math.min(3, hud.helmetLevel + 1)} (Protege Cabeza)</span>
              <span className="font-mono-num text-amber-400 font-bold">110 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('pack')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-emerald-500/35 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-emerald-200 font-semibold">Mochila Táctica Nv.{Math.min(3, hud.packLevel + 1)} (+Capacidad Balas)</span>
              <span className="font-mono-num text-amber-400 font-bold">120 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('ammo')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold">Caja de Munición (+Reserva Total)</span>
              <span className="font-mono-num text-amber-400 font-bold">60 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('grenade')}
              className="min-h-[42px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                <span>Granadas Frag x2</span>
              </span>
              <span className="font-mono-num text-amber-400 font-bold">70 CR</span>
            </button>

            <button
              type="button"
              onClick={() => setShopOpen(false)}
              className="min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer mt-1"
            >
              Cerrar tienda
            </button>
          </div>
        </div>
      )}

      {/* Pause or Match Over Overlay */}
      {(paused || hud.waveStatus === 'gameover') && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-[#090b0f]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#10141d] border border-white/15 p-6 flex flex-col gap-3">
            <div className="text-xs font-bold text-amber-400">
              {hud.waveStatus === 'gameover'
                ? hud.winnerName
                  ? `¡VICTORIA ROYALE: ${hud.winnerName.toUpperCase()}!`
                  : 'PARTIDA FINALIZADA'
                : 'OPERACIÓN EN PAUSA'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              {hud.arenaMode === 'battle_royale'
                ? `Zona Fase ${hud.zonePhase} · ${hud.kills} Bajas`
                : hud.arenaMode === 'pvp'
                ? `${hud.kills} Bajas · ${hud.score.toLocaleString('es-ES')} PTS`
                : `Ronda ${hud.round} · ${hud.score.toLocaleString('es-ES')} PTS`}
            </h2>

            {hud.waveStatus !== 'gameover' && (
              <>
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer mt-1"
                >
                  Reanudar Combate
                </button>
                <button
                  type="button"
                  onClick={openLayoutEditor}
                  className="min-h-[42px] rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  <span>Personalizar Layout HUD</span>
                </button>

                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => controlsRef.current?.cycleWeather()}
                    className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                  >
                    Clima: {weatherLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => controlsRef.current?.cycleTimeOfDay()}
                    className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                  >
                    Hora: {hud.timeLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => controlsRef.current?.toggleMusic()}
                    className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold cursor-pointer"
                  >
                    Música: {hud.musicEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setPaused(false);
                controlsRef.current?.restartMatch();
              }}
              className="min-h-[44px] rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Nueva Partida</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] rounded-lg border border-white/15 hover:bg-slate-800 text-slate-300 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Volver al Menú</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
