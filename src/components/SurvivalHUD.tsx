import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Home,
  Pause,
  RotateCcw,
  RotateCw,
  Shield,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ActiveBossHud, OpticId, RpgClassId } from '../types/game';
import { RPG_CLASSES } from '../data/rpg';
import { NetPlayer } from '../utils/multiplayerClient';
import { getShortWeaponName } from './MissionHUD';

export interface SurvivalHudState {
  round: number;
  waveStatus: 'combat' | 'intermission' | 'gameover';
  enemiesRemaining: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  isSprinting: boolean;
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
  alertMessage: string | null;
  activeBoss: ActiveBossHud | null;
  roomCode: string | null;
  connected: boolean;
  allies: NetPlayer[];
  projectedAllies: { id: string; name: string; x: number; y: number; hp: number; maxHp: number; alive: boolean }[];
}

export interface SurvivalControlsHandle {
  setMoveStick: (dx: number, dy: number) => void;
  setSprint: (sprinting: boolean) => void;
  applyLookDelta: (dx: number, dy: number) => void;
  setFiring: (firing: boolean) => void;
  toggleAds: () => void;
  triggerReload: () => void;
  switchSlot: (slot: 'primary' | 'secondary' | 'rpg') => void;
  triggerSkill: () => void;
  buySupply: (item: 'medkit' | 'armor' | 'ammo' | 'rpg_ammo') => boolean;
  restartMatch: () => void;
}

interface SurvivalHUDProps {
  hud: SurvivalHudState;
  rpgClass: RpgClassId;
  primaryWeaponId: string;
  secondaryWeaponId: string;
  isOnline: boolean;
  controlsRef: React.RefObject<SurvivalControlsHandle | null>;
  muted: boolean;
  onToggleMute: () => void;
  onExit: () => void;
}

