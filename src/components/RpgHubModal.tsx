import { useCallback, useEffect, useState } from 'react';
import {
  Crosshair,
  Flame,
  HeartPulse,
  PlusCircle,
  Radio,
  RefreshCw,
  Server,
  Shield,
  Skull,
  Swords,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  computeEffectiveRpgTotals,
  getUpgradeCost,
  RPG_CLASS_ORDER,
  RPG_CLASSES,
  RPG_STAT_SPECS,
} from '../data/rpg';
import { ArenaMode, PlayerProgress, RpgClassId } from '../types/game';
import { fetchPublicRooms, PublicRoomSummary } from '../utils/multiplayerClient';
import { upgradeRpgAttribute } from '../utils/storage';

interface RpgHubModalProps {
  progress: PlayerProgress;
  initialArenaMode?: ArenaMode;
  onUpdateProgress: (next: PlayerProgress) => void;
  onStartOfflineArena: (mode: ArenaMode) => void;
  onStartOnlineArena: (mode: ArenaMode, roomCode: string, createNew: boolean, quickMatch?: boolean) => void;
  onClose: () => void;
}

const MODE_LABELS: Record<ArenaMode, { title: string; badge: string; desc: string }> = {
  pvp: {
    title: 'Duelo PvP Táctico (CoD Mobile)',
    badge: 'PvP · Hasta 8 jugadores + Bots',
    desc: 'Combate jugador contra jugador en 3D con reapariciones, blindaje, salto, agacharse y kill feed en tiempo real.',
  },
  battle_royale: {
    title: 'Battle Royale (Último en Pie)',
    badge: 'BR · Zona que se cierra + Loot',
    desc: 'Sobrevive en el mapa mientras se cierra la zona segura, recoge placas de kevlar, botiquines y elimina a todos.',
  },
  survival: {
    title: 'Supervivencia RPG por Rondas',
    badge: 'Co-op · Hasta 4 amigos + Jefes',
    desc: 'Aguanta oleadas infinitas con tu clase RPG y derrota jefes finales cada 3 rondas.',
  },
};

