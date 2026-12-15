import { Crosshair, Play, ShieldCheck, Star, Volume2, VolumeX, Wrench } from 'lucide-react';
import { MISSIONS } from '../data/missions';
import { WEAPONS } from '../data/weapons';
import { MissionDef, PlayerProgress } from '../types/game';
import { xpRequiredForLevel } from '../utils/storage';

interface MainMenuProps {
  progress: PlayerProgress;
  muted: boolean;
  onToggleMute: () => void;
  onOpenArmory: () => void;
  onStartMission: (mission: MissionDef) => void;
}

export function MainMenu({
  progress,
  muted,
  onToggleMute,
  onOpenArmory,
  onStartMission,
}: MainMenuProps) {
  const nextXp = xpRequiredForLevel(progress.level);
  const xpPct = Math.min(100, Math.round((progress.xp / nextXp) * 100));

  return (
    <div className="h-full w-full bg-[#090b0f] text-slate-100 flex flex-col overflow-y-auto">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-white/10 shrink-0">
        <div className="font-display text-xl font-bold tracking-wider text-white whitespace-nowrap shrink-0">
          SECTOR CERO
        </div>

        <div className="hidden sm:flex items-center gap-4 text-sm text-slate-300 whitespace-nowrap">
          <span>
            Nivel <strong className="font-mono-num text-white">{progress.level}</strong>
          </span>
          <span className="text-slate-600">/</span>
          <span className="font-mono-num text-xs text-slate-400">
            {progress.xp} / {nextXp} XP
          </span>
          <span className="text-slate-600">/</span>
          <span className="font-mono-num font-semibold text-amber-400">
            {progress.credits} CR
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
            className="h-10 w-10 flex items-center justify-center rounded-lg bg-[#121620] border border-white/12 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenArmory}
            className="h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Wrench className="w-4 h-4" />
            <span>Armería 3D</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-5 py-6 flex-1 flex flex-col gap-6">
        {/* Loadout Summary + XP Bar */}
        <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 rounded-xl bg-[#10141d] border border-white/10 p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-semibold text-amber-400">
                Operaciones tácticas en primera persona
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 text-balance">
                Despliegue por sectores con cobertura y arsenal personalizable
              </h1>
              <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">
                Controla la mira deslizando el dedo o moviendo el cursor. Cúbrete tras las barreras para recargar tu blindaje y avanza automáticamente al siguiente punto táctico tras despejar cada sector.
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
              <span>Arrastrar / Cursor: Apuntar</span>
              <span>·</span>
              <span>Botón Fuego / Clic: Disparar</span>
              <span>·</span>
              <span>Mirilla / Clic Derecho: Zoom ADS</span>
              <span>·</span>
              <span>Cubrirse / Espacio: Protegerse</span>
            </div>
          </div>

          <div className="md:col-span-5 rounded-xl bg-[#10141d] border border-white/10 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                <span>Progreso de Rango · Nivel {progress.level}</span>
                <span className="font-mono-num text-amber-400">{xpPct}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-transform duration-300 origin-left"
                  style={{ transform: `scaleX(${xpPct / 100})` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Arma Primaria</div>
                <div className="font-display text-sm font-bold text-white mt-0.5 truncate">
                  {WEAPONS[progress.primaryWeapon].name}
                </div>
                <div className="text-[11px] text-amber-400 mt-0.5">
                  {WEAPONS[progress.primaryWeapon].caliber}
                </div>
              </div>
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Arma Secundaria</div>
                <div className="font-display text-sm font-bold text-white mt-0.5 truncate">
                  {WEAPONS[progress.secondaryWeapon].name}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {WEAPONS[progress.secondaryWeapon].caliber}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenArmory}
              className="w-full min-h-[42px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Crosshair className="w-4 h-4 text-amber-400" />
              <span>Personalizar armas y miras</span>
            </button>
          </div>
        </section>

        {/* Missions Grid */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-lg font-bold text-white">
              Misiones de Combate (4 Niveles)
            </h2>
            <span className="text-xs text-slate-400 font-mono-num">
              {Object.keys(progress.completedMissions).length} / {MISSIONS.length} completadas
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MISSIONS.map((mission) => {
              const record = progress.completedMissions[mission.id];
              const unlockWeaponSpec = mission.unlocksWeapon ? WEAPONS[mission.unlocksWeapon] : null;
              const alreadyUnlocked =
                mission.unlocksWeapon && progress.unlockedWeapons.includes(mission.unlocksWeapon);

              return (
                <div
                  key={mission.id}
                  className="rounded-xl bg-[#10141d] border border-white/10 p-5 flex flex-col justify-between gap-4 hover:border-amber-500/40 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Nivel 0{mission.order} · {mission.location}
                      </span>
                      <span className="font-mono-num text-slate-300">
                        {mission.sectors.length} sectores
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-bold text-white mt-1.5">
                      {mission.title}
                    </h3>

                    <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                      {mission.briefing}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 pt-3 border-t border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-slate-300">
                        Recompensa:{' '}
                        <span className="font-mono-num text-amber-400 font-semibold">
                          +{mission.rewardCredits} CR
                        </span>
                        <span className="mx-1.5 text-slate-600">·</span>
                        <span className="font-mono-num text-sky-300">+{mission.rewardXp} XP</span>
                      </div>

                      {unlockWeaponSpec && (
                        <div className="text-slate-300 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span>
                            {alreadyUnlocked
                              ? `Desbloqueada: ${unlockWeaponSpec.name}`
                              : `Desbloquea: ${unlockWeaponSpec.name}`}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      {record ? (
                        <div className="flex items-center gap-2 text-xs text-slate-300">
                          <div className="flex items-center gap-0.5 text-amber-400">
                            {[1, 2, 3].map((idx) => (
                              <Star
                                key={idx}
                                className={`w-3.5 h-3.5 ${
                                  idx <= record.stars ? 'fill-amber-400' : 'text-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="font-mono-num">
                            Mejor: {record.bestScore.toLocaleString('es-ES')} pts · {record.bestAccuracy}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Nivel recomendado: {mission.recommendedLevel}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onStartMission(mission)}
                        className="min-h-[42px] px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <Play className="w-4 h-4 fill-slate-950" />
                        <span>Desplegar</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