export function SurvivalHUD({
  hud,
  rpgClass,
  primaryWeaponId,
  secondaryWeaponId,
  isOnline,
  controlsRef,
  muted,
  onToggleMute,
  onExit,
}: SurvivalHUDProps) {
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [shopOpen, setShopOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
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

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between select-none">
      {/* Damage Red Vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: hud.damageFlash * 0.78,
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.75) 100%)',
          }}
        />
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

      {/* Floating Ally Nameplates in 3D view */}
      {hud.projectedAllies.map((ally) => (
        <div
          key={ally.id}
          className="pointer-events-none fixed -translate-x-1/2 -translate-y-full"
          style={{ left: `${ally.x}px`, top: `${ally.y}px` }}
        >
          <div className="px-2 py-0.5 rounded bg-[#090b0f]/85 border border-sky-400/50 text-[10px] font-semibold text-sky-300 whitespace-nowrap text-center">
            {ally.name} {!ally.alive && '(ABATIDO)'}
            <div className="h-1 w-14 bg-slate-800 rounded-sm overflow-hidden mt-0.5 mx-auto">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${Math.max(0, Math.min(100, (ally.hp / Math.max(1, ally.maxHp)) * 100))}%` }}
              />
            </div>
          </div>
        </div>
      ))}

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-3 p-3 sm:p-4">
        {/* Top Left: Vitals + RPG Class */}
        <div className="pointer-events-auto min-w-[180px] sm:min-w-[235px] rounded-lg bg-[#0a0c10]/85 border border-white/12 px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-bold tracking-wide" style={{ color: cls.accentHex }}>
              {cls.name.toUpperCase()}
            </span>
            <span className="font-mono-num text-amber-400 font-bold">{hud.matchCredits} CR</span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
            <span>SALUD</span>
            <span className="font-mono-num font-bold text-white">
              {Math.ceil(hud.hp)}/{hud.maxHp}
            </span>
          </div>
          <div className="h-2 w-full rounded-sm bg-slate-800 overflow-hidden mb-1.5">
            <div
              className="h-full transition-transform duration-100 origin-left"
              style={{
                transform: `scaleX(${hpPct / 100})`,
                backgroundColor: hpPct < 35 ? '#ef4444' : '#22c55e',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>BLINDAJE</span>
            <span className="font-mono-num text-sky-300">
              {Math.ceil(hud.armor)}/{hud.maxArmor}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-transform duration-100 origin-left"
              style={{ transform: `scaleX(${armorPct / 100})` }}
            />
          </div>
        </div>

        {/* Top Center: Round + Boss + Online Room Code */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="pointer-events-auto rounded-lg bg-[#0a0c10]/88 border border-white/15 px-4 py-2 text-center">
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold">
              <span className="text-amber-400">RONDA {hud.round}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-slate-200">
                {hud.waveStatus === 'intermission'
                  ? 'SIGUIENTE OLEADA EN BREVE'
                  : `${hud.enemiesRemaining} ENEMIGOS`}
              </span>
              {isOnline && hud.roomCode && (
                <>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 font-mono-num cursor-pointer"
                  >
                    <span>SALA {hud.roomCode}</span>
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </>
              )}
            </div>
          </div>

          {hud.activeBoss && (
            <div className="w-[270px] sm:w-[370px] rounded-lg bg-[#090b0f]/92 border border-red-500/45 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-red-400">{hud.activeBoss.name}</span>
                <span className="font-mono-num text-slate-200">
                  {Math.max(0, Math.round(hud.activeBoss.hp))} / {hud.activeBoss.maxHp}
                </span>
              </div>
              <div className="h-2 w-full rounded-sm bg-slate-800 overflow-hidden mt-1">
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

          {hud.alertMessage && (
            <div className="px-3.5 py-1.5 rounded bg-amber-500/95 text-slate-950 font-display font-bold text-xs tracking-wide">
              {hud.alertMessage}
            </div>
          )}
        </div>

        {/* Top Right: Squad List / Score / Pause */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShopOpen((v) => !v)}
              className="h-10 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Suministros</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="h-10 w-10 rounded-lg bg-[#0a0c10]/85 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="h-10 w-10 rounded-lg bg-[#0a0c10]/85 border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-lg bg-[#0a0c10]/85 border border-white/12 px-3 py-1.5 text-right">
            <div className="font-mono-num text-sm font-bold text-white">
              {hud.score.toLocaleString('es-ES')} PTS · {hud.kills} BAJAS
            </div>
            {isOnline && hud.allies.length > 0 && (
              <div className="mt-1 flex flex-col gap-0.5 text-[11px] text-sky-300">
                {hud.allies.map((a) => (
                  <div key={a.id} className="flex items-center justify-end gap-2">
                    <span className={a.alive ? 'text-slate-200' : 'text-red-400 line-through'}>
                      {a.name}
                    </span>
                    <span className="font-mono-num text-emerald-400">{Math.round(a.hp)} HP</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Center Reticle */}
      <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
        <div className="relative w-12 h-12 flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.9)]" />
          <div className="absolute left-1.5 w-2.5 h-[2px] bg-white/85" />
          <div className="absolute right-1.5 w-2.5 h-[2px] bg-white/85" />
          <div className="absolute top-1.5 h-2.5 w-[2px] bg-white/85" />
          <div className="absolute bottom-1.5 h-2.5 w-[2px] bg-white/85" />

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
      </div>

      {/* Bottom Controls: Virtual Move Stick (Left) + Weapon/Fire/Skill (Right) */}
      <div className="flex items-end justify-between gap-4 p-3 sm:p-5">
        {/* Bottom-Left: Free-Movement Virtual Joystick + Sprint */}
        <div className="pointer-events-auto flex items-end gap-3">
          <div
            className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0a0c10]/70 border-2 border-white/20 flex items-center justify-center touch-none"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              stickPointerRef.current = {
                id: e.pointerId,
                cx: rect.left + rect.width / 2,
                cy: rect.top + rect.height / 2,
              };
            }}
            onPointerMove={(e) => {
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
              if (stickPointerRef.current.id === e.pointerId) {
                stickPointerRef.current.id = null;
                setStickOffset({ x: 0, y: 0 });
                controlsRef.current?.setMoveStick(0, 0);
              }
            }}
            onPointerCancel={() => {
              stickPointerRef.current.id = null;
              setStickOffset({ x: 0, y: 0 });
              controlsRef.current?.setMoveStick(0, 0);
            }}
          >
            <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
            <div
              className="w-12 h-12 rounded-full bg-amber-500/85 border-2 border-amber-200 shadow-lg pointer-events-none"
              style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
            />
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => controlsRef.current?.setSprint(!hud.isSprinting)}
              className={`h-11 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                hud.isSprinting
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#0a0c10]/85 text-slate-200 border-white/15'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Correr</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.triggerSkill()}
              disabled={!skillReady}
              className={`h-12 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                skillReady
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
                  : 'bg-[#0a0c10]/85 text-slate-400 border-white/15'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {skillReady
                  ? cls.skillName
                  : `${Math.ceil(hud.skillCooldownLeft)}s`}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom-Right: Weapon Slots + Reload + ADS + Fire */}
        <div className="pointer-events-auto flex items-end gap-2.5 sm:gap-3">
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => controlsRef.current?.switchSlot('primary')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  hud.activeSlot === 'primary'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
                }`}
              >
                {getShortWeaponName(primaryWeaponId as never)}
              </button>
              <button
                type="button"
                onClick={() => controlsRef.current?.switchSlot('secondary')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  hud.activeSlot === 'secondary'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-[#0a0c10]/85 text-slate-300 border-white/15'
                }`}
              >
                {getShortWeaponName(secondaryWeaponId as never)}
              </button>
              <button
                type="button"
                onClick={() => controlsRef.current?.switchSlot('rpg')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  hud.activeSlot === 'rpg'
                    ? 'bg-red-500 text-white border-red-300'
                    : 'bg-[#0a0c10]/85 text-red-300 border-red-500/35'
                }`}
              >
                RPG-7
              </button>
            </div>

            <div className="rounded-lg bg-[#0a0c10]/85 border border-white/15 px-3 py-2 text-right min-w-[130px]">
              <div className="text-[11px] font-semibold text-slate-300 truncate">{hud.weaponName}</div>
              {hud.isReloading ? (
                <div className="text-xs font-bold text-amber-400 mt-0.5">
                  RECARGANDO {Math.round(hud.reloadProgress * 100)}%
                </div>
              ) : (
                <div className="font-mono-num text-xl font-bold text-white leading-none mt-0.5">
                  {hud.ammo}
                  <span className="text-xs text-slate-500"> / {hud.maxAmmo}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => controlsRef.current?.triggerReload()}
              className="h-11 px-3 rounded-lg bg-[#0a0c10]/85 border border-white/15 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Recargar</span>
            </button>
            <button
              type="button"
              onClick={() => controlsRef.current?.toggleAds()}
              className={`h-11 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                hud.isAds
                  ? 'bg-sky-500 text-slate-950 border-sky-300'
                  : 'bg-[#0a0c10]/85 text-slate-200 border-white/15'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mira</span>
            </button>
          </div>

          {/* Dedicated FIRE button with drag-to-aim */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              fireDragRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
              controlsRef.current?.setFiring(true);
            }}
            onPointerMove={(e) => {
              if (fireDragRef.current.id !== e.pointerId) return;
              const dx = e.clientX - fireDragRef.current.lastX;
              const dy = e.clientY - fireDragRef.current.lastY;
              fireDragRef.current.lastX = e.clientX;
              fireDragRef.current.lastY = e.clientY;
              controlsRef.current?.applyLookDelta(dx, dy);
            }}
            onPointerUp={(e) => {
              if (fireDragRef.current.id === e.pointerId) {
                fireDragRef.current.id = null;
                controlsRef.current?.setFiring(false);
              }
            }}
            onPointerCancel={() => {
              fireDragRef.current.id = null;
              controlsRef.current?.setFiring(false);
            }}
            className="w-[82px] h-[82px] sm:w-[92px] sm:h-[92px] rounded-full bg-red-600/90 active:bg-red-500 border-2 border-red-300/80 shadow-[0_0_24px_rgba(239,68,68,0.45)] flex flex-col items-center justify-center text-white font-display font-bold text-xs tracking-wider cursor-pointer touch-none select-none"
          >
            <Crosshair className="w-6 h-6 mb-0.5" />
            <span>DISPARAR</span>
          </button>
        </div>
      </div>

      {/* Tactical Supply Shop Modal */}
      {shopOpen && (
        <div className="pointer-events-auto fixed inset-0 z-20 bg-[#090b0f]/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#10141d] border border-white/15 p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-amber-400">CAJA DE SUMINISTROS</div>
                <h3 className="font-display text-lg font-bold text-white">Tienda Táctica de Ronda</h3>
              </div>
              <span className="font-mono-num font-bold text-amber-400">{hud.matchCredits} CR</span>
            </div>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('medkit')}
              className="min-h-[44px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold">Botiquín de Campaña (+75 Salud)</span>
              <span className="font-mono-num text-amber-400 font-bold">80 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('armor')}
              className="min-h-[44px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span>Placas de Kevlar (+80 Blindaje)</span>
              </span>
              <span className="font-mono-num text-amber-400 font-bold">90 CR</span>
            </button>

            <button
              type="button"
              onClick={() => controlsRef.current?.buySupply('ammo')}
              className="min-h-[44px] rounded-lg bg-[#0a0c10] hover:bg-slate-800 border border-white/12 px-3.5 py-2 flex items-center justify-between text-xs cursor-pointer"
            >
              <span className="text-white font-semibold">Caja de Munición (Recarga Instantánea)</span>
              <span className="font-mono-num text-amber-400 font-bold">60 CR</span>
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

      {/* Pause or Game Over Overlay */}
      {(paused || hud.waveStatus === 'gameover') && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-[#090b0f]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#10141d] border border-white/15 p-6 flex flex-col gap-3">
            <div className="text-xs font-bold text-amber-400">
              {hud.waveStatus === 'gameover' ? 'ESCUADRÓN ABATIDO' : 'OPERACIÓN EN PAUSA'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Ronda {hud.round} · {hud.score.toLocaleString('es-ES')} PTS
            </h2>
            <p className="text-xs text-slate-400">
              Bajas confirmadas: {hud.kills}. Tus créditos y experiencia RPG han sido guardados.
            </p>

            {hud.waveStatus !== 'gameover' && (
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer mt-1"
              >
                Reanudar Combate
              </button>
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
              <span>Reiniciar desde Ronda 1</span>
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