export function RpgHubModal({
  progress,
  initialArenaMode = 'pvp',
  onUpdateProgress,
  onStartOfflineArena,
  onStartOnlineArena,
  onClose,
}: RpgHubModalProps) {
  const [arenaMode, setArenaMode] = useState<ArenaMode>(initialArenaMode);
  const [roomInput, setRoomInput] = useState('');
  const [nameInput, setNameInput] = useState(progress.playerName || 'Operador-01');
  const [serverInput, setServerInput] = useState(progress.serverUrl || '');
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const totals = computeEffectiveRpgTotals(progress.rpgClass, progress.rpgUpgrades);

  const refreshRooms = useCallback(async () => {
    setLoadingRooms(true);
    const list = await fetchPublicRooms(serverInput || progress.serverUrl);
    setPublicRooms(list);
    setLoadingRooms(false);
  }, [progress.serverUrl, serverInput]);

  useEffect(() => {
    refreshRooms();
    const timer = window.setInterval(refreshRooms, 5000);
    return () => window.clearInterval(timer);
  }, [refreshRooms]);

  const handleSaveIdentity = (name: string, srv: string) => {
    onUpdateProgress({
      ...progress,
      playerName: name.trim().slice(0, 18) || 'Operador-01',
      serverUrl: srv.trim(),
    });
  };

  const handleSelectClass = (clsId: RpgClassId) => {
    onUpdateProgress({
      ...progress,
      rpgClass: clsId,
    });
  };

  const handleUpgradeStat = (statKey: keyof typeof progress.rpgUpgrades, cost: number, maxRank: number) => {
    const updated = upgradeRpgAttribute(progress, statKey, cost, maxRank);
    if (updated) onUpdateProgress(updated);
  };

  const filteredRooms = publicRooms.filter((r) => r.mode === arenaMode);

  return (
    <div className="fixed inset-0 z-30 bg-[#07090d]/92 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl max-h-[94vh] rounded-xl bg-[#10141d] border border-white/15 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <div className="text-xs font-semibold text-amber-400">
              MOVIMIENTO LIBRE 3D · ESTILO CALL OF DUTY MOBILE
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Multijugador Online PvP · Battle Royale · RPG Rondas
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono-num text-sm font-bold text-amber-400 bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 rounded-lg">
              {progress.credits} CR
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="h-10 w-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-white/10 bg-[#0b0e15] flex flex-wrap gap-2 shrink-0">
          {(['pvp', 'battle_royale', 'survival'] as ArenaMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setArenaMode(m)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                arenaMode === m
                  ? m === 'battle_royale'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                    : m === 'pvp'
                    ? 'bg-red-500 text-white border-red-300'
                    : 'bg-sky-500 text-slate-950 border-sky-300'
                  : 'bg-[#121722] text-slate-300 border-white/10 hover:bg-slate-800'
              }`}
            >
              {m === 'pvp' && <Crosshair className="w-3.5 h-3.5" />}
              {m === 'battle_royale' && <Skull className="w-3.5 h-3.5" />}
              {m === 'survival' && <Swords className="w-3.5 h-3.5" />}
              <span>
                {m === 'pvp' ? 'PvP Táctico' : m === 'battle_royale' ? 'Battle Royale' : 'RPG Rondas Co-op'}
              </span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: RPG Classes & Permanent Attribute Upgrades */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* RPG Class Selection */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-display text-sm font-bold text-white tracking-wide">
                  1. CLASE TÁCTICA RPG (HABILIDAD ACTIVA EN PARTIDA)
                </h3>
                <span className="text-xs text-slate-400">
                  Récord Rondas: <strong className="text-emerald-400 font-mono-num">{progress.bestSurvivalRound}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {RPG_CLASS_ORDER.map((id) => {
                  const cls = RPG_CLASSES[id];
                  const selected = progress.rpgClass === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectClass(id)}
                      className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-800/90 border-amber-400'
                          : 'bg-[#0a0c10] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-base font-bold text-white">{cls.name}</span>
                        <span
                          className="text-[11px] font-semibold px-2 py-0.5 rounded bg-black/40 border border-white/10"
                          style={{ color: cls.accentHex }}
                        >
                          {cls.roleTitle}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{cls.description}</p>
                      <div className="mt-2.5 pt-2 border-t border-white/10 text-[11px] text-slate-300">
                        <span className="font-semibold text-amber-300">Habilidad ({cls.skillCooldownSec}s): </span>
                        {cls.skillName} — {cls.skillDesc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Permanent Attribute Upgrades */}
            <div>
              <h3 className="font-display text-sm font-bold text-white tracking-wide mb-2.5">
                2. MEJORAS RPG PERMANENTES (ONLINE Y OFFLINE)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {RPG_STAT_SPECS.map((spec) => {
                  const rank = progress.rpgUpgrades[spec.key];
                  const cost = getUpgradeCost(spec, rank);
                  const maxed = rank >= spec.maxRank;
                  const canAfford = progress.credits >= cost && !maxed;

                  return (
                    <div
                      key={spec.key}
                      className="rounded-xl bg-[#0a0c10] border border-white/10 p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-white">{spec.label}</span>
                          <span className="font-mono-num text-xs text-amber-400">
                            Nv. {rank} / {spec.maxRank}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">{spec.effect}</div>
                      </div>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: spec.maxRank }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`h-1.5 flex-1 rounded-sm ${
                              idx < rank ? 'bg-amber-400' : 'bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleUpgradeStat(spec.key, cost, spec.maxRank)}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                          maxed
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? (
                          <span>NIVEL MÁXIMO</span>
                        ) : (
                          <>
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>Mejorar ({cost} CR)</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Stats + Identity + Online Matchmaking / Live Rooms / Offline Bots */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Mode Summary Banner */}
            <div className="rounded-xl bg-[#0a0c10] border border-amber-500/35 p-4">
              <div className="text-[11px] font-bold text-amber-400">{MODE_LABELS[arenaMode].badge}</div>
              <div className="font-display text-base font-bold text-white mt-0.5">
                {MODE_LABELS[arenaMode].title}
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{MODE_LABELS[arenaMode].desc}</p>
              <div className="grid grid-cols-4 gap-1.5 mt-3 text-[11px]">
                <div className="rounded bg-[#121722] p-2 text-center">
                  <HeartPulse className="w-3.5 h-3.5 text-emerald-400 mx-auto mb-0.5" />
                  <span className="font-mono-num font-bold text-white">{totals.maxHp}</span>
                </div>
                <div className="rounded bg-[#121722] p-2 text-center">
                  <Shield className="w-3.5 h-3.5 text-sky-400 mx-auto mb-0.5" />
                  <span className="font-mono-num font-bold text-white">{totals.maxArmor}</span>
                </div>
                <div className="rounded bg-[#121722] p-2 text-center">
                  <Flame className="w-3.5 h-3.5 text-amber-400 mx-auto mb-0.5" />
                  <span className="font-mono-num font-bold text-white">{Math.round(totals.damageMult * 100)}%</span>
                </div>
                <div className="rounded bg-[#121722] p-2 text-center">
                  <Zap className="w-3.5 h-3.5 text-violet-400 mx-auto mb-0.5" />
                  <span className="font-mono-num font-bold text-white">{Math.round(totals.speedMult * 100)}%</span>
                </div>
              </div>
            </div>

            {/* Operator Name & Optional Server URL */}
            <div className="rounded-xl bg-[#0a0c10] border border-white/10 p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Tu Nombre de Operador</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowNetworkConfig((v) => !v)}
                  className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <Server className="w-3 h-3" />
                  <span>{showNetworkConfig ? 'Ocultar servidor' : 'Servidor APK / LAN'}</span>
                </button>
              </div>

              <input
                type="text"
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => handleSaveIdentity(nameInput, serverInput)}
                placeholder="Operador-01"
                className="w-full h-10 px-3 rounded-lg bg-[#141923] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
              />

              {showNetworkConfig && (
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-slate-400">
                    URL servidor personalizada (opcional; por defecto conecta a la nube):
                  </label>
                  <input
                    type="text"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                    onBlur={() => handleSaveIdentity(nameInput, serverInput)}
                    placeholder="https://ais-pre-7gxzmygq4zjp5hmjsxq7es-800205625901.us-west2.run.app"
                    className="w-full h-9 px-3 rounded-lg bg-[#141923] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
                  />
                </div>
              )}
            </div>

            {/* Online Matchmaking + Live Room Browser */}
            <div className="rounded-xl bg-[#0a0c10] border border-sky-500/40 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <span className="font-display text-sm font-bold text-white">
                    Salas ONLINE ({MODE_LABELS[arenaMode].title.split(' ')[0]})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={refreshRooms}
                  className="text-[11px] text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveIdentity(nameInput, serverInput);
                    onStartOnlineArena(arenaMode, '', false, true);
                  }}
                  className="min-h-[42px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Partida Rápida</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSaveIdentity(nameInput, serverInput);
                    onStartOnlineArena(arenaMode, '', true, false);
                  }}
                  className="min-h-[42px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                  <span>Crear Sala</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  placeholder="CÓDIGO DE SALA"
                  className="flex-1 h-10 px-3 rounded-lg bg-[#141923] border border-white/15 font-mono-num text-xs uppercase tracking-wider text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={roomInput.trim().length < 3}
                  onClick={() => {
                    handleSaveIdentity(nameInput, serverInput);
                    onStartOnlineArena(arenaMode, roomInput.trim().toUpperCase(), false, false);
                  }}
                  className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/15 text-xs font-semibold text-white cursor-pointer"
                >
                  Unirse
                </button>
              </div>

              {/* Active Rooms List */}
              <div className="rounded-lg bg-[#121722] border border-white/10 p-2.5 flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                <div className="text-[10px] font-bold text-slate-400">
                  SALAS ACTIVAS AHORA ({filteredRooms.length})
                </div>
                {filteredRooms.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-1">
                    No hay salas abiertas en este modo. Toca «Partida Rápida» o «Crear Sala» y aparecerá aquí para tus amigos.
                  </div>
                ) : (
                  filteredRooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between gap-2 rounded bg-[#0a0c10] px-2.5 py-1.5 border border-white/10 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-sky-300">{r.code}</span>
                        <span className="text-slate-400 ml-2 font-mono-num">
                          {r.players}/{r.maxPlayers} conectados
                        </span>
                        <div className="text-[10px] text-slate-500 truncate">
                          {r.playerNames.join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleSaveIdentity(nameInput, serverInput);
                          onStartOnlineArena(arenaMode, r.code, false, false);
                        }}
                        className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Entrar
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Offline Practice with Bots Launch */}
            <button
              type="button"
              onClick={() => {
                handleSaveIdentity(nameInput, serverInput);
                onStartOfflineArena(arenaMode);
              }}
              className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="text-left">
                <div className="font-display text-sm font-bold">
                  Jugar OFFLINE vs Bots ({arenaMode === 'battle_royale' ? 'Battle Royale' : arenaMode === 'pvp' ? 'PvP Táctico' : 'Rondas RPG'})
                </div>
                <div className="text-[11px] font-medium text-slate-900">
                  Acción inmediata sin internet · Layout editable en partida
                </div>
              </div>
              <Swords className="w-5 h-5 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
