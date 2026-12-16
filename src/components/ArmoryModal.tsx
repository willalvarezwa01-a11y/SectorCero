import { useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import {
  CAMO_OPTIONS,
  computeWeaponStats,
  MAG_OPTIONS,
  MUZZLE_OPTIONS,
  OPTIC_OPTIONS,
  WEAPON_ORDER,
  WEAPONS,
} from '../data/weapons';
import {
  CamoId,
  MagId,
  MuzzleId,
  OpticId,
  PlayerProgress,
  WeaponCustomization,
  WeaponId,
} from '../types/game';
import { ArmoryViewport3D } from './ArmoryViewport3D';

interface ArmoryModalProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onClose: () => void;
}

type AttachmentTab = 'optic' | 'muzzle' | 'magazine' | 'camo';

export function ArmoryModal({ progress, onUpdateProgress, onClose }: ArmoryModalProps) {
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(progress.primaryWeapon);
  const [activeTab, setActiveTab] = useState<AttachmentTab>('optic');

  const spec = WEAPONS[selectedWeapon];
  const isUnlocked = progress.unlockedWeapons.includes(selectedWeapon);
  const currentConfig = progress.weaponConfigs[selectedWeapon];
  const stats = computeWeaponStats(selectedWeapon, currentConfig);

  const isPrimary = progress.primaryWeapon === selectedWeapon;
  const isSecondary = progress.secondaryWeapon === selectedWeapon;

  const handleEquipSlot = (slot: 'primary' | 'secondary') => {
    if (!isUnlocked) return;
    if (slot === 'primary' && progress.secondaryWeapon === selectedWeapon) {
      onUpdateProgress({
        ...progress,
        primaryWeapon: selectedWeapon,
        secondaryWeapon: progress.primaryWeapon,
      });
    } else if (slot === 'secondary' && progress.primaryWeapon === selectedWeapon) {
      onUpdateProgress({
        ...progress,
        secondaryWeapon: selectedWeapon,
        primaryWeapon: progress.secondaryWeapon,
      });
    } else {
      onUpdateProgress({
        ...progress,
        [slot === 'primary' ? 'primaryWeapon' : 'secondaryWeapon']: selectedWeapon,
      });
    }
  };

  const handleAttachmentClick = <T extends string>(
    category: AttachmentTab,
    id: T,
    cost: number,
    requiredLevel: number
  ) => {
    if (!isUnlocked) return;
    const key = `${category === 'magazine' ? 'mag' : category}:${id}`;
    const owned = cost === 0 || Boolean(progress.ownedAttachments[key]);

    if (!owned) {
      if (progress.level < requiredLevel || progress.credits < cost) return;
      onUpdateProgress({
        ...progress,
        credits: progress.credits - cost,
        ownedAttachments: {
          ...progress.ownedAttachments,
          [key]: true,
        },
        weaponConfigs: {
          ...progress.weaponConfigs,
          [selectedWeapon]: {
            ...currentConfig,
            [category]: id,
          } as WeaponCustomization,
        },
      });
      return;
    }

    onUpdateProgress({
      ...progress,
      weaponConfigs: {
        ...progress.weaponConfigs,
        [selectedWeapon]: {
          ...currentConfig,
          [category]: id,
        } as WeaponCustomization,
      },
    });
  };

  const statRows = [
    { label: 'Daño por impacto', value: stats.pellets > 1 ? `${stats.damage}×${stats.pellets}` : `${stats.damage}`, pct: Math.min(100, ((stats.damage * stats.pellets) / 280) * 100) },
    { label: 'Cadencia (RPM)', value: `${stats.fireRateRpm}`, pct: Math.min(100, (stats.fireRateRpm / 960) * 100) },
    { label: 'Control retroceso', value: `${Math.max(10, Math.round(100 - stats.recoilKick * 20))}%`, pct: Math.max(10, 100 - stats.recoilKick * 20) },
    { label: 'Precisión mira', value: `${Math.max(15, Math.round(100 - stats.adsSpreadDeg * 24))}%`, pct: Math.max(15, 100 - stats.adsSpreadDeg * 24) },
    { label: 'Capacidad cargador', value: `${stats.magSize}`, pct: Math.min(100, (stats.magSize / 100) * 100) },
  ];

  return (
    <div className="fixed inset-0 z-30 bg-[#090b0f]/95 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-6 px-6 py-4 border-b border-white/10">
        <div className="flex items-baseline gap-4">
          <h2 className="font-display text-xl font-bold tracking-wide text-white whitespace-nowrap">
            Armería Táctica 3D
          </h2>
          <span className="text-sm text-slate-400 whitespace-nowrap">
            Nivel {progress.level} · <span className="font-mono-num text-amber-400 font-semibold">{progress.credits} CR</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          <span>Volver</span>
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left: 3D Preview + Stats */}
        <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-white/10 min-h-[340px]">
          <div className="relative flex-1 min-h-[260px] bg-[#0d1017]">
            <ArmoryViewport3D weaponId={selectedWeapon} config={currentConfig} />

            {/* Top-left Weapon Identity */}
            <div className="pointer-events-none absolute top-4 left-5">
              <div className="text-xs text-amber-400 font-semibold">
                {spec.category} · {spec.caliber}
              </div>
              <div className="font-display text-2xl font-bold text-white mt-0.5">
                {spec.name}
              </div>
              <p className="text-xs text-slate-400 max-w-md mt-1 leading-relaxed">
                {spec.description}
              </p>
            </div>

            {!isUnlocked && (
              <div className="pointer-events-none absolute top-4 right-5 rounded-lg bg-slate-950/90 border border-amber-500/40 px-3.5 py-2 text-xs text-amber-300 flex items-center gap-2">
                <Lock className="w-4 h-4" />
                <span>
                  Desbloqueo: Nivel {spec.unlockLevel}
                  {spec.unlockMissionName ? ` o completar "${spec.unlockMissionName}"` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Ballistic Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-[#0b0e14] border-t border-white/10">
            {statRows.map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="truncate">{row.label}</span>
                  <span className="font-mono-num text-slate-100 font-semibold ml-1">{row.value}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${row.pct / 100})` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Arsenal List + Customization Panel */}
        <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto p-5 gap-5 bg-[#090b0f]">
          {/* Weapon Selector */}
          <div>
            <div className="text-xs font-semibold text-slate-400 mb-2.5">
              Arsenal disponible
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WEAPON_ORDER.map((id) => {
                const w = WEAPONS[id];
                const unlocked = progress.unlockedWeapons.includes(id);
                const selected = selectedWeapon === id;
                const equippedLabel =
                  progress.primaryWeapon === id
                    ? 'Primaria'
                    : progress.secondaryWeapon === id
                    ? 'Secundaria'
                    : null;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedWeapon(id)}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-800/90 border-amber-500 text-white'
                        : 'bg-[#10141d] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm truncate">{w.name}</span>
                      {!unlocked && <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
                      <span>{w.category}</span>
                      {equippedLabel ? (
                        <span className="text-amber-400 font-semibold">{equippedLabel}</span>
                      ) : !unlocked ? (
                        <span>Nivel {w.unlockLevel}</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Equip Primary / Secondary Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!isUnlocked || isPrimary}
              onClick={() => handleEquipSlot('primary')}
              className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                isPrimary
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : isUnlocked
                  ? 'bg-slate-800 text-slate-100 border-white/15 hover:bg-slate-700'
                  : 'bg-slate-900 text-slate-600 border-white/5 cursor-not-allowed'
              }`}
            >
              {isPrimary ? 'Equipada como Primaria' : 'Equipar Primaria'}
            </button>
            <button
              type="button"
              disabled={!isUnlocked || isSecondary}
              onClick={() => handleEquipSlot('secondary')}
              className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                isSecondary
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : isUnlocked
                  ? 'bg-slate-800 text-slate-100 border-white/15 hover:bg-slate-700'
                  : 'bg-slate-900 text-slate-600 border-white/5 cursor-not-allowed'
              }`}
            >
              {isSecondary ? 'Equipada como Secundaria' : 'Equipar Secundaria'}
            </button>
          </div>

          {/* Customization Tabs */}
          <div className="flex-1 flex flex-col">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#10141d] border border-white/10 mb-3">
              {(
                [
                  ['optic', 'Mira'],
                  ['muzzle', 'Cañón'],
                  ['magazine', 'Cargador'],
                  ['camo', 'Acabado'],
                ] as [AttachmentTab, string][]
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`flex-1 py-2 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tabId
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              {activeTab === 'optic' &&
                OPTIC_OPTIONS.map((opt) =>
                  renderAttachmentRow<OpticId>(
                    'optic',
                    opt,
                    currentConfig.optic === opt.id,
                    progress,
                    isUnlocked,
                    handleAttachmentClick
                  )
                )}
              {activeTab === 'muzzle' &&
                MUZZLE_OPTIONS.map((opt) =>
                  renderAttachmentRow<MuzzleId>(
                    'muzzle',
                    opt,
                    currentConfig.muzzle === opt.id,
                    progress,
                    isUnlocked,
                    handleAttachmentClick
                  )
                )}
              {activeTab === 'magazine' &&
                MAG_OPTIONS.map((opt) =>
                  renderAttachmentRow<MagId>(
                    'magazine',
                    opt,
                    currentConfig.magazine === opt.id,
                    progress,
                    isUnlocked,
                    handleAttachmentClick
                  )
                )}
              {activeTab === 'camo' &&
                CAMO_OPTIONS.map((opt) =>
                  renderAttachmentRow<CamoId>(
                    'camo',
                    opt,
                    currentConfig.camo === opt.id,
                    progress,
                    isUnlocked,
                    handleAttachmentClick
                  )
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function renderAttachmentRow<T extends string>(
  category: AttachmentTab,
  opt: { id: T; name: string; subtitle: string; cost: number; requiredLevel: number },
  equipped: boolean,
  progress: PlayerProgress,
  weaponUnlocked: boolean,
  onClick: (cat: AttachmentTab, id: T, cost: number, reqLvl: number) => void
) {
  const key = `${category === 'magazine' ? 'mag' : category}:${opt.id}`;
  const owned = opt.cost === 0 || Boolean(progress.ownedAttachments[key]);
  const levelOk = progress.level >= opt.requiredLevel;
  const canAfford = progress.credits >= opt.cost;
  const disabled = !weaponUnlocked || (!owned && (!levelOk || !canAfford));

  return (
    <button
      key={opt.id}
      type="button"
      disabled={disabled}
      onClick={() => onClick(category, opt.id, opt.cost, opt.requiredLevel)}
      className={`w-full text-left px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
        equipped
          ? 'bg-amber-500/15 border-amber-500 text-white'
          : disabled
          ? 'bg-[#0d1017] border-white/5 text-slate-500 cursor-not-allowed'
          : 'bg-[#10141d] border-white/10 text-slate-200 hover:border-white/25 cursor-pointer'
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-semibold truncate">{opt.name}</div>
        <div className="text-xs text-slate-400 truncate">{opt.subtitle}</div>
      </div>

      <div className="shrink-0 text-xs font-semibold whitespace-nowrap">
        {equipped ? (
          <span className="text-amber-400 flex items-center gap-1">
            <Check className="w-4 h-4" />
            Equipada
          </span>
        ) : owned ? (
          <span className="text-slate-300">Equipar</span>
        ) : !levelOk ? (
          <span className="text-slate-500">Req. Nivel {opt.requiredLevel}</span>
        ) : (
          <span className={`font-mono-num ${canAfford ? 'text-amber-400' : 'text-red-400'}`}>
            {opt.cost} CR
          </span>
        )}
      </div>
    </button>
  );
}
