export type WeaponId =
  | 'glock19'
  | 'mp5a3'
  | 'p90'
  | 'kriss_vector'
  | 'm4a1'
  | 'ak47'
  | 'fn_fal'
  | 'benelli_m4'
  | 'spas12'
  | 'scar_h'
  | 'vss_vintorez'
  | 'm24_sws'
  | 'barrett_m82'
  | 'm249_saw'
  | 'rpg7';

export type GearTier = 0 | 1 | 2 | 3;
export type WeatherType = 'clear' | 'rain' | 'fog' | 'sandstorm';
export type VehicleKind = 'tank' | 'heli' | 'jeep';

export interface TacticalGearState {
  vestLevel: GearTier;
  helmetLevel: GearTier;
  helmetHp: number;
  maxHelmetHp: number;
  packLevel: GearTier;
}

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
  category:
    | 'Pistola'
    | 'Subfusil'
    | 'Carabina'
    | 'Escopeta'
    | 'Rifle Táctico'
    | 'Francotirador'
    | 'Ametralladora'
    | 'Lanzacohetes';
  description: string;
  unlockLevel: number;
  unlockMissionName?: string;
  fireMode: 'semi' | 'auto';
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
  isExplosive?: boolean;
  blastRadius?: number;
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
  isExplosive?: boolean;
  blastRadius?: number;
}

export interface AttachmentOption<T extends string> {
  id: T;
  name: string;
  subtitle: string;
  cost: number;
  requiredLevel: number;
}

export type EnemyRole =
  | 'assault'
  | 'sniper'
  | 'heavy'
  | 'commander'
  | 'boss_juggernaut'
  | 'boss_titan';

export interface EnemySpawnDef {
  id: string;
  role: EnemyRole;
  bossName?: string;
  bossTitle?: string;
  position: [number, number, number];
  peekOffset: [number, number, number];
  coverHeight?: number;
  spawnDelay?: number;
}

export interface BarrelSpawnDef {
  id: string;
  position: [number, number, number];
}

export interface SectorDef {
  id: string;
  title: string;
  objectiveText: string;
  playerPos: [number, number, number];
  coverPos: [number, number, number];
  lookAt: [number, number, number];
  yawRangeDeg: [number, number];
  pitchRangeDeg: [number, number];
  transitControlPoints?: [number, number, number][];
  enemies: EnemySpawnDef[];
  barrels: BarrelSpawnDef[];
}

export type EnvironmentTheme =
  | 'dockyard'
  | 'refinery'
  | 'desert_compound'
  | 'citadel_rooftop'
  | 'night_suburb'
  | 'alpine_bunker';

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
  hasBoss?: boolean;
  theme: EnvironmentTheme;
  sectors: SectorDef[];
}

export type RpgClassId = 'vanguardia' | 'titan' | 'medico' | 'demolicion';

export interface RpgUpgrades {
  vitality: number; // +15 maxHP per rank
  armor: number; // +15 maxArmor per rank
  firepower: number; // +8% weapon damage per rank
  agility: number; // +6% move/reload speed per rank
}

export type ArenaMode = 'survival' | 'pvp' | 'battle_royale';

export type HudControlId =
  | 'joystick'
  | 'fire'
  | 'fireLeft'
  | 'ads'
  | 'reload'
  | 'jump'
  | 'crouch'
  | 'cover'
  | 'sprint'
  | 'skill'
  | 'grenade'
  | 'streak'
  | 'weapons';

export interface HudControlPlacement {
  xPct: number; // 0..100 viewport width %
  yPct: number; // 0..100 viewport height %
  scale: number; // 0.7..1.5
}

export type CustomHudLayout = Record<HudControlId, HudControlPlacement>;

export interface PlayerProgress {
  playerName: string;
  serverUrl: string;
  level: number;
  xp: number;
  credits: number;
  unlockedWeapons: WeaponId[];
  ownedAttachments: Record<string, boolean>;
  weaponConfigs: Record<WeaponId, WeaponCustomization>;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  completedMissions: Record<string, { bestScore: number; bestAccuracy: number; stars: number }>;
  rpgClass: RpgClassId;
  rpgUpgrades: RpgUpgrades;
  bestSurvivalRound: number;
  autoFire: boolean;
  hudLayout: CustomHudLayout;
}

export interface ActiveBossHud {
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  enraged: boolean;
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
  activeBoss: ActiveBossHud | null;
}
