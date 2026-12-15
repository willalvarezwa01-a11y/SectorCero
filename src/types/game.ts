export type WeaponId = 'glock19' | 'mp5a3' | 'm4a1' | 'benelli_m4' | 'scar_h';

export type OpticId = 'iron' | 'red_dot' | 'holo' | 'acog_2x';
export type MuzzleId = 'standard' | 'suppressor' | 'compensator';
export type MagId = 'standard' | 'extended';
export type CamoId = 'black' | 'desert_tan' | 'olive_drab' | 'urban_steel' | 'gold_prestige';

export interface WeaponCustomization {
  optic: OpticId;
  muzzle: MuzzleId;
  magazine: MagId;
  camo: CamoId;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  caliber: string;
  category: 'Pistola' | 'Subfusil' | 'Carabina' | 'Escopeta' | 'Rifle Táctico';
  description: string;
  unlockLevel: number; // Player level required (1 = unlocked at start)
  unlockMissionName?: string;
  fireMode: 'semi' | 'auto';
  damage: number; // Base damage per pellet/bullet
  pellets: number; // 1 for rifles, 8 for shotgun
  fireRateRpm: number; // Rounds per minute
  magSize: number;
  reloadTimeSec: number;
  recoilKick: number; // Camera kick degrees
  spreadDeg: number; // Base hipfire spread
  adsSpreadDeg: number;
  adsFov: number; // Camera FOV in ADS (default hipfire FOV = 68)
  armorPenetration: number; // Multiplier vs armored enemies (0.7 - 1.35)
}

export interface ComputedWeaponStats {
  damage: number;
  pellets: number;
  fireRateRpm: number;
  magSize: number;
  reloadTimeSec: number;
  recoilKick: number;
  spreadDeg: number;
  adsSpreadDeg: number;
  adsFov: number;
  armorPenetration: number;
  suppressed: boolean;
  fireMode: 'semi' | 'auto';
  optic: OpticId;
  muzzle: MuzzleId;
  magazine: MagId;
  camo: CamoId;
}

export interface AttachmentOption<T extends string> {
  id: T;
  name: string;
  subtitle: string;
  cost: number;
  requiredLevel: number;
}

export type EnemyRole = 'assault' | 'sniper' | 'heavy' | 'commander';

export interface EnemySpawnDef {
  id: string;
  role: EnemyRole;
  position: [number, number, number]; // World coordinates (bottom-center on ground)
  peekOffset: [number, number, number]; // Offset when peeking out of cover
  coverHeight?: number; // Visual cover prop placed in front of enemy
  spawnDelay?: number; // Delay in seconds after entering sector
}

export interface BarrelSpawnDef {
  id: string;
  position: [number, number, number];
}

export interface SectorDef {
  id: string;
  title: string;
  objectiveText: string;
  playerPos: [number, number, number]; // Standing eye-base position
  coverPos: [number, number, number]; // Physical cover barrier position in front of player
  lookAt: [number, number, number]; // Initial forward target
  yawRangeDeg: [number, number]; // Min/max yaw relative to initial lookAt
  pitchRangeDeg: [number, number]; // Min/max pitch
  transitControlPoints?: [number, number, number][]; // Intermediate spline points from previous sector
  enemies: EnemySpawnDef[];
  barrels: BarrelSpawnDef[];
}

export type EnvironmentTheme = 'dockyard' | 'refinery' | 'desert_compound' | 'citadel_rooftop';

export interface MissionDef {
  id: string;
  order: number;
  title: string;
  location: string;
  briefing: string;
  recommendedLevel: number;
  rewardCredits: number;
  rewardXp: number;
  unlocksWeapon?: WeaponId;
  theme: EnvironmentTheme;
  sectors: SectorDef[];
}

export interface PlayerProgress {
  level: number;
  xp: number;
  credits: number;
  unlockedWeapons: WeaponId[];
  ownedAttachments: Record<string, boolean>; // e.g. "optic:red_dot", "camo:desert_tan"
  weaponConfigs: Record<WeaponId, WeaponCustomization>;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  completedMissions: Record<string, { bestScore: number; bestAccuracy: number; stars: number }>;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  isCovering: boolean;
  isAds: boolean;
  isMoving: boolean;
  activeSlot: 'primary' | 'secondary';
  weaponName: string;
  optic: OpticId;
  sectorIndex: number;
  totalSectors: number;
  sectorTitle: string;
  objectiveText: string;
  enemiesRemaining: number;
  score: number;
  combo: number;
  headshots: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  alertMessage: string | null;
  damageFlash: number;
  hitMarkerType: 'none' | 'normal' | 'headshot' | 'kill';
  laserWarning: boolean;
}
