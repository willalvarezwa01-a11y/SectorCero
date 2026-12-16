import { useState } from 'react';
import {
  Flame,
  HeartPulse,
  PlusCircle,
  Radio,
  Server,
  Shield,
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
import { PlayerProgress, RpgClassId } from '../types/game';
import { upgradeRpgAttribute } from '../utils/storage';

interface RpgHubModalProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onStartOfflineSurvival: () => void;
  onStartOnlineSurvival: (roomCode: string, createNew: boolean) => void;
  onClose: () => void;
}

export function RpgHubModal({
  progress,
  onUpdateProgress,
  onStartOfflineSurvival,
  onStartOnlineSurvival,
  onClose,
}: RpgHubModalProps) {
  const [roomInput, setRoomInput] = useState('');
  const [nameInput, setNameInput] = useState(progress.playerName || 'Operador-01');
  const [serverInput, setServerInput] = useState(progress.serverUrl || '');
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);

  const totals = computeEffectiveRpgTotals(progress.rpgClass, progress.rpgUpgrades);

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

  return (
    <div className="fixed inset-0 z-30 bg-[#07090d]/92 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl max-h-[94vh] rounded-xl bg-[#10141d] border border-white/15 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <div className="text-xs font-semibold text-amber-400">
              MOVIMIENTO LIBRE · MODO RPG ONLINE & OFFLINE
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Supervivencia por Rondas + Progresión RPG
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

          {/* Right: Effective RPG Stats + Offline / Online Friends Launch */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Effective RPG Stats Summary */}
            <div className="rounded-xl bg-[#0a0c10] border border-white/10 p-4">
              <div className="text-xs font-semibold text-slate-400 mb-3">ESTADÍSTICAS TOTALES DE COMBATE</div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-[#121722] p-2.5 flex items-center gap-2">
                  <HeartPulse className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-slate-400">Salud Máxima</div>
                    <div className="font-mono-num font-bold text-white text-sm">{totals.maxHp} HP</div>
                  </div>
                </div>
                <div className="rounded-lg bg-[#121722] p-2.5 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="text-slate-400">Blindaje Máximo</div>
                    <div className="font-mono-num font-bold text-white text-sm">{totals.maxArmor} AP</div>
                  </div>
                </div>
                <div className="rounded-lg bg-[#121722] p-2.5 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-slate-400">Multiplicador Daño</div>
                    <div className="font-mono-num font-bold text-white text-sm">
                      {Math.round(totals.damageMult * 100)}%
                    </div>
                  </div>
                </div>
                <div className="rounded-lg bg-[#121722] p-2.5 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-violet-400 shrink-0" />
                  <div>
                    <div className="text-slate-400">Movilidad Táctica</div>
                    <div className="font-mono-num font-bold text-white text-sm">
                      {Math.round(totals.speedMult * 100)}%
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Operator Name & Optional APK Server URL */}
            <div className="rounded-xl bg-[#0a0c10] border border-white/10 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Nombre de Operador</span>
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
                    URL del servidor (solo si juegas desde APK fuera del navegador):
                  </label>
                  <input
                    type="text"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                    onBlur={() => handleSaveIdentity(nameInput, serverInput)}
                    placeholder="https://tu-servidor-sector-cero.run.app"
                    className="w-full h-9 px-3 rounded-lg bg-[#141923] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
                  />
                </div>
              )}
            </div>

            {/* Offline Survival Launch */}
            <button
              type="button"
              onClick={() => {
                handleSaveIdentity(nameInput, serverInput);
                onStartOfflineSurvival();
              }}
              className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="text-left">
                <div className="font-display text-base font-bold">Supervivencia OFFLINE (Solo)</div>
                <div className="text-xs font-medium text-slate-900">
                  Movimiento libre 3D · Oleadas infinitas + Jefes cada 3 rondas
                </div>
              </div>
              <Swords className="w-6 h-6 shrink-0" />
            </button>

            {/* Online Co-op Friends Launch */}
            <div className="rounded-xl bg-[#0a0c10] border border-sky-500/35 p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                <span className="font-display text-base font-bold text-white">
                  Cooperativo ONLINE con Amigos (Hasta 4)
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Crea una sala para obtener un código y compártelo con tus amigos, o ingresa su código para aguantar juntos la mayor cantidad de rondas.
              </p>

              <button
                type="button"
                onClick={() => {
                  handleSaveIdentity(nameInput, serverInput);
                  onStartOnlineSurvival('', true);
                }}
                className="min-h-[42px] w-full rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Radio className="w-4 h-4" />
                <span>Crear Sala Online Nueva</span>
              </button>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  placeholder="CÓDIGO (ej. A4K9P)"
                  className="flex-1 h-10 px-3 rounded-lg bg-[#141923] border border-white/15 font-mono-num text-sm uppercase tracking-wider text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={roomInput.trim().length < 3}
                  onClick={() => {
                    handleSaveIdentity(nameInput, serverInput);
                    onStartOnlineSurvival(roomInput.trim().toUpperCase(), false);
                  }}
                  className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-white/15 text-sm font-semibold text-white cursor-pointer"
                >
                  Unirse
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
