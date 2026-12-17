import { useRef } from 'react';
import { Crosshair, Pause, RotateCw, Shield, Volume2, VolumeX } from 'lucide-react';
import { FloatingDamageEvent, GameEngineHandle } from './GameViewport3D';
import { HudSnapshot } from '../types/game';
import { WEAPONS } from '../data/weapons';

interface MissionHUDProps {
  hud: HudSnapshot;
  primaryWeaponName: string;
  secondaryWeaponName: string;
  engineRef: React.RefObject<GameEngineHandle | null>;
  floatingDamages: FloatingDamageEvent[];
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
}

export function MissionHUD({
  hud,
  primaryWeaponName,
  secondaryWeaponName,
  engineRef,
  floatingDamages,
  muted,
  onToggleMute,
  onPause,
}: MissionHUDProps) {
  const fireDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between select-none touch-none">
      {/* Red damage edge vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: hud.damageFlash * 0.75,
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.72) 100%)',
          }}
        />
      )}

      {/* ACOG 2.5x Scope Vignette when ADS with ACOG */}
      {hud.isAds && hud.optic === 'acog_2x' && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 22%, rgba(5, 7, 11, 0.92) 34%)',
          }}
        />
      )}

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-4 safe-area-hud sm:p-5">
        {/* Top-Left: Vitals */}
        <div className="pointer-events-auto min-w-[180px] sm:min-w-[230px] rounded-lg bg-[#0a0c10]/85 border border-white/12 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
            <span className="font-semibold tracking-wide">SALUD</span>
            <span className="font-mono-num font-bold text-white">{hud.hp}</span>
          </div>
          <div className="h-2 w-full rounded-sm bg-slate-800 overflow-hidden mb-2">
            <div
              className="h-full transition-transform duration-150 origin-left"
              style={{
                transform: `scaleX(${hpPct / 100})`,
                backgroundColor: hpPct < 35 ? '#ef4444' : '#22c55e',
              }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>BLINDAJE</span>
            <span className="font-mono-num text-sky-300">{hud.armor}</span>
          </div>
          <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-transform duration-150 origin-left"
              style={{ transform: `scaleX(${armorPct / 100})` }}
            />
          </div>
        </div>

        {/* Top-Center: Sector & Objective */}
        <div className="hidden md:flex flex-col items-center text-center rounded-lg bg-[#0a0c10]/85 border border-white/12 px-5 py-2.5 max-w-md">
          <div className="text-xs text-amber-400 font-semibold tracking-wide">
            {hud.sectorTitle}
          </div>
          <div className="text-sm font-medium text-slate-100 mt-0.5">
            {hud.objectiveText}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 font-mono-num">
            Hostiles restantes: {hud.enemiesRemaining}
          </div>
        </div>

        {/* Top-Right: Score & Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="rounded-lg bg-[#0a0c10]/85 border border-white/12 px-3.5 py-2 text-right">
            <div className="text-[11px] text-slate-400">PUNTUACIÓN</div>
            <div className="font-display text-lg font-bold text-white font-mono-num leading-tight">
              {hud.score.toLocaleString('es-ES')}
              {hud.combo > 1 && (
                <span className="ml-2 text-xs font-semibold text-amber-400">
                  x{Math.min(4, hud.combo)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="h-11 w-11 flex items-center justify-center rounded-lg bg-[#0a0c10]/85 border border-white/12 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pausar partida"
            className="h-11 w-11 flex items-center justify-center rounded-lg bg-[#0a0c10]/85 border border-white/12 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Pause className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Mobile Compact Objective Line */}
      <div className="md:hidden mx-auto -mt-1 px-3 py-1 rounded bg-[#0a0c10]/80 border border-white/10 text-center">
        <span className="text-xs text-amber-400 font-semibold">{hud.sectorTitle}</span>
        <span className="mx-1.5 text-slate-500">·</span>
        <span className="text-xs text-slate-200 font-mono-num">
          {hud.enemiesRemaining} hostiles
        </span>
      </div>

      {/* Center Reticle, Hitmarker, Sniper Warning & Sector Banner */}
      <div className="relative flex-1 flex items-center justify-center">
        {/* Final Boss Health Bar */}
        {hud.activeBoss && (
          <div className="absolute top-1 left-1/2 -translate-x-1/2 w-[min(92vw,420px)] rounded-lg bg-[#0a0c10]/92 border border-red-500/60 px-4 py-2 shadow-lg">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-display font-bold tracking-wider text-red-400 truncate">
                {hud.activeBoss.name}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-white shrink-0">
                {hud.activeBoss.enraged ? 'FASE CRÍTICA · ' : ''}
                {hud.activeBoss.hp} / {hud.activeBoss.maxHp}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate mb-1.5">
              {hud.activeBoss.title}
            </div>
            <div className="h-2.5 w-full rounded-sm bg-slate-800 overflow-hidden">
              <div
                className="h-full transition-transform duration-100 origin-left"
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, hud.activeBoss.hp / hud.activeBoss.maxHp))})`,
                  backgroundColor: hud.activeBoss.enraged ? '#ef4444' : '#f59e0b',
                }}
              />
            </div>
          </div>
        )}

        {/* Transition / Sector Clear Alert */}
        {hud.alertMessage && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded-lg bg-[#0a0c10]/90 border border-amber-500/40 px-5 py-2 text-center ${
              hud.activeBoss ? 'top-16' : 'top-6'
            }`}
          >
            <div className="font-display text-sm sm:text-base font-bold tracking-wider text-amber-400 whitespace-nowrap">
              {hud.alertMessage}
            </div>
          </div>
        )}

        {/* Sniper / Boss Laser Telegraph Warning */}
        {hud.laserWarning && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 rounded bg-red-950/90 border border-red-500/70 px-4 py-1.5 text-xs font-bold tracking-wide text-red-200 whitespace-nowrap ${
              hud.activeBoss ? 'top-28' : 'top-20'
            }`}
          >
            LÁSER HOSTIL APUNTANDO · CUBRIRSE
          </div>
        )}

        {/* Cover Indicator */}
        {hud.isCovering && (
          <div className="absolute bottom-28 left-1/2 -translate-x-1/2 rounded bg-sky-950/90 border border-sky-400/50 px-4 py-1.5 text-xs font-semibold text-sky-200 whitespace-nowrap">
            EN COBERTURA · BLINDAJE REGENERANDO
          </div>
        )}

        {/* Reload Progress Ring/Bar */}
        {hud.isReloading && (
          <div className="absolute mt-20 flex flex-col items-center gap-1">
            <span className="text-xs font-semibold tracking-wider text-amber-300">RECARGANDO</span>
            <div className="w-28 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${hud.reloadProgress})` }}
              />
            </div>
          </div>
        )}

        {/* Crosshair / Optic Reticle (strictly dead-center 50vw/50vh matching 3D raycaster) */}
        {!hud.isMoving && !hud.isCovering && (
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              {hud.isAds && hud.optic === 'acog_2x' ? (
                <div className="relative w-44 h-44 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-2 border-slate-950/90" />
                  <div className="w-full h-[1px] bg-slate-950/75" />
                  <div className="h-full w-[1px] bg-slate-950/75 absolute" />
                  <div className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                </div>
              ) : hud.isAds && hud.optic === 'holo' ? (
                <div className="relative flex items-center justify-center">
                  <div className="w-9 h-9 rounded-full border border-red-500/80 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  </div>
                </div>
              ) : hud.isAds && hud.optic === 'red_dot' ? (
                <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
              ) : (
                <div className="relative w-7 h-7 flex items-center justify-center">
                  <div className="absolute top-0 w-[2px] h-2 bg-white/90" />
                  <div className="absolute bottom-0 w-[2px] h-2 bg-white/90" />
                  <div className="absolute left-0 h-[2px] w-2 bg-white/90" />
                  <div className="absolute right-0 h-[2px] w-2 bg-white/90" />
                  <div className="w-1 h-1 rounded-full bg-amber-400" />
                </div>
              )}

              {/* Hitmarker */}
              {hud.hitMarkerType !== 'none' && (
                <svg
                  viewBox="0 0 32 32"
                  className={`absolute w-8 h-8 pointer-events-none ${
                    hud.hitMarkerType === 'headshot' || hud.hitMarkerType === 'kill'
                      ? 'text-red-500'
                      : 'text-white'
                  }`}
                >
                  <line x1="5" y1="5" x2="11" y2="11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="27" y1="5" x2="21" y2="11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="5" y1="27" x2="11" y2="21" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="27" y1="27" x2="21" y2="21" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              )}
            </div>
          </div>
        )}

        {/* Projected 3D Floating Damage Numbers */}
        {floatingDamages.map((dmg) => (
          <div
            key={dmg.id}
            className={`pointer-events-none fixed font-mono-num font-bold text-sm drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] ${
              dmg.headshot ? 'text-amber-400 text-base' : 'text-white'
            }`}
            style={{
              left: dmg.x,
              top: dmg.y,
              transform: 'translate(-50%, -100%)',
            }}
          >
            -{dmg.amount}
            {dmg.headshot && <span className="ml-1 text-[10px] text-red-400">CRÍTICO</span>}
          </div>
        ))}
      </div>

      {/* Bottom Ergonomic Touch & Desktop Controls */}
      <div className="flex items-end justify-between gap-3 p-3 sm:p-5">
        {/* Bottom-Left: Left-Thumb Fire + Cover + Weapon Slot Switch */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              engineRef.current?.toggleCover(false);
              engineRef.current?.setFiring(true);
            }}
            onPointerUp={(e) => {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              engineRef.current?.setFiring(false);
            }}
            onPointerCancel={() => {
              engineRef.current?.setFiring(false);
            }}
            className="min-h-[52px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 border-2 border-amber-200 font-display font-bold text-sm tracking-wide shadow-lg flex items-center justify-center gap-2 touch-none cursor-pointer transition-transform whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-5 h-5" />
            <span>DISPARAR</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              engineRef.current?.toggleCover();
            }}
            className={`touch-none min-h-[46px] px-4 py-2 rounded-lg border font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.isCovering
                ? 'bg-sky-500 text-slate-950 border-sky-300'
                : 'bg-[#0a0c10]/85 text-slate-100 border-white/15 hover:bg-slate-800'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>{hud.isCovering ? 'Salir de cobertura' : 'Cubrirse'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                engineRef.current?.switchWeaponSlot('primary');
              }}
              className={`touch-none min-h-[42px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 'primary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                  : 'bg-[#0a0c10]/85 text-slate-300 border-white/12 hover:bg-slate-800'
              }`}
            >
              1 · {primaryWeaponName}
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                engineRef.current?.switchWeaponSlot('secondary');
              }}
              className={`touch-none min-h-[42px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 'secondary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                  : 'bg-[#0a0c10]/85 text-slate-300 border-white/12 hover:bg-slate-800'
              }`}
            >
              2 · {secondaryWeaponName}
            </button>
          </div>
        </div>

        {/* Bottom-Right: Ammo + Reload + ADS + Thumb-Drag Fire Trigger */}
        <div className="pointer-events-auto flex items-end gap-2.5">
          <div className="flex flex-col items-end gap-2">
            {/* Ammo Counter */}
            <div className="rounded-lg bg-[#0a0c10]/85 border border-white/12 px-3.5 py-2 text-right">
              <div className="text-[11px] text-slate-400">{hud.weaponName}</div>
              <div className="font-display text-2xl font-bold font-mono-num leading-none mt-0.5">
                <span className={hud.ammo <= Math.ceil(hud.maxAmmo * 0.25) ? 'text-red-400' : 'text-white'}>
                  {hud.ammo}
                </span>
                <span className="text-slate-500 text-base"> / {hud.maxAmmo}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  engineRef.current?.triggerReload();
                }}
                className="touch-none min-h-[46px] px-3.5 py-2 rounded-lg bg-[#0a0c10]/85 border border-white/15 text-slate-100 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                <span>Recargar</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  engineRef.current?.toggleAds();
                }}
                className={`touch-none min-h-[46px] px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  hud.isAds
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-[#0a0c10]/85 text-slate-100 border-white/15 hover:bg-slate-800'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>Mirilla</span>
              </button>
            </div>
          </div>

          {/* Primary Ergonomic Fire Button (Supports holding + dragging thumb to track targets!) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              fireDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
              engineRef.current?.toggleCover(false);
              engineRef.current?.setFiring(true);
            }}
            onPointerMove={(e) => {
              const fd = fireDragRef.current;
              if (fd.pointerId !== e.pointerId) return;
              const dx = e.clientX - fd.lastX;
              const dy = e.clientY - fd.lastY;
              fd.lastX = e.clientX;
              fd.lastY = e.clientY;
              engineRef.current?.nudgeAim(dx, dy);
            }}
            onPointerUp={(e) => {
              if (fireDragRef.current.pointerId === e.pointerId) {
                fireDragRef.current.pointerId = null;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              engineRef.current?.setFiring(false);
            }}
            onPointerCancel={() => {
              fireDragRef.current.pointerId = null;
              engineRef.current?.setFiring(false);
            }}
            className="w-22 h-22 sm:w-24 sm:h-24 rounded-full bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 border-2 border-amber-200 font-display font-bold text-xs sm:text-sm tracking-wide shadow-lg flex flex-col items-center justify-center touch-none cursor-pointer transition-transform"
          >
            <Crosshair className="w-6 h-6 mb-0.5" />
            <span>DISPARAR</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function getShortWeaponName(id: keyof typeof WEAPONS): string {
  if (id === 'glock19') return 'Glock 19';
  if (id === 'mp5a3') return 'MP5A3';
  if (id === 'kriss_vector') return 'Vector .45';
  if (id === 'm4a1') return 'M4A1';
  if (id === 'ak47') return 'AK-47';
  if (id === 'benelli_m4') return 'Benelli M4';
  if (id === 'scar_h') return 'SCAR-H';
  if (id === 'm24_sws') return 'M24 SWS';
  if (id === 'm249_saw') return 'M249 SAW';
  return 'RPG-7';
}
