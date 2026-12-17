import { DEFAULT_WEAPON_CONFIG, WEAPON_ORDER, WEAPONS } from '../data/weapons';
import { CustomHudLayout, PlayerProgress, RpgUpgrades, WeaponCustomization, WeaponId } from '../types/game';

const STORAGE_KEY = 'sector_cero_progress_v2';

export const DEFAULT_HUD_LAYOUT: CustomHudLayout = {
  joystick: { xPct: 14, yPct: 78, scale: 1.0 },
  fireLeft: { xPct: 15, yPct: 53, scale: 0.94 },
  sprint: { xPct: 28, yPct: 68, scale: 1.0 },
  skill: { xPct: 29, yPct: 84, scale: 1.0 },
  grenade: { xPct: 64, yPct: 68, scale: 1.0 },
  streak: { xPct: 39, yPct: 76, scale: 1.0 },
  weapons: { xPct: 50, yPct: 90, scale: 1.0 },
  cover: { xPct: 56, yPct: 80, scale: 0.96 },
  reload: { xPct: 74, yPct: 66, scale: 1.0 },
  crouch: { xPct: 66, yPct: 82, scale: 1.0 },
  jump: { xPct: 76, yPct: 82, scale: 1.0 },
  ads: { xPct: 87, yPct: 56, scale: 1.0 },
  fire: { xPct: 88, yPct: 77, scale: 1.0 },
};

export function xpRequiredForLevel(level: number): number {
  return 100 + (level - 1) * 140;
}

export function createInitialProgress(): PlayerProgress {
  const configs = {} as Record<WeaponId, WeaponCustomization>;
  for (const id of WEAPON_ORDER) {
    configs[id] = { ...DEFAULT_WEAPON_CONFIG };
  }

  return {
    playerName: 'Operador-01',
    serverUrl: '',
    level: 1,
    xp: 0,
    credits: 450,
    unlockedWeapons: ['glock19', 'mp5a3', 'p90', 'fn_fal', 'rpg7'],
    ownedAttachments: {
      'optic:iron': true,
      'muzzle:standard': true,
      'mag:standard': true,
      'camo:black': true,
    },
    weaponConfigs: configs,
    primaryWeapon: 'mp5a3',
    secondaryWeapon: 'glock19',
    completedMissions: {},
    rpgClass: 'vanguardia',
    rpgUpgrades: {
      vitality: 0,
      armor: 0,
      firepower: 0,
      agility: 0,
    },
    bestSurvivalRound: 0,
    autoFire: false,
    hudLayout: { ...DEFAULT_HUD_LAYOUT },
  };
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('sector_cero_progress_v1');
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const base = createInitialProgress();
    const merged: PlayerProgress = {
      ...base,
      ...parsed,
      ownedAttachments: {
        ...base.ownedAttachments,
        ...(parsed.ownedAttachments || {}),
      },
      weaponConfigs: {
        ...base.weaponConfigs,
        ...(parsed.weaponConfigs || {}),
      },
      completedMissions: {
        ...(parsed.completedMissions || {}),
      },
      rpgUpgrades: {
        ...base.rpgUpgrades,
        ...(parsed.rpgUpgrades || {}),
      },
      hudLayout: {
        ...DEFAULT_HUD_LAYOUT,
        ...(parsed.hudLayout || {}),
      },
    };
    const unlocked = new Set<WeaponId>(merged.unlockedWeapons);
    unlocked.add('rpg7');
    for (const id of WEAPON_ORDER) {
      if (WEAPONS[id].unlockLevel <= merged.level) {
        unlocked.add(id);
      }
    }
    merged.unlockedWeapons = Array.from(unlocked);
    return merged;
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyMissionRewards(
  prev: PlayerProgress,
  missionId: string,
  score: number,
  accuracy: number,
  earnedCredits: number,
  earnedXp: number,
  unlockWeapon?: WeaponId
): { next: PlayerProgress; leveledUp: boolean; newlyUnlockedWeapons: WeaponId[] } {
  let xp = prev.xp + earnedXp;
  let level = prev.level;
  let leveledUp = false;

  while (xp >= xpRequiredForLevel(level)) {
    xp -= xpRequiredForLevel(level);
    level += 1;
    leveledUp = true;
  }

  const unlockedSet = new Set<WeaponId>(prev.unlockedWeapons);
  const newlyUnlockedWeapons: WeaponId[] = [];

  if (unlockWeapon && !unlockedSet.has(unlockWeapon)) {
    unlockedSet.add(unlockWeapon);
    newlyUnlockedWeapons.push(unlockWeapon);
  }

  for (const id of WEAPON_ORDER) {
    if (WEAPONS[id].unlockLevel <= level && !unlockedSet.has(id)) {
      unlockedSet.add(id);
      newlyUnlockedWeapons.push(id);
    }
  }

  const stars = accuracy >= 55 ? 3 : accuracy >= 32 ? 2 : 1;
  const prevBest = prev.completedMissions[missionId];
  const nextCompleted = {
    ...prev.completedMissions,
    [missionId]: {
      bestScore: Math.max(prevBest?.bestScore ?? 0, score),
      bestAccuracy: Math.max(prevBest?.bestAccuracy ?? 0, accuracy),
      stars: Math.max(prevBest?.stars ?? 0, stars),
    },
  };

  const next: PlayerProgress = {
    ...prev,
    level,
    xp,
    credits: prev.credits + earnedCredits,
    unlockedWeapons: Array.from(unlockedSet),
    completedMissions: nextCompleted,
  };

  saveProgress(next);
  return { next, leveledUp, newlyUnlockedWeapons };
}

export function applySurvivalRewards(
  prev: PlayerProgress,
  roundReached: number,
  earnedCredits: number,
  earnedXp: number
): { next: PlayerProgress; leveledUp: boolean } {
  let xp = prev.xp + earnedXp;
  let level = prev.level;
  let leveledUp = false;

  while (xp >= xpRequiredForLevel(level)) {
    xp -= xpRequiredForLevel(level);
    level += 1;
    leveledUp = true;
  }

  const unlockedSet = new Set<WeaponId>(prev.unlockedWeapons);
  for (const id of WEAPON_ORDER) {
    if (WEAPONS[id].unlockLevel <= level) unlockedSet.add(id);
  }

  const next: PlayerProgress = {
    ...prev,
    level,
    xp,
    credits: prev.credits + earnedCredits,
    unlockedWeapons: Array.from(unlockedSet),
    bestSurvivalRound: Math.max(prev.bestSurvivalRound, roundReached),
  };
  saveProgress(next);
  return { next, leveledUp };
}

export function upgradeRpgAttribute(
  prev: PlayerProgress,
  stat: keyof RpgUpgrades,
  cost: number,
  maxRank: number
): PlayerProgress | null {
  if (prev.credits < cost || prev.rpgUpgrades[stat] >= maxRank) return null;
  const next: PlayerProgress = {
    ...prev,
    credits: prev.credits - cost,
    rpgUpgrades: {
      ...prev.rpgUpgrades,
      [stat]: prev.rpgUpgrades[stat] + 1,
    },
  };
  saveProgress(next);
  return next;
}
