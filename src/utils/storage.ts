import { DEFAULT_WEAPON_CONFIG, WEAPON_ORDER, WEAPONS } from '../data/weapons';
import { PlayerProgress, WeaponCustomization, WeaponId } from '../types/game';

const STORAGE_KEY = 'sector_cero_progress_v1';

export function xpRequiredForLevel(level: number): number {
  return 100 + (level - 1) * 140;
}

export function createInitialProgress(): PlayerProgress {
  const configs: Record<WeaponId, WeaponCustomization> = {
    glock19: { ...DEFAULT_WEAPON_CONFIG },
    mp5a3: { ...DEFAULT_WEAPON_CONFIG },
    m4a1: { ...DEFAULT_WEAPON_CONFIG },
    benelli_m4: { ...DEFAULT_WEAPON_CONFIG },
    scar_h: { ...DEFAULT_WEAPON_CONFIG },
  };

  return {
    level: 1,
    xp: 0,
    credits: 350, // Starter credits so player can immediately try customizing starter weapons!
    unlockedWeapons: ['glock19', 'mp5a3'],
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
  };
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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
    };
    // Ensure level-unlocked weapons are always unlocked
    for (const id of WEAPON_ORDER) {
      if (WEAPONS[id].unlockLevel <= merged.level && !merged.unlockedWeapons.includes(id)) {
        merged.unlockedWeapons.push(id);
      }
    }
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
