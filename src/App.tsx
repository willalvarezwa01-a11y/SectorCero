import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Home, Play, RotateCcw, Wrench } from 'lucide-react';
import { ARCameraMode } from './components/ARCameraMode';
import { ArmoryModal } from './components/ArmoryModal';
import { FloatingDamageEvent, GameEngineHandle, GameViewport3D } from './components/GameViewport3D';
import { MainMenu } from './components/MainMenu';
import { getShortWeaponName, MissionHUD } from './components/MissionHUD';
import { RpgHubModal } from './components/RpgHubModal';
import { SurvivalArena3D } from './components/SurvivalArena3D';
import { MISSIONS } from './data/missions';
import { WEAPONS } from './data/weapons';
import { audioSynth } from './engine/audioSynth';
import { ArenaMode, HudSnapshot, MissionDef, PlayerProgress, WeaponId } from './types/game';
import { enterImmersiveFullscreen } from './utils/fullscreen';
import { applyMissionRewards, applySurvivalRewards, loadProgress, saveProgress } from './utils/storage';

type ScreenState =
  | { view: 'menu' }
  | { view: 'playing'; mission: MissionDef; runKey: number }
  | {
      view: 'survival';
      arenaMode: ArenaMode;
      isOnline: boolean;
      roomCode: string;
      createNew: boolean;
      quickMatch: boolean;
      runKey: number;
    }
  | { view: 'ar'; runKey: number }
  | {
      view: 'summary';
      mission: MissionDef;
      victory: boolean;
      score: number;
      kills: number;
      headshots: number;
      accuracy: number;
      earnedCredits: number;
      earnedXp: number;
      leveledUp: boolean;
      newlyUnlockedWeapons: WeaponId[];
    };

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  armor: 60,
  maxArmor: 60,
  ammo: 30,
  maxAmmo: 30,
  isReloading: false,
  reloadProgress: 0,
  isCovering: false,
  isAds: false,
  isMoving: false,
  activeSlot: 'primary',
  weaponName: 'HK MP5A3',
  optic: 'iron',
  sectorIndex: 0,
  totalSectors: 3,
  sectorTitle: '',
  objectiveText: '',
  enemiesRemaining: 0,
  score: 0,
  combo: 0,
  headshots: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
  alertMessage: null,
  damageFlash: 0,
  hitMarkerType: 'none',
  laserWarning: false,
  activeBoss: null,
};

export default function App() {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [screen, setScreen] = useState<ScreenState>({ view: 'menu' });
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [rpgHubMode, setRpgHubMode] = useState<ArenaMode | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [floatingDamages, setFloatingDamages] = useState<FloatingDamageEvent[]>([]);

  const engineRef = useRef<GameEngineHandle | null>(null);

  const handleUpdateProgress = useCallback((next: PlayerProgress) => {
    setProgress(next);
    saveProgress(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioSynth.setMuted(next);
      return next;
    });
  }, []);

  const handleStartMission = useCallback((mission: MissionDef) => {
    enterImmersiveFullscreen();
    setPaused(false);
    setFloatingDamages([]);
    setHud({
      ...INITIAL_HUD,
      sectorTitle: mission.sectors[0].title,
      objectiveText: mission.sectors[0].objectiveText,
      totalSectors: mission.sectors.length,
    });
    setScreen({ view: 'playing', mission, runKey: Date.now() });
  }, []);

  const handleSurvivalRewards = useCallback(
    (roundReached: number, creditsEarned: number, xpEarned: number) => {
      setProgress((prev) => applySurvivalRewards(prev, roundReached, creditsEarned, xpEarned).next);
    },
    []
  );

  const handleArRewards = useCallback((creditsEarned: number, xpEarned: number) => {
    setProgress((prev) => applySurvivalRewards(prev, prev.bestSurvivalRound, creditsEarned, xpEarned).next);
  }, []);

  const handleFloatingDamage = useCallback((evt: FloatingDamageEvent) => {
    setFloatingDamages((prev) => [...prev.slice(-8), evt]);
    window.setTimeout(() => {
      setFloatingDamages((prev) => prev.filter((item) => item.id !== evt.id));
    }, 520);
  }, []);

  const handleMissionComplete = useCallback(
    (stats: { score: number; kills: number; headshots: number; accuracy: number }) => {
      if (screen.view !== 'playing') return;
      const mission = screen.mission;
      const bonusCredits = Math.round(stats.headshots * 15 + stats.accuracy * 1.2);
      const totalCredits = mission.rewardCredits + bonusCredits;
      const totalXp = mission.rewardXp + Math.round(stats.kills * 12);

      const { next, leveledUp, newlyUnlockedWeapons } = applyMissionRewards(
        progress,
        mission.id,
        stats.score,
        stats.accuracy,
        totalCredits,
        totalXp,
        mission.unlocksWeapon
      );
      setProgress(next);
      setScreen({
        view: 'summary',
        mission,
        victory: true,
        score: stats.score,
        kills: stats.kills,
        headshots: stats.headshots,
        accuracy: stats.accuracy,
        earnedCredits: totalCredits,
        earnedXp: totalXp,
        leveledUp,
        newlyUnlockedWeapons,
      });
    },
    [progress, screen]
  );

  const handleMissionFailed = useCallback(
    (stats: { score: number; kills: number }) => {
      if (screen.view !== 'playing') return;
      const mission = screen.mission;
      const consolationCredits = Math.max(40, stats.kills * 12);
      const consolationXp = Math.max(25, stats.kills * 8);

      const next: PlayerProgress = {
        ...progress,
        credits: progress.credits + consolationCredits,
        xp: progress.xp + consolationXp,
      };
      handleUpdateProgress(next);

      setScreen({
        view: 'summary',
        mission,
        victory: false,
        score: stats.score,
        kills: stats.kills,
        headshots: 0,
        accuracy: 0,
        earnedCredits: consolationCredits,
        earnedXp: consolationXp,
        leveledUp: false,
        newlyUnlockedWeapons: [],
      });
    },
    [handleUpdateProgress, progress, screen]
  );

  // Escape key toggles pause during mission
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && screen.view === 'playing') {
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen.view]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090b0f]">
      {screen.view === 'menu' && (
        <MainMenu
          progress={progress}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenArmory={() => setArmoryOpen(true)}
          onOpenRpgHub={(m) => setRpgHubMode(m || 'pvp')}
          onOpenArCamera={() => {
            enterImmersiveFullscreen();
            setScreen({ view: 'ar', runKey: Date.now() });
          }}
          onStartMission={handleStartMission}
        />
      )}

      {screen.view === 'survival' && (
        <SurvivalArena3D
          key={`surv-${screen.runKey}`}
          progress={progress}
          arenaMode={screen.arenaMode}
          isOnline={screen.isOnline}
          roomCode={screen.roomCode}
          createNewRoom={screen.createNew}
          quickMatch={screen.quickMatch}
          muted={muted}
          onToggleMute={handleToggleMute}
          onUpdateProgress={handleUpdateProgress}
          onSaveRewards={handleSurvivalRewards}
          onExit={() => setScreen({ view: 'menu' })}
        />
      )}

      {screen.view === 'ar' && (
        <ARCameraMode
          key={`ar-${screen.runKey}`}
          progress={progress}
          muted={muted}
          onToggleMute={handleToggleMute}
          onUpdateProgress={handleUpdateProgress}
          onSaveRewards={handleArRewards}
          onExit={() => setScreen({ view: 'menu' })}
        />
      )}

      {screen.view === 'playing' && (
        <div className="relative w-full h-full">
          <GameViewport3D
            key={`${screen.mission.id}-${screen.runKey}`}
            ref={engineRef}
            mission={screen.mission}
            primaryWeapon={progress.primaryWeapon}
            secondaryWeapon={progress.secondaryWeapon}
            weaponConfigs={progress.weaponConfigs}
            paused={paused}
            onHudUpdate={setHud}
            onFloatingDamage={handleFloatingDamage}
            onMissionComplete={handleMissionComplete}
            onMissionFailed={handleMissionFailed}
          />

          <MissionHUD
            hud={hud}
            primaryWeaponName={getShortWeaponName(progress.primaryWeapon)}
            secondaryWeaponName={getShortWeaponName(progress.secondaryWeapon)}
            engineRef={engineRef}
            floatingDamages={floatingDamages}
            muted={muted}
            onToggleMute={handleToggleMute}
            onPause={() => setPaused(true)}
          />

          {paused && (
            <div className="fixed inset-0 z-20 bg-[#090b0f]/88 flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-xl bg-[#10141d] border border-white/15 p-6 flex flex-col gap-3">
                <h2 className="font-display text-xl font-bold text-white">Misión en Pausa</h2>
                <p className="text-xs text-slate-400">
                  {screen.mission.title} · {hud.sectorTitle}
                </p>

                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="min-h-[44px] w-full rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer mt-2"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>Reanudar</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleStartMission(screen.mission)}
                  className="min-h-[44px] w-full rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reiniciar misión</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    setScreen({ view: 'menu' });
                  }}
                  className="min-h-[44px] w-full rounded-lg bg-transparent border border-white/15 hover:bg-slate-800 text-slate-300 font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  <span>Volver al menú</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {screen.view === 'summary' && (
        <div className="h-full w-full flex items-center justify-center p-4 bg-[#090b0f]">
          <div className="w-full max-w-lg rounded-xl bg-[#10141d] border border-white/15 p-6 sm:p-7 flex flex-col gap-5">
            <div>
              <div
                className={`text-xs font-semibold ${
                  screen.victory ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {screen.victory ? 'OPERACIÓN COMPLETADA' : 'OPERADOR ABATIDO'}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                {screen.mission.title}
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Puntuación</div>
                <div className="font-mono-num text-lg font-bold text-white mt-0.5">
                  {screen.score.toLocaleString('es-ES')}
                </div>
              </div>
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Bajas</div>
                <div className="font-mono-num text-lg font-bold text-white mt-0.5">
                  {screen.kills}
                </div>
              </div>
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Cabeza</div>
                <div className="font-mono-num text-lg font-bold text-amber-400 mt-0.5">
                  {screen.headshots}
                </div>
              </div>
              <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">Precisión</div>
                <div className="font-mono-num text-lg font-bold text-sky-300 mt-0.5">
                  {screen.accuracy}%
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[#0a0c10] border border-white/10 p-4 flex flex-col gap-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Recompensa obtenida</span>
                <span className="font-mono-num text-amber-400 font-semibold">
                  +{screen.earnedCredits} CR · +{screen.earnedXp} XP
                </span>
              </div>
              {screen.leveledUp && (
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs pt-1">
                  <Award className="w-4 h-4" />
                  <span>¡Subiste al Nivel {progress.level}!</span>
                </div>
              )}
              {screen.newlyUnlockedWeapons.length > 0 && (
                <div className="text-xs text-amber-300 font-semibold pt-1">
                  Nueva arma desbloqueada:{' '}
                  {screen.newlyUnlockedWeapons.map((id) => WEAPONS[id].name).join(', ')}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setArmoryOpen(true)}
                className="flex-1 min-h-[44px] px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-4 h-4 text-amber-400" />
                <span>Armería</span>
              </button>

              {screen.victory && screen.mission.order < MISSIONS.length ? (
                <button
                  type="button"
                  onClick={() => handleStartMission(MISSIONS[screen.mission.order])}
                  className="flex-1 min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>Siguiente nivel</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleStartMission(screen.mission)}
                  className="flex-1 min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reintentar</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setScreen({ view: 'menu' })}
                className="w-full min-h-[42px] rounded-lg bg-transparent border border-white/12 hover:bg-slate-800 text-slate-300 text-sm font-medium cursor-pointer"
              >
                Volver al menú de misiones
              </button>
            </div>
          </div>
        </div>
      )}

      {armoryOpen && (
        <ArmoryModal
          progress={progress}
          onUpdateProgress={handleUpdateProgress}
          onClose={() => setArmoryOpen(false)}
        />
      )}

      {rpgHubMode && (
        <RpgHubModal
          progress={progress}
          initialArenaMode={rpgHubMode}
          onUpdateProgress={handleUpdateProgress}
          onStartOfflineArena={(mode) => {
            enterImmersiveFullscreen();
            setRpgHubMode(null);
            setScreen({
              view: 'survival',
              arenaMode: mode,
              isOnline: false,
              roomCode: '',
              createNew: false,
              quickMatch: false,
              runKey: Date.now(),
            });
          }}
          onStartOnlineArena={(mode, roomCode, createNew, quickMatch = false) => {
            enterImmersiveFullscreen();
            setRpgHubMode(null);
            setScreen({
              view: 'survival',
              arenaMode: mode,
              isOnline: true,
              roomCode,
              createNew,
              quickMatch,
              runKey: Date.now(),
            });
          }}
          onClose={() => setRpgHubMode(null)}
        />
      )}
    </div>
  );
}
