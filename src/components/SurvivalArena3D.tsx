import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { computeEffectiveRpgTotals, RPG_CLASSES } from '../data/rpg';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import { audioSynth } from '../engine/audioSynth';
import {
  animateEnemyDeath,
  applyWeaponViewmodelMotion,
  DeathStyle,
  DebrisSystem,
  resetEnemyRigPose,
} from '../engine/combatFx';
import { buildEnemy3D, BuiltEnemy } from '../engine/enemyBuilder';
import { ArenaCollider, buildSurvivalArenaScene } from '../engine/levelBuilder';
import { createProceduralTextures } from '../engine/proceduralTextures';
import { applyStudioEnvironment, createStudioRenderer, detectSoftwareWebGL } from '../engine/webglSetup';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { ArenaMode, EnemyRole, PlayerProgress, WeaponId } from '../types/game';
import { MultiplayerClient, NetEnemy, NetPlayer, ServerEvent } from '../utils/multiplayerClient';
import { getShortWeaponName } from './MissionHUD';
import {
  RadarBlip,
  SurvivalControlsHandle,
  SurvivalHUD,
  SurvivalHudState,
} from './SurvivalHUD';

const _vTmp1 = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _vTmp3 = new THREE.Vector3();

interface SurvivalArena3DProps {
  progress: PlayerProgress;
  arenaMode: ArenaMode;
  isOnline: boolean;
  roomCode?: string;
  createNewRoom?: boolean;
  quickMatch?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onUpdateProgress: (next: PlayerProgress) => void;
  onSaveRewards: (roundReached: number, creditsEarned: number, xpEarned: number) => void;
  onExit: () => void;
}

interface ArenaBotEntity {
  id: string;
  name: string;
  role: EnemyRole;
  bossName?: string;
  built: BuiltEnemy;
  hp: number;
  maxHp: number;
  alive: boolean;
  x: number;
  z: number;
  waypointX: number;
  waypointZ: number;
  walkPhase: number;
  crouching: boolean;
  attackCooldown: number;
  hitFlash: number;
  muzzleFlashTimer: number;
  respawnTimer: number;
  isPvpBot: boolean;
  aiState: 'advance' | 'flank' | 'strafe' | 'cover' | 'reloading';
  flankSign: 1 | -1;
  strafeDir: 1 | -1;
  strafeTimer: number;
  ammoInMag: number;
  reloadTimer: number;
  grenadeCooldown: number;
  coverX: number | null;
  coverZ: number | null;
  deathTimer: number;
  deathMaxTime: number;
  deathStyle: DeathStyle;
  deathDirX: number;
  deathDirZ: number;
}

interface RemotePlayerEntity {
  id: string;
  data: NetPlayer;
  built: BuiltEnemy;
  targetPos: THREE.Vector3;
  targetYaw: number;
  walkPhase: number;
  hitFlash: number;
  deathTimer: number;
  deathStyle: DeathStyle;
}

interface SupplyPickup {
  id: string;
  kind: 'medkit' | 'armor' | 'ammo';
  x: number;
  z: number;
  active: boolean;
  respawnTimer: number;
  mesh: THREE.Mesh;
}

interface TracerBeam {
  mesh: THREE.Mesh;
  life: number;
}

interface RocketProjectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  damage: number;
  blastRadius: number;
  life: number;
}

interface FragProjectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  fuse: number;
  damage: number;
  blastRadius: number;
  fromEnemy: boolean;
}

interface AirstrikeShell {
  x: number;
  z: number;
  delay: number;
  y: number;
  mesh: THREE.Mesh;
  fromLocal: boolean;
}

interface ExplosionVfx {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
}

const ARENA_SPAWN_RING: [number, number][] = [
  [-42, -88],
  [64, -84],
  [-88, -10],
  [88, 10],
  [-62, 74],
  [66, 76],
  [0, -90],
  [0, 88],
];

const PVP_BOT_NAMES = [
  'GHOST-01',
  'VIPER-02',
  'KESTREL-03',
  'SHADOW-04',
  'REAPER-05',
  'TITAN-06',
  'FALCON-07',
  'SPECTRE-08',
];

const SUPPLY_SPOTS: { kind: SupplyPickup['kind']; x: number; z: number }[] = [
  { kind: 'medkit', x: -16, z: -10 },
  { kind: 'armor', x: 16, z: -10 },
  { kind: 'ammo', x: 0, z: 0 },
  { kind: 'medkit', x: 26, z: 24 },
  { kind: 'armor', x: -26, z: 24 },
  { kind: 'ammo', x: 0, z: -42 },
  { kind: 'medkit', x: 54, z: -10 },
  { kind: 'armor', x: -54, z: 0 },
  { kind: 'ammo', x: 46, z: -56 },
  { kind: 'medkit', x: -52, z: -56 },
  { kind: 'armor', x: 46, z: 54 },
  { kind: 'ammo', x: -16, z: 58 },
  { kind: 'medkit', x: 76, z: 18 },
  { kind: 'armor', x: -78, z: -18 },
  { kind: 'ammo', x: -22, z: 0 },
  { kind: 'medkit', x: 0, z: -68 },
];

function resolveCylinderColliders(
  nx: number,
  nz: number,
  radius: number,
  colliders: ArenaCollider[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  baseY = 0
): { x: number; z: number } {
  let x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, nx));
  let z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, nz));

  for (const c of colliders) {
    if (c.active === false) continue;
    if (c.height <= baseY + 0.35) continue;
    const closestX = Math.max(c.minX, Math.min(c.maxX, x));
    const closestZ = Math.max(c.minZ, Math.min(c.maxZ, z));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        x += radius;
      }
    }
  }
  return { x, z };
}

export function SurvivalArena3D({
  progress,
  arenaMode,
  isOnline,
  roomCode,
  createNewRoom,
  quickMatch,
  muted,
  onToggleMute,
  onUpdateProgress,
  onSaveRewards,
  onExit,
}: SurvivalArena3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<SurvivalControlsHandle | null>(null);
  const onSaveRewardsRef = useRef(onSaveRewards);
  onSaveRewardsRef.current = onSaveRewards;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const autoFireRef = useRef(progress.autoFire);
  autoFireRef.current = progress.autoFire;

  const rpgTotals = computeEffectiveRpgTotals(progress.rpgClass, progress.rpgUpgrades);
  const rpgClassSpec = RPG_CLASSES[progress.rpgClass];

  const initialBanner = isOnline
    ? 'CONECTANDO A SALA ONLINE...'
    : arenaMode === 'battle_royale'
    ? 'BATTLE ROYALE — SOBREVIVE A LA ZONA'
    : arenaMode === 'pvp'
    ? 'DUELO PvP — ELIMINA A TUS RIVALES'
    : 'RONDA 1 — ¡SOBREVIVE!';

  const [hud, setHud] = useState<SurvivalHudState>({
    arenaMode,
    round: 1,
    waveStatus: 'combat',
    enemiesRemaining: 0,
    hp: rpgTotals.maxHp,
    maxHp: rpgTotals.maxHp,
    armor: rpgTotals.maxArmor,
    maxArmor: rpgTotals.maxArmor,
    ammo: 30,
    maxAmmo: 30,
    isReloading: false,
    reloadProgress: 0,
    isAds: false,
    isSprinting: false,
    isCrouching: false,
    activeSlot: 'primary',
    weaponName: getShortWeaponName(progress.primaryWeapon),
    optic: progress.weaponConfigs[progress.primaryWeapon].optic,
    kills: 0,
    score: 0,
    matchCredits: 180,
    skillCooldownLeft: 0,
    skillActiveLeft: 0,
    damageFlash: 0,
    hitMarkerType: 'none',
    targetLocked: false,
    alertMessage: initialBanner,
    activeBoss: null,
    roomCode: roomCode || null,
    connected: false,
    connectedPlayers: [],
    projectedEntities: [],
    zoneRadius: 102,
    zonePhase: 1,
    outsideZone: false,
    winnerName: null,
    killFeed: [],
    playerX: 0,
    playerZ: 16,
    playerYaw: 0,
    radarBlips: [],
    grenadeCount: 2,
    streakKills: 0,
    uavActiveLeft: 0,
    airstrikeReady: false,
    crosshairSpread: 9,
    damageAngleDeg: null,
    medalBanner: null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    const renderer = createStudioRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl && !isCoarse;
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = applyStudioEnvironment(renderer, scene);
    const camera = new THREE.PerspectiveCamera(
      72,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      680
    );
    scene.add(camera);

    const textures = createProceduralTextures();
    const arena = buildSurvivalArenaScene(scene, textures, !isSoftwareGl && !isCoarse);
    const debrisSystem = new DebrisSystem();

    // Battle Royale Shrinking Storm Barrier Visual
    const zoneWallGeo = new THREE.CylinderGeometry(1, 1, 22, 48, 1, true);
    const zoneWallMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const zoneWallMesh = new THREE.Mesh(zoneWallGeo, zoneWallMat);
    zoneWallMesh.position.y = 11;
    zoneWallMesh.visible = arenaMode === 'battle_royale';
    scene.add(zoneWallMesh);

    const zoneRingGeo = new THREE.RingGeometry(0.985, 1.0, 64);
    zoneRingGeo.rotateX(-Math.PI / 2);
    const zoneRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const zoneRingMesh = new THREE.Mesh(zoneRingGeo, zoneRingMat);
    zoneRingMesh.position.y = 0.05;
    zoneRingMesh.visible = arenaMode === 'battle_royale';
    scene.add(zoneRingMesh);

    // Weapon slots state
    const weaponSlots: Record<'primary' | 'secondary' | 'rpg', WeaponId> = {
      primary: progress.primaryWeapon,
      secondary: progress.secondaryWeapon,
      rpg: 'rpg7',
    };
    const slotStats = {
      primary: computeWeaponStats(weaponSlots.primary, progress.weaponConfigs[weaponSlots.primary]),
      secondary: computeWeaponStats(
        weaponSlots.secondary,
        progress.weaponConfigs[weaponSlots.secondary]
      ),
      rpg: computeWeaponStats('rpg7', progress.weaponConfigs.rpg7),
    };
    const slotAmmo: Record<'primary' | 'secondary' | 'rpg', number> = {
      primary: slotStats.primary.magSize,
      secondary: slotStats.secondary.magSize,
      rpg: slotStats.rpg.magSize,
    };

    let activeSlot: 'primary' | 'secondary' | 'rpg' = 'primary';
    let builtWeapon: BuiltWeapon | null = null;
    let muzzleFlashLight: THREE.PointLight | null = null;
    let muzzleFlashMesh: THREE.Mesh | null = null;

    const attachWeaponModel = (slot: 'primary' | 'secondary' | 'rpg') => {
      if (builtWeapon) {
        camera.remove(builtWeapon.root);
        builtWeapon.dispose();
      }
      const wId = weaponSlots[slot];
      builtWeapon = buildWeapon3D(wId, progress.weaponConfigs[wId], textures, true);
      builtWeapon.root.position.set(0.22, -0.22, -0.42);
      camera.add(builtWeapon.root);

      const flashGeo = new THREE.SphereGeometry(wId === 'rpg7' ? 0.08 : 0.055, 8, 8);
      const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 });
      muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlashMesh.visible = false;
      builtWeapon.muzzlePoint.add(muzzleFlashMesh);

      muzzleFlashLight = new THREE.PointLight(0xffaa44, 0, 7);
      builtWeapon.muzzlePoint.add(muzzleFlashLight);
    };
    attachWeaponModel('primary');

    // Supply Pickups for PvP & Battle Royale
    const supplyPickups: SupplyPickup[] = [];
    const pickupGeo = new THREE.BoxGeometry(0.55, 0.45, 0.55);
    const pickupMats: Record<SupplyPickup['kind'], THREE.MeshStandardMaterial> = {
      medkit: new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 0.55,
      }),
      armor: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.55,
      }),
      ammo: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.55,
      }),
    };

    if (arenaMode === 'pvp' || arenaMode === 'battle_royale') {
      SUPPLY_SPOTS.forEach((spot, i) => {
        const mesh = new THREE.Mesh(pickupGeo, pickupMats[spot.kind]);
        mesh.position.set(spot.x, 0.45, spot.z);
        scene.add(mesh);
        supplyPickups.push({
          id: `sup_${i}`,
          kind: spot.kind,
          x: spot.x,
          z: spot.z,
          active: true,
          respawnTimer: 0,
          mesh,
        });
      });
    }

    // Player movement & combat state
    const initialSpawn =
      arenaMode === 'survival'
        ? ([0, 16] as [number, number])
        : ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
    const playerPos = new THREE.Vector3(initialSpawn[0], 1.68, initialSpawn[1]);
    let floorY = arena.getFloorHeightAt(playerPos.x, playerPos.z);
    let eyeHeightCurrent = 1.68;
    let jumpHeightOffset = 0;
    let velocityY = 0;
    let yaw = arenaMode === 'survival' ? 0 : Math.atan2(initialSpawn[0], initialSpawn[1]);
    let pitch = 0;
    let recoilPitch = 0;
    let recoilYaw = 0;
    let weaponKickZ = 0;
    let boltKick = 0;
    let inspectTimer = 0;
    let walkPhase = 0;
    let slideTimer = 0;
    let slideDirX = 0;
    let slideDirZ = 0;
    let movingNow = false;

    let hp = rpgTotals.maxHp;
    let armor = rpgTotals.maxArmor;
    let isAds = false;
    let isSprinting = false;
    let isCrouching = false;
    let isFiring = false;
    let isReloading = false;
    let reloadElapsed = 0;
    let fireCooldown = 0;
    let kills = 0;
    let score = 0;
    let matchCredits = 180;
    let skillCooldownLeft = 0;
    let skillActiveLeft = 0;
    let damageFlash = 0;
    let damageAngleDeg: number | null = null;
    let hitMarkerType: 'none' | 'normal' | 'headshot' | 'kill' = 'none';
    let hitMarkerTimer = 0;
    let targetLocked = false;
    let muzzleFlashTimer = 0;
    let alertMessage: string | null = initialBanner;
    let alertTimer = 3.0;
    let medalBanner: string | null = null;
    let medalTimer = 0;
    let grenadeCount = 2;
    let streakKills = 0;
    let comboKills = 0;
    let comboTimer = 0;
    let uavActiveLeft = 0;
    let airstrikeReady = false;
    let crosshairSpread = 9;
    let rewardsBankedCredits = 0;
    let rewardsBankedXp = 0;
    let offlineRespawnTimer = 0;
    let jumpPadCooldown = 0;

    let round = 1;
    let waveStatus: 'combat' | 'intermission' | 'gameover' = 'combat';
    let offlineIntermissionTimer = 0;
    let zoneRadius = 102;
    let zonePhase = 1;
    let offlineZoneShrinkTimer = 20;
    let offlineStormTick = 0;
    let winnerName: string | null = null;
    const killFeed: string[] = [];

    const pushKillFeed = (line: string) => {
      killFeed.unshift(line);
      if (killFeed.length > 4) killFeed.length = 4;
    };

    const showMedal = (title: string) => {
      medalBanner = title;
      medalTimer = 2.4;
    };

    const bots = new Map<string, ArenaBotEntity>();
    const remotePlayers = new Map<string, RemotePlayerEntity>();
    const playersRosterMap = new Map<string, NetPlayer>();
    const shootableTargetMeshes: THREE.Object3D[] = [];
    const tracers: TracerBeam[] = [];
    const rockets: RocketProjectile[] = [];
    const frags: FragProjectile[] = [];
    const airstrikes: AirstrikeShell[] = [];
    const explosions: ExplosionVfx[] = [];

    const tracerGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const rocketGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.42, 8);
    rocketGeo.rotateX(Math.PI / 2);
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0x3f4d36,
      emissive: 0xd97706,
      emissiveIntensity: 0.7,
    });
    const fragGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const fragFriendlyMat = new THREE.MeshStandardMaterial({
      color: 0x365314,
      emissive: 0xf97316,
      emissiveIntensity: 0.7,
    });
    const fragEnemyMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 1.0,
    });
    const blastGeo = new THREE.SphereGeometry(1, 16, 12);

    const isPvpLike = arenaMode === 'pvp' || arenaMode === 'battle_royale';

    const rebuildShootableTargets = () => {
      shootableTargetMeshes.length = 0;
      for (const bot of bots.values()) {
        if (!bot.alive) continue;
        bot.built.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.enemyId) {
            shootableTargetMeshes.push(obj);
          }
        });
      }
      if (isPvpLike) {
        for (const rp of remotePlayers.values()) {
          if (!rp.data.alive) continue;
          rp.built.root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh && obj.userData?.enemyId) {
              obj.userData.remotePlayerId = rp.id;
              shootableTargetMeshes.push(obj);
            }
          });
        }
      }
    };

    const spawnBot = (
      id: string,
      name: string,
      role: EnemyRole,
      x: number,
      z: number,
      hpVal: number,
      maxHpVal: number,
      isPvpBot: boolean,
      bossName?: string
    ) => {
      const built = buildEnemy3D(
        id,
        role,
        textures,
        isPvpBot ? 'desert_compound' : 'dockyard'
      );
      if (isPvpBot) {
        built.hitMaterials.forEach((m) => {
          m.color.setHex(0xdc2626);
        });
      }
      built.root.position.set(x, 0, z);
      scene.add(built.root);
      const wp = ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
      bots.set(id, {
        id,
        name,
        role,
        bossName,
        built,
        hp: hpVal,
        maxHp: maxHpVal,
        alive: true,
        x,
        z,
        waypointX: wp[0] + (Math.random() - 0.5) * 6,
        waypointZ: wp[1] + (Math.random() - 0.5) * 6,
        walkPhase: Math.random() * Math.PI * 2,
        crouching: false,
        attackCooldown: 1.0 + Math.random() * 1.4,
        hitFlash: 0,
        muzzleFlashTimer: 0,
        respawnTimer: 0,
        isPvpBot,
        aiState: 'advance',
        flankSign: Math.random() < 0.5 ? 1 : -1,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        strafeTimer: 1.4 + Math.random() * 1.4,
        ammoInMag: role === 'heavy' || role.startsWith('boss_') ? 40 : 18,
        reloadTimer: 0,
        grenadeCooldown: 6 + Math.random() * 6,
        coverX: null,
        coverZ: null,
        deathTimer: 0,
        deathMaxTime: 2.2,
        deathStyle: 'backward',
        deathDirX: 0,
        deathDirZ: 1,
      });
    };

    const clearAllBots = () => {
      for (const bot of bots.values()) {
        scene.remove(bot.built.root);
        bot.built.dispose();
      }
      bots.clear();
      rebuildShootableTargets();
    };

    const spawnOfflineSurvivalWave = (waveRound: number) => {
      clearAllBots();
      const count = Math.min(18, 4 + waveRound * 2);
      const hpScale = 1 + (waveRound - 1) * 0.16;

      for (let i = 0; i < count; i++) {
        const pt = ARENA_SPAWN_RING[i % ARENA_SPAWN_RING.length];
        const ex = pt[0] + (Math.random() - 0.5) * 4.5;
        const ez = pt[1] + (Math.random() - 0.5) * 4.5;
        let role: EnemyRole = 'assault';
        if (waveRound >= 2 && i % 4 === 1) role = 'heavy';
        if (waveRound >= 3 && i % 5 === 2) role = 'sniper';
        if (waveRound >= 4 && i === 0) role = 'commander';
        const baseHp =
          role === 'commander' ? 280 : role === 'heavy' ? 175 : role === 'sniper' ? 105 : 115;
        const maxHpVal = Math.round(baseHp * hpScale);
        spawnBot(`off_${waveRound}_${i}`, `Hostil ${i + 1}`, role, ex, ez, maxHpVal, maxHpVal, false);
      }

      if (waveRound % 3 === 0) {
        const isTitan = waveRound >= 6;
        const bossHp = Math.round((isTitan ? 1250 : 800) * (1 + (waveRound - 3) * 0.18));
        spawnBot(
          `off_${waveRound}_boss`,
          isTitan ? `TITÁN RONDA ${waveRound}` : `JUGGERNAUT RONDA ${waveRound}`,
          isTitan ? 'boss_titan' : 'boss_juggernaut',
          0,
          -56,
          bossHp,
          bossHp,
          false,
          isTitan ? `TITÁN RONDA ${waveRound}` : `JUGGERNAUT RONDA ${waveRound}`
        );
        audioSynth.playBossAlert();
        alertMessage = `¡JEFE EN CAMPO! RONDA ${waveRound}`;
        alertTimer = 3.2;
      } else {
        alertMessage = `RONDA ${waveRound} — ¡ELIMINA LA OLEADA!`;
        alertTimer = 2.6;
      }

      waveStatus = 'combat';
      rebuildShootableTargets();
    };

    const spawnPvpBots = (count: number) => {
      clearAllBots();
      for (let i = 0; i < count; i++) {
        const pt = ARENA_SPAWN_RING[i % ARENA_SPAWN_RING.length];
        const rx = pt[0] + (Math.random() - 0.5) * 4;
        const rz = pt[1] + (Math.random() - 0.5) * 4;
        const botHp = arenaMode === 'battle_royale' ? 135 : 120;
        spawnBot(
          `pvpbot_${i}`,
          PVP_BOT_NAMES[i % PVP_BOT_NAMES.length],
          i % 3 === 0 ? 'heavy' : 'assault',
          rx,
          rz,
          botHp,
          botHp,
          true
        );
      }
      rebuildShootableTargets();
    };

    // Online multiplayer state
    let myPlayerId = 'local_self';
    let activeRoomCode: string | null = roomCode || null;
    let isConnected = false;
    const mpClient = isOnline ? new MultiplayerClient() : null;

    if (isOnline) {
      playersRosterMap.set(myPlayerId, {
        id: myPlayerId,
        name: progress.playerName,
        rpgClass: progress.rpgClass,
        weaponId: progress.primaryWeapon,
        x: playerPos.x,
        y: playerPos.y,
        z: playerPos.z,
        yaw,
        crouching: false,
        hp,
        maxHp: rpgTotals.maxHp,
        armor,
        maxArmor: rpgTotals.maxArmor,
        kills: 0,
        deaths: 0,
        score: 0,
        alive: true,
        respawnAt: 0,
      });
    }

    const createRemoteEntity = (p: NetPlayer): RemotePlayerEntity => {
      const built = buildEnemy3D(p.id, 'assault', textures, 'citadel_rooftop');
      const tint = isPvpLike ? 0xef4444 : 0x38bdf8;
      built.hitMaterials.forEach((m) => {
        m.color.setHex(tint);
      });
      built.root.position.set(p.x, 0, p.z);
      built.root.visible = p.alive;
      scene.add(built.root);
      return {
        id: p.id,
        data: p,
        built,
        targetPos: new THREE.Vector3(p.x, 0, p.z),
        targetYaw: p.yaw,
        walkPhase: 0,
        hitFlash: 0,
        deathTimer: 0,
        deathStyle: 'backward',
      };
    };

    const syncRemotePlayers = (list: NetPlayer[]) => {
      playersRosterMap.clear();
      const seen = new Set<string>();
      for (const p of list) {
        playersRosterMap.set(p.id, p);
        if (p.id === myPlayerId) {
          if (isPvpLike) {
            const wasDead = hp <= 0;
            hp = p.hp;
            armor = p.armor;
            kills = p.kills;
            score = p.score;
            if (wasDead && p.alive) {
              playerPos.set(p.x, 1.68, p.z);
              yaw = p.yaw;
              streakKills = 0;
              alertMessage = '¡REAPARICIÓN EN COMBATE!';
              alertTimer = 2.0;
            }
          } else {
            if (p.alive && hp <= 0) {
              hp = p.hp;
            } else if (p.hp > hp) {
              hp = p.hp;
            }
            if (p.armor > armor) {
              armor = p.armor;
            }
          }
          continue;
        }
        seen.add(p.id);
        const existing = remotePlayers.get(p.id);
        if (existing) {
          const wasAlive = existing.data.alive;
          existing.data = p;
          existing.targetPos.set(p.x, 0, p.z);
          existing.targetYaw = p.yaw;
          if (wasAlive && !p.alive) {
            existing.deathTimer = 2.2;
            existing.deathStyle = 'backward';
            existing.built.root.visible = true;
          } else if (!wasAlive && p.alive) {
            existing.deathTimer = 0;
            resetEnemyRigPose(existing.built);
            existing.built.root.visible = true;
          }
        } else {
          remotePlayers.set(p.id, createRemoteEntity(p));
        }
      }
      for (const [id, rp] of remotePlayers.entries()) {
        if (!seen.has(id)) {
          scene.remove(rp.built.root);
          rp.built.dispose();
          remotePlayers.delete(id);
        }
      }

      // In online PvP, keep 3 warmup bots only when waiting solo; remove them when human rivals join
      if (isOnline && arenaMode === 'pvp') {
        if (remotePlayers.size > 0 && bots.size > 0) {
          clearAllBots();
          alertMessage = '¡RIVAL HUMANO CONECTADO — PvP REAL!';
          alertTimer = 2.8;
        } else if (remotePlayers.size === 0 && bots.size === 0) {
          spawnPvpBots(3);
        }
      }
      rebuildShootableTargets();
    };

    const syncServerEnemies = (list: NetEnemy[]) => {
      if (arenaMode !== 'survival') return;
      const incomingIds = new Set(list.map((e) => e.id));
      for (const [id, ent] of bots.entries()) {
        if (!incomingIds.has(id)) {
          scene.remove(ent.built.root);
          ent.built.dispose();
          bots.delete(id);
        }
      }
      for (const se of list) {
        const existing = bots.get(se.id);
        if (existing) {
          existing.hp = se.hp;
          existing.alive = se.alive;
          existing.built.root.visible = se.alive;
        } else if (se.alive) {
          spawnBot(se.id, se.bossName || 'Hostil', se.role, se.x, se.z, se.hp, se.maxHp, false, se.bossName);
        }
      }
      rebuildShootableTargets();
    };

    const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3) => {
      const dist = Math.max(0.2, from.distanceTo(to));
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.scale.set(1, 1, dist);
      mesh.lookAt(to);
      scene.add(mesh);
      tracers.push({ mesh, life: 0.075 });
    };

    if (mpClient) {
      mpClient.onStatus((conn) => {
        isConnected = conn;
      });
      mpClient.onEvent((evt: ServerEvent) => {
        if (evt.type === 'joined') {
          myPlayerId = evt.playerId;
          activeRoomCode = evt.room.code;
          round = evt.room.round;
          waveStatus = evt.room.waveStatus;
          if (typeof evt.room.zoneRadius === 'number') zoneRadius = evt.room.zoneRadius;
          if (typeof evt.room.zonePhase === 'number') zonePhase = evt.room.zonePhase;
          if (evt.room.winnerName !== undefined) winnerName = evt.room.winnerName;
          const me = evt.room.players.find((p) => p.id === myPlayerId);
          if (me && isPvpLike) {
            playerPos.set(me.x, 1.68, me.z);
            yaw = me.yaw;
          }
          syncRemotePlayers(evt.room.players);
          syncServerEnemies(evt.room.enemies);
          alertMessage =
            arenaMode === 'battle_royale'
              ? `SALA BR ${evt.room.code} CONECTADA (${evt.room.players.length} EN SALA)`
              : arenaMode === 'pvp'
              ? `SALA PvP ${evt.room.code} CONECTADA (${evt.room.players.length} EN SALA)`
              : `SALA ${evt.room.code} CONECTADA · RONDA ${round}`;
          alertTimer = 3.0;
        } else if (evt.type === 'room_sync') {
          const prevRound = round;
          const prevZonePhase = zonePhase;
          round = evt.room.round;
          waveStatus = evt.room.waveStatus;
          if (typeof evt.room.zoneRadius === 'number') zoneRadius = evt.room.zoneRadius;
          if (typeof evt.room.zonePhase === 'number') zonePhase = evt.room.zonePhase;
          if (evt.room.winnerName !== undefined) winnerName = evt.room.winnerName;

          const meBefore = playersRosterMap.get(myPlayerId);
          syncRemotePlayers(evt.room.players);
          syncServerEnemies(evt.room.enemies);

          if (arenaMode === 'battle_royale' && zonePhase > prevZonePhase) {
            alertMessage = `¡LA ZONA SEGURA SE CIERRA! FASE ${zonePhase}`;
            alertTimer = 2.6;
          }
          if (meBefore && hp < meBefore.hp) {
            damageFlash = 0.65;
          }
          if (arenaMode === 'survival' && round > prevRound) {
            onSaveRewardsRef.current(round, 90, 75);
            matchCredits += 90;
            alertMessage =
              round % 3 === 0 ? `¡RONDA ${round} — JEFE ACTIVO!` : `¡RONDA ${round} INICIADA!`;
            alertTimer = 3.0;
            if (round % 3 === 0) audioSynth.playBossAlert();
          } else if (arenaMode === 'survival' && waveStatus === 'intermission') {
            alertMessage = '¡RONDA DESPEJADA! REABASTECIENDO...';
            alertTimer = 2.5;
          }
        } else if (evt.type === 'player_moved') {
          const existingRoster = playersRosterMap.get(evt.playerId);
          if (existingRoster) {
            existingRoster.x = evt.x;
            existingRoster.y = evt.y;
            existingRoster.z = evt.z;
            existingRoster.yaw = evt.yaw;
            existingRoster.crouching = evt.crouching;
            existingRoster.hp = evt.hp;
            existingRoster.armor = evt.armor;
            existingRoster.alive = evt.alive;
            existingRoster.weaponId = evt.weaponId;
          }
            const rp = remotePlayers.get(evt.playerId);
          if (rp) {
            const wasAlive = rp.data.alive;
            rp.targetPos.set(evt.x, 0, evt.z);
            rp.targetYaw = evt.yaw;
            rp.data.crouching = evt.crouching;
            rp.data.hp = evt.hp;
            rp.data.armor = evt.armor;
            rp.data.alive = evt.alive;
            if (wasAlive && !evt.alive) {
              rp.deathTimer = 2.2;
              rp.deathStyle = 'backward';
            } else if (!wasAlive && evt.alive) {
              rp.deathTimer = 0;
              resetEnemyRigPose(rp.built);
              rp.built.root.visible = true;
            }
          }
        } else if (evt.type === 'ar_damage_event') {
          syncRemotePlayers(evt.players);
          if (evt.winnerName !== undefined) winnerName = evt.winnerName;
          if (evt.waveStatus) waveStatus = evt.waveStatus;

          if (evt.targetId === myPlayerId) {
            damageFlash = 0.92;
            audioSynth.playPlayerHit();
            const att = playersRosterMap.get(evt.attackerId);
            if (att) {
              const angToAtt = Math.atan2(att.x - playerPos.x, att.z - playerPos.z);
              damageAngleDeg = THREE.MathUtils.radToDeg(yaw - angToAtt + Math.PI);
            }
            if (evt.eliminated) {
              streakKills = 0;
              pushKillFeed(`${evt.attackerName} → Tú`);
              alertMessage =
                arenaMode === 'battle_royale'
                  ? `¡ELIMINADO POR ${evt.attackerName}!`
                  : `¡ABATIDO POR ${evt.attackerName}! REAPARECIENDO...`;
              alertTimer = 3.2;
              if (arenaMode === 'battle_royale') {
                waveStatus = 'gameover';
              }
            }
          } else if (evt.eliminated) {
            pushKillFeed(`${evt.attackerName} → ${evt.targetName}`);
            if (evt.attackerId === myPlayerId) {
              matchCredits += 90;
              rewardsBankedCredits += 35;
              rewardsBankedXp += 45;
              onSaveRewardsRef.current(round, 35, 45);
              hitMarkerType = 'kill';
              hitMarkerTimer = 0.2;
              streakKills += 1;
              if (streakKills >= 5) airstrikeReady = true;
              audioSynth.playHitConfirm(true, true);
              showMedal(evt.isHeadshot ? 'TIRO A LA CABEZA' : `BAJA: ${evt.targetName}`);
              alertMessage = `¡BAJA CONFIRMADA: ${evt.targetName}!`;
              alertTimer = 2.0;
            }
          }
        } else if (evt.type === 'enemy_damaged') {
          const ent = bots.get(evt.enemyId);
          if (ent) {
            ent.hp = evt.hp;
            ent.hitFlash = 0.14;
            if (!evt.alive && ent.alive) {
              ent.alive = false;
              ent.deathTimer = 2.1;
              ent.deathMaxTime = 2.1;
              ent.deathStyle = 'backward';
              rebuildShootableTargets();
            }
          }
        } else if (evt.type === 'prop_damaged') {
          damageDestructible(evt.propId, evt.damage, undefined, false, evt.destroyed);
        } else if (evt.type === 'frag_throw' && evt.origin && evt.vel) {
          spawnFrag(new THREE.Vector3(...evt.origin), new THREE.Vector3(...evt.vel), false);
        } else if (evt.type === 'airstrike_call') {
          spawnAirstrikeBarrage(evt.targetX, evt.targetZ, evt.playerId === myPlayerId);
          alertMessage = `¡${evt.playerName} SOLICITÓ ATAQUE AÉREO!`;
          alertTimer = 2.5;
        } else if (evt.type === 'remote_shot' && evt.origin && evt.target) {
          const o = new THREE.Vector3(...evt.origin);
          const t = new THREE.Vector3(...evt.target);
          spawnTracer(o, t);
        } else if (evt.type === 'skill_triggered') {
          syncRemotePlayers(evt.players);
          audioSynth.playSkillSound();
          alertMessage = `${evt.playerName} activó ${evt.skill === 'heal' ? 'Pulso Médico' : 'Escudo'}`;
          alertTimer = 2.2;
        } else if (evt.type === 'error') {
          alertMessage = evt.message;
          alertTimer = 4.0;
        }
      });

      mpClient.connect(progress.serverUrl, {
        mode: arenaMode,
        roomCode,
        createNew: createNewRoom,
        quickMatch,
        playerName: progress.playerName,
        rpgClass: progress.rpgClass,
        weaponId: progress.primaryWeapon,
        maxHp: rpgTotals.maxHp,
        maxArmor: rpgTotals.maxArmor,
      });
    } else {
      if (arenaMode === 'survival') {
        spawnOfflineSurvivalWave(1);
      } else if (arenaMode === 'pvp') {
        spawnPvpBots(5);
      } else {
        spawnPvpBots(8);
      }
    }

    const damageDestructible = (
      propId: string,
      dmg: number,
      hitPoint?: THREE.Vector3,
      syncOnline = true,
      forceDestroy = false
    ) => {
      const prop = arena.destructibles.get(propId);
      if (!prop || prop.destroyed) return;
      prop.hp = forceDestroy ? 0 : Math.max(0, prop.hp - dmg);
      if (hitPoint) {
        debrisSystem.spawn(scene, hitPoint, prop.kind, 4);
      }
      const ratio = Math.max(0.28, prop.hp / Math.max(1, prop.maxHp));
      prop.materials.forEach((m, idx) => {
        m.color.setHex(prop.baseColors[idx]).multiplyScalar(0.35 + ratio * 0.65);
      });
      if (prop.hp <= 0) {
        prop.destroyed = true;
        prop.mesh.visible = false;
        if (prop.colliderIndex !== undefined && arena.colliders[prop.colliderIndex]) {
          arena.colliders[prop.colliderIndex].active = false;
        }
        debrisSystem.spawn(scene, prop.center, prop.kind, 18);
        audioSynth.playDestruction(prop.kind);
        score += 25;
        if (prop.explosive) {
          spawnExplosion(prop.center, prop.explosionRadius || 7.2, prop.explosionDamage || 120);
          showMedal('VEHÍCULO DESTRUIDO');
        }
      }
      if (syncOnline && mpClient) {
        mpClient.send({
          type: 'prop_damaged',
          propId,
          damage: dmg,
          destroyed: prop.destroyed,
        });
      }
    };

    const detonateArenaBarrel = (barrelId: string) => {
      const b = arena.barrels.get(barrelId);
      if (!b || b.exploded) return;
      b.exploded = true;
      b.mesh.visible = false;
      debrisSystem.spawn(scene, b.position, 'metal', 14);
      spawnExplosion(b.position, 7.2, 135);
      showMedal('DETONACIÓN TÁCTICA');
    };

    const applyBotDamage = (
      bot: ArenaBotEntity,
      dmg: number,
      isHead: boolean,
      isExplosion = false
    ) => {
      if (!bot.alive) return;
      bot.hitFlash = 0.14;
      hitMarkerTimer = 0.15;
      // Alert hurt bot into flanking/cover immediately
      if (bot.hp - dmg > 0 && Math.random() < 0.55) {
        bot.aiState = 'cover';
        bot.crouching = true;
      }

      const startBotDeath = () => {
        bot.alive = false;
        bot.deathTimer = 2.25;
        bot.deathMaxTime = 2.25;
        bot.deathStyle = isExplosion
          ? 'explosion'
          : isHead
          ? 'headshot_spin'
          : Math.random() < 0.65
          ? 'backward'
          : 'forward';
        const kbLen = Math.hypot(bot.x - playerPos.x, bot.z - playerPos.z) || 1;
        bot.deathDirX = (bot.x - playerPos.x) / kbLen;
        bot.deathDirZ = (bot.z - playerPos.z) / kbLen;
        if (bot.isPvpBot && arenaMode === 'pvp') {
          bot.respawnTimer = 4.2;
        }
        rebuildShootableTargets();
      };

      const recordLocalKill = () => {
        kills += 1;
        streakKills += 1;
        comboKills = comboTimer > 0 ? comboKills + 1 : 1;
        comboTimer = 4.5;
        if (streakKills === 3) {
          showMedal('RACHA x3 — UAV LISTO [X]');
        } else if (streakKills >= 5) {
          airstrikeReady = true;
          showMedal('RACHA x5 — ATAQUE AÉREO [X]');
        } else if (comboKills === 2) {
          showMedal('DOBLE BAJA');
        } else if (comboKills >= 3) {
          showMedal(`¡RACHA x${comboKills} IMPARABLE!`);
        } else if (isHead) {
          showMedal('TIRO A LA CABEZA');
        } else if (isExplosion) {
          showMedal('BAJA EXPLOSIVA');
        }
      };

      if (mpClient && arenaMode === 'survival') {
        bot.hp = Math.max(0, bot.hp - dmg);
        mpClient.send({ type: 'enemy_hit', enemyId: bot.id, damage: dmg });
        if (bot.hp <= 0) {
          startBotDeath();
          recordLocalKill();
          score += bot.role.startsWith('boss_') ? 1500 : 120;
          matchCredits += bot.role.startsWith('boss_') ? 220 : 28;
          rewardsBankedCredits += bot.role.startsWith('boss_') ? 120 : 14;
          rewardsBankedXp += bot.role.startsWith('boss_') ? 160 : 18;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true, true);
          pushKillFeed(`Tú → ${bot.name}`);
        } else {
          hitMarkerType = isHead ? 'headshot' : 'normal';
          audioSynth.playHitConfirm(isHead, false);
        }
      } else {
        bot.hp = Math.max(0, bot.hp - dmg);
        if (bot.hp <= 0) {
          startBotDeath();
          recordLocalKill();
          const pts = bot.role.startsWith('boss_') ? 1500 : bot.isPvpBot ? 250 : 120;
          score += pts;
          matchCredits += bot.role.startsWith('boss_') ? 220 : 45;
          rewardsBankedCredits += bot.role.startsWith('boss_') ? 120 : 24;
          rewardsBankedXp += bot.role.startsWith('boss_') ? 160 : 30;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true, true);
          pushKillFeed(`Tú → ${bot.name}`);
        } else {
          hitMarkerType = isHead ? 'headshot' : 'normal';
          audioSynth.playHitConfirm(isHead, false);
        }
      }
    };

    const spawnExplosion = (center: THREE.Vector3, radius: number, damage: number) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff7a18,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(blastGeo, mat);
      mesh.position.copy(center);
      mesh.scale.setScalar(0.5);
      const light = new THREE.PointLight(0xff7722, 16, 18);
      light.position.copy(center);
      scene.add(mesh, light);
      explosions.push({ mesh, light, age: 0 });
      audioSynth.playExplosion();

      for (const bot of bots.values()) {
        if (!bot.alive) continue;
        _vTmp1.set(bot.x, 1.0, bot.z);
        const d = _vTmp1.distanceTo(center);
        if (d <= radius) {
          const finalDmg = Math.round(damage * Math.max(0.45, 1 - d / radius));
          applyBotDamage(bot, finalDmg, false, true);
        }
      }

      // Splash damage to nearby destructible props & chain-react nearby barrels!
      for (const [pid, prop] of arena.destructibles.entries()) {
        if (prop.destroyed) continue;
        const d = prop.center.distanceTo(center);
        if (d <= radius) {
          damageDestructible(pid, Math.round(damage * Math.max(0.4, 1 - d / radius)), prop.center, true);
        }
      }
      for (const [bid, b] of arena.barrels.entries()) {
        if (b.exploded) continue;
        if (b.position.distanceTo(center) <= radius * 0.85) {
          detonateArenaBarrel(bid);
        }
      }

      if (mpClient && isPvpLike) {
        for (const rp of remotePlayers.values()) {
          if (!rp.data.alive) continue;
          _vTmp1.copy(rp.built.root.position).setY(1.0);
          const d = _vTmp1.distanceTo(center);
          if (d <= radius) {
            const finalDmg = Math.round(damage * Math.max(0.45, 1 - d / radius));
            mpClient.send({
              type: 'pvp_hit',
              targetId: rp.id,
              damage: finalDmg,
              isHeadshot: false,
              armorPen: 1.4,
            });
          }
        }
      }
    };

    const spawnFrag = (origin: THREE.Vector3, velocity: THREE.Vector3, fromEnemy: boolean) => {
      const mesh = new THREE.Mesh(fragGeo, fromEnemy ? fragEnemyMat : fragFriendlyMat);
      mesh.position.copy(origin);
      scene.add(mesh);
      frags.push({
        mesh,
        velocity: velocity.clone(),
        fuse: fromEnemy ? 1.85 : 1.55,
        damage: fromEnemy ? 42 : 145,
        blastRadius: fromEnemy ? 5.2 : 6.8,
        fromEnemy,
      });
    };

    const spawnAirstrikeBarrage = (tx: number, tz: number, fromLocal: boolean) => {
      for (let i = 0; i < 5; i++) {
        const sx = tx + (Math.random() - 0.5) * 11;
        const sz = tz + (Math.random() - 0.5) * 11;
        const mesh = new THREE.Mesh(rocketGeo, rocketMat);
        mesh.position.set(sx, 36, sz);
        mesh.rotation.x = Math.PI / 2;
        scene.add(mesh);
        airstrikes.push({
          x: sx,
          z: sz,
          delay: i * 0.28,
          y: 36,
          mesh,
          fromLocal,
        });
      }
    };

    const raycaster = new THREE.Raycaster();
    const fireOnce = () => {
      if (isReloading || waveStatus === 'gameover' || hp <= 0) return;
      const stats = slotStats[activeSlot];
      if (slotAmmo[activeSlot] <= 0) {
        isReloading = true;
        reloadElapsed = 0;
        audioSynth.playReloadStart();
        return;
      }

      slotAmmo[activeSlot] -= 1;
      fireCooldown = 60 / stats.fireRateRpm;
      muzzleFlashTimer = 0.055;
      weaponKickZ = 0.055;
      boltKick = 1;
      crosshairSpread = Math.min(24, crosshairSpread + 2.8);
      // Capped vertical recoil so full-auto spray never climbs into the sky
      recoilPitch = Math.min(0.085, recoilPitch + stats.recoilKick * 0.008);
      recoilYaw += (Math.random() - 0.5) * stats.recoilKick * 0.006;

      const wId = weaponSlots[activeSlot];
      audioSynth.playGunshot(wId, stats.suppressed);

      const furyActive = progress.rpgClass === 'vanguardia' && skillActiveLeft > 0;
      const dmgMult = rpgTotals.damageMult * (furyActive ? 1.45 : 1);

      const muzzleWorld = new THREE.Vector3();
      if (builtWeapon) {
        builtWeapon.muzzlePoint.getWorldPosition(muzzleWorld);
      } else {
        muzzleWorld.copy(camera.position);
      }

      if (stats.isExplosive) {
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        const rocket = new THREE.Mesh(rocketGeo, rocketMat);
        rocket.position.copy(muzzleWorld);
        rocket.lookAt(muzzleWorld.clone().add(dir));
        scene.add(rocket);
        rockets.push({
          mesh: rocket,
          velocity: dir.multiplyScalar(38),
          damage: Math.round(stats.damage * rpgTotals.explosiveMult),
          blastRadius: stats.blastRadius || 6.8,
          life: 3.2,
        });
        if (slotAmmo[activeSlot] === 0) {
          isReloading = true;
          reloadElapsed = 0;
          audioSynth.playReloadStart();
        }
        return;
      }

      const crouchSpreadMult = isCrouching ? 0.72 : 1;
      const spreadRad = THREE.MathUtils.degToRad(
        (isAds ? stats.adsSpreadDeg : stats.spreadDeg) * crouchSpreadMult
      );
      const targets = [...shootableTargetMeshes, ...arena.shootableWorldMeshes];

      for (let p = 0; p < stats.pellets; p++) {
        // First pellet / single shot stays tightly centered on reticle when ADS
        const jitterScale = p === 0 && isAds ? 0.3 : 1;
        const sx = (Math.random() - 0.5) * spreadRad * jitterScale;
        const sy = (Math.random() - 0.5) * spreadRad * jitterScale;
        const rayDir = new THREE.Vector3(sx, sy, -1).normalize().applyQuaternion(camera.quaternion);
        raycaster.set(camera.position, rayDir);
        const hits = raycaster.intersectObjects(targets, false);

        if (hits.length > 0) {
          const hit = hits[0];
          if (p === 0) {
            spawnTracer(muzzleWorld, hit.point);
            if (mpClient) {
              mpClient.send({
                type: 'player_shot',
                origin: [muzzleWorld.x, muzzleWorld.y, muzzleWorld.z],
                target: [hit.point.x, hit.point.y, hit.point.z],
              });
            }
          }

          const hitRemoteId = hit.object.userData?.remotePlayerId as string | undefined;
          const hitEnemyId = hit.object.userData?.enemyId as string | undefined;
          const hitBarrelId = hit.object.userData?.barrelId as string | undefined;
          const hitPropId = hit.object.userData?.propId as string | undefined;
          const isHead = hit.object.userData?.hitbox === 'head';

          if (hitBarrelId) {
            detonateArenaBarrel(hitBarrelId);
          } else if (hitPropId) {
            damageDestructible(hitPropId, Math.round(stats.damage * dmgMult), hit.point, true);
          } else if (hitRemoteId && isPvpLike && mpClient) {
            const rp = remotePlayers.get(hitRemoteId);
            if (rp && rp.data.alive) {
              const finalDmg = Math.round(stats.damage * dmgMult);
              rp.hitFlash = 0.14;
              hitMarkerTimer = 0.15;
              hitMarkerType = isHead ? 'headshot' : 'normal';
              audioSynth.playHitConfirm(isHead, false);
              mpClient.send({
                type: 'pvp_hit',
                targetId: hitRemoteId,
                damage: finalDmg,
                isHeadshot: isHead,
                armorPen: stats.armorPenetration,
              });
            }
          } else if (hitEnemyId) {
            const bot = bots.get(hitEnemyId);
            if (bot && bot.alive) {
              const finalDmg = Math.round(stats.damage * dmgMult * (isHead ? 1.85 : 1));
              applyBotDamage(bot, finalDmg, isHead);
            }
          }
        } else if (p === 0) {
          spawnTracer(muzzleWorld, camera.position.clone().add(rayDir.multiplyScalar(70)));
        }
      }

      if (slotAmmo[activeSlot] === 0) {
        isReloading = true;
        reloadElapsed = 0;
        audioSynth.playReloadStart();
      }
      if (stats.fireMode === 'semi') isFiring = false;
    };

    // Input controls (Keyboard + Touch Drag + Virtual Stick)
    const keys = new Set<string>();
    const stickMove = { x: 0, y: 0 };
    let lookPointerId: number | null = null;
    let lookLastX = 0;
    let lookLastY = 0;

    const applyLookDelta = (dx: number, dy: number) => {
      const sens = isAds ? 0.0022 : 0.0038;
      yaw = yaw - dx * sens;
      pitch = Math.max(-0.92, Math.min(0.95, pitch - dy * sens));
    };

    const triggerJump = () => {
      if (jumpHeightOffset <= 0.02 && hp > 0 && waveStatus !== 'gameover') {
        isCrouching = false;
        velocityY = 5.8;
      }
    };

    const toggleCrouch = () => {
      if (hp <= 0 || waveStatus === 'gameover') return;
      isCrouching = !isCrouching;
      if (isCrouching && isSprinting) {
        // CoD tactical slide boost!
        slideTimer = 0.38;
        slideDirX = -Math.sin(yaw);
        slideDirZ = -Math.cos(yaw);
      }
    };

    const throwFragGrenade = () => {
      if (grenadeCount <= 0 || hp <= 0 || waveStatus === 'gameover') return;
      grenadeCount -= 1;
      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
      const origin = camera.position.clone().addScaledVector(forwardDir, 0.7);
      const throwVel = forwardDir.multiplyScalar(21);
      throwVel.y += 5.2;
      spawnFrag(origin, throwVel, false);
      mpClient?.send({
        type: 'frag_throw',
        origin: [origin.x, origin.y, origin.z],
        vel: [throwVel.x, throwVel.y, throwVel.z],
      });
      audioSynth.playGrenadeBounce();
    };

    const triggerScorestreak = () => {
      if (hp <= 0 || waveStatus === 'gameover') return;
      if (airstrikeReady) {
        airstrikeReady = false;
        streakKills = 0;
        const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        raycaster.set(camera.position, aimDir);
        const hits = raycaster.intersectObjects(arena.shootableWorldMeshes, false);
        const tx = hits.length > 0 ? hits[0].point.x : playerPos.x - Math.sin(yaw) * 28;
        const tz = hits.length > 0 ? hits[0].point.z : playerPos.z - Math.cos(yaw) * 28;
        spawnAirstrikeBarrage(tx, tz, true);
        mpClient?.send({ type: 'airstrike_call', targetX: tx, targetZ: tz });
        audioSynth.playKillStreak();
        showMedal('ATAQUE AÉREO EN CAMINO');
      } else if (streakKills >= 3) {
        streakKills = Math.max(0, streakKills - 3);
        uavActiveLeft = 14;
        audioSynth.playKillStreak();
        showMedal('UAV TÁCTICO ACTIVO (14s)');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR' && !isReloading && slotAmmo[activeSlot] < slotStats[activeSlot].magSize) {
        isReloading = true;
        reloadElapsed = 0;
        audioSynth.playReloadStart();
      } else if (e.code === 'Space') {
        triggerJump();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        toggleCrouch();
      } else if (e.code === 'KeyG') {
        throwFragGrenade();
      } else if (e.code === 'KeyX') {
        triggerScorestreak();
      } else if (e.code === 'KeyI' && !isReloading) {
        inspectTimer = 1.65;
      } else if (e.code === 'KeyL') {
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        } else {
          renderer.domElement.requestPointerLock?.();
        }
      } else if (e.code === 'Digit1') {
        controlsRef.current?.switchSlot('primary');
      } else if (e.code === 'Digit2') {
        controlsRef.current?.switchSlot('secondary');
      } else if (e.code === 'Digit3') {
        controlsRef.current?.switchSlot('rpg');
      } else if (e.code === 'KeyQ') {
        controlsRef.current?.triggerSkill();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== renderer.domElement) return;
      if (document.pointerLockElement === renderer.domElement && e.button === 0) {
        isFiring = true;
        return;
      }
      if (document.pointerLockElement === renderer.domElement && e.button === 2) {
        isAds = !isAds;
        return;
      }
      if (lookPointerId !== null) return;
      lookPointerId = e.pointerId;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic/rapid touch
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === renderer.domElement) {
        applyLookDelta(e.movementX, e.movementY);
        return;
      }
      if (lookPointerId !== e.pointerId) return;
      applyLookDelta(e.clientX - lookLastX, e.clientY - lookLastY);
      lookLastX = e.clientX;
      lookLastY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (document.pointerLockElement === renderer.domElement && e.button === 0) {
        isFiring = false;
      }
      if (lookPointerId === e.pointerId) {
        lookPointerId = null;
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    controlsRef.current = {
      setMoveStick: (dx, dy) => {
        stickMove.x = dx;
        stickMove.y = dy;
      },
      setSprint: (val) => {
        isSprinting = val;
        if (val) isCrouching = false;
      },
      triggerJump,
      toggleCrouch,
      applyLookDelta,
      setFiring: (val) => {
        isFiring = val;
      },
      toggleAds: () => {
        isAds = !isAds;
      },
      triggerReload: () => {
        if (!isReloading && slotAmmo[activeSlot] < slotStats[activeSlot].magSize) {
          isReloading = true;
          reloadElapsed = 0;
          audioSynth.playReloadStart();
        }
      },
      triggerInspect: () => {
        if (!isReloading) inspectTimer = 1.65;
      },
      throwGrenade: throwFragGrenade,
      triggerStreak: triggerScorestreak,
      switchSlot: (slot) => {
        if (slot === activeSlot) return;
        activeSlot = slot;
        isReloading = false;
        isAds = false;
        inspectTimer = 0;
        attachWeaponModel(slot);
      },
      triggerSkill: () => {
        if (skillCooldownLeft > 0 || hp <= 0) return;
        skillCooldownLeft = rpgClassSpec.skillCooldownSec;
        audioSynth.playSkillSound();

        if (progress.rpgClass === 'medico') {
          hp = Math.min(rpgTotals.maxHp, hp + 65);
          alertMessage = 'PULSO MÉDICO: +65 SALUD';
          alertTimer = 2.4;
          mpClient?.send({ type: 'team_skill', skill: 'heal' });
        } else if (progress.rpgClass === 'titan') {
          armor = Math.min(rpgTotals.maxArmor, armor + 85);
          skillActiveLeft = 7.0;
          alertMessage = 'ESCUDO BALÍSTICO ACTIVO (+85 AP)';
          alertTimer = 2.4;
          mpClient?.send({ type: 'team_skill', skill: 'shield' });
        } else if (progress.rpgClass === 'demolicion') {
          slotAmmo.rpg = slotStats.rpg.magSize;
          slotAmmo[activeSlot] = slotStats[activeSlot].magSize;
          grenadeCount = Math.min(4, grenadeCount + 1);
          isReloading = false;
          skillActiveLeft = 6.0;
          alertMessage = 'SOBRECARGA HEAT + GRANADA EXTRA';
          alertTimer = 2.4;
        } else {
          skillActiveLeft = 7.0;
          isReloading = false;
          alertMessage = 'FURIA BALÍSTICA (+45% DAÑO)';
          alertTimer = 2.4;
        }
      },
      buySupply: (item) => {
        if (item === 'medkit' && matchCredits >= 80) {
          matchCredits -= 80;
          hp = Math.min(rpgTotals.maxHp, hp + 75);
          mpClient?.send({ type: 'pickup_supply', kind: 'medkit' });
          audioSynth.playReloadEnd();
          return true;
        }
        if (item === 'armor' && matchCredits >= 90) {
          matchCredits -= 90;
          armor = Math.min(rpgTotals.maxArmor, armor + 80);
          mpClient?.send({ type: 'pickup_supply', kind: 'armor' });
          audioSynth.playReloadEnd();
          return true;
        }
        if (item === 'ammo' && matchCredits >= 60) {
          matchCredits -= 60;
          slotAmmo.primary = slotStats.primary.magSize;
          slotAmmo.secondary = slotStats.secondary.magSize;
          slotAmmo.rpg = slotStats.rpg.magSize;
          isReloading = false;
          audioSynth.playReloadEnd();
          return true;
        }
        if (item === 'grenade' && matchCredits >= 70) {
          matchCredits -= 70;
          grenadeCount = Math.min(4, grenadeCount + 2);
          audioSynth.playReloadEnd();
          return true;
        }
        return false;
      },
      restartMatch: () => {
        hp = rpgTotals.maxHp;
        armor = rpgTotals.maxArmor;
        kills = 0;
        score = 0;
        streakKills = 0;
        airstrikeReady = false;
        uavActiveLeft = 0;
        grenadeCount = 2;
        matchCredits = 180;
        waveStatus = 'combat';
        winnerName = null;
        zoneRadius = 102;
        zonePhase = 1;
        offlineZoneShrinkTimer = 20;
        killFeed.length = 0;
        const sp =
          arenaMode === 'survival'
            ? ([0, 16] as [number, number])
            : ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
        playerPos.set(sp[0], 1.68, sp[1]);
        floorY = arena.getFloorHeightAt(sp[0], sp[1]);
        slotAmmo.primary = slotStats.primary.magSize;
        slotAmmo.secondary = slotStats.secondary.magSize;
        slotAmmo.rpg = slotStats.rpg.magSize;
        if (mpClient) {
          mpClient.send({ type: 'restart_survival' });
        } else if (arenaMode === 'survival') {
          round = 1;
          spawnOfflineSurvivalWave(1);
        } else if (arenaMode === 'pvp') {
          spawnPvpBots(5);
        } else {
          spawnPvpBots(8);
        }
      },
      setAutoFire: (enabled) => {
        autoFireRef.current = enabled;
      },
    };

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    // Animation loop
    let animId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let netSyncAccum = 0;
    let hudAccum = 0;
    let stepAccum = 0;
    let rewardsFlushedForGameOver = false;

    const tick = (now: number) => {
      animId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      elapsed += dt;

      arena.update(elapsed);
      debrisSystem.update(scene, dt);
      jumpPadCooldown = Math.max(0, jumpPadCooldown - dt);
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer <= 0) comboKills = 0;
      uavActiveLeft = Math.max(0, uavActiveLeft - dt);
      if (medalTimer > 0) {
        medalTimer -= dt;
        if (medalTimer <= 0) medalBanner = null;
      }

      // Update Battle Royale safe zone visual
      if (arenaMode === 'battle_royale') {
        zoneWallMesh.scale.set(zoneRadius, 1, zoneRadius);
        zoneRingMesh.scale.setScalar(zoneRadius);
        zoneRingMat.opacity = 0.55 + Math.sin(elapsed * 3) * 0.2;
      }

      // Offline Respawn (PvP)
      if (!isOnline && arenaMode === 'pvp' && hp <= 0) {
        offlineRespawnTimer -= dt;
        if (offlineRespawnTimer <= 0) {
          const sp = ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
          playerPos.set(sp[0], 1.68, sp[1]);
          floorY = arena.getFloorHeightAt(sp[0], sp[1]);
          hp = rpgTotals.maxHp;
          armor = rpgTotals.maxArmor;
          streakKills = 0;
          alertMessage = '¡REAPARICIÓN EN COMBATE!';
          alertTimer = 1.8;
        }
      }

      // Movement + Slide + Jump + Elevated Ramps/Platforms + Jump Pads
      movingNow = false;
      let sprintingNow = false;
      if (hp > 0 && waveStatus !== 'gameover') {
        let forward = stickMove.y;
        let strafe = stickMove.x;
        if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;

        sprintingNow = (isSprinting || keys.has('ShiftLeft')) && forward > 0.2 && !isCrouching;
        if (slideTimer > 0) {
          slideTimer -= dt;
          movingNow = true;
          const res = resolveCylinderColliders(
            playerPos.x + slideDirX * 11.4 * dt,
            playerPos.z + slideDirZ * 11.4 * dt,
            0.55,
            arena.colliders,
            arena.bounds,
            floorY
          );
          playerPos.x = res.x;
          playerPos.z = res.z;
        } else {
          const mag = Math.hypot(forward, strafe);
          if (mag > 0.05) {
            movingNow = true;
            const nf = forward / Math.max(1, mag);
            const ns = strafe / Math.max(1, mag);
            const speed =
              (sprintingNow ? 8.6 : isCrouching ? 3.9 : 5.8) *
              rpgTotals.speedMult *
              (isAds ? 0.68 : 1);
            const sinY = Math.sin(yaw);
            const cosY = Math.cos(yaw);
            const dx = (-sinY * nf + cosY * ns) * speed * dt;
            const dz = (-cosY * nf - sinY * ns) * speed * dt;

            const resolved = resolveCylinderColliders(
              playerPos.x + dx,
              playerPos.z + dz,
              0.55,
              arena.colliders,
              arena.bounds,
              floorY
            );
            playerPos.x = resolved.x;
            playerPos.z = resolved.z;

            walkPhase += dt * (sprintingNow ? 14 : 9.5);
            stepAccum += dt * (sprintingNow ? 1.5 : 1.0);
            if (stepAccum > 0.42 && jumpHeightOffset < 0.05) {
              stepAccum = 0;
              audioSynth.playFootstep();
            }
          }
        }

        // Elevated platform & ramp height support
        const targetGroundY = arena.getFloorHeightAt(playerPos.x, playerPos.z);
        const totalWorldY = floorY + jumpHeightOffset;
        if (totalWorldY > targetGroundY || velocityY > 0) {
          floorY = targetGroundY;
          jumpHeightOffset = Math.max(0, totalWorldY - floorY);
          velocityY -= 17.5 * dt;
          jumpHeightOffset += velocityY * dt;
          if (jumpHeightOffset <= 0) {
            jumpHeightOffset = 0;
            velocityY = 0;
          }
        } else {
          floorY = THREE.MathUtils.lerp(floorY, targetGroundY, Math.min(1, dt * 16));
          jumpHeightOffset = 0;
        }

        // Kinetic Jump Pads launch!
        if (jumpPadCooldown <= 0 && jumpHeightOffset < 0.4) {
          for (const jp of arena.jumpPads) {
            if (Math.hypot(playerPos.x - jp.x, playerPos.z - jp.z) < jp.radius) {
              velocityY = jp.boostY;
              jumpHeightOffset = 0.25;
              jumpPadCooldown = 0.85;
              audioSynth.playJumpPad();
              alertMessage = '¡IMPULSO CINÉTICO ACTIVADO!';
              alertTimer = 1.4;
              break;
            }
          }
        }
      }

      const targetStandY = isCrouching ? 1.12 : 1.68;
      eyeHeightCurrent = THREE.MathUtils.lerp(eyeHeightCurrent, targetStandY, Math.min(1, dt * 12));
      playerPos.y = floorY + eyeHeightCurrent + jumpHeightOffset;

      // Supply pickups rotation + collection
      for (const sup of supplyPickups) {
        if (!sup.active) {
          sup.respawnTimer -= dt;
          if (sup.respawnTimer <= 0) {
            sup.active = true;
            sup.mesh.visible = true;
          }
          continue;
        }
        sup.mesh.rotation.y += dt * 1.8;
        sup.mesh.position.y = 0.45 + Math.sin(elapsed * 3.2) * 0.12;
        if (hp > 0 && Math.hypot(playerPos.x - sup.x, playerPos.z - sup.z) < 1.85) {
          sup.active = false;
          sup.mesh.visible = false;
          sup.respawnTimer = 15;
          audioSynth.playReloadEnd();
          if (sup.kind === 'medkit') {
            hp = Math.min(rpgTotals.maxHp, hp + 55);
            alertMessage = '+55 VIDA RECOGIDA';
            mpClient?.send({ type: 'pickup_supply', kind: 'medkit' });
          } else if (sup.kind === 'armor') {
            armor = Math.min(rpgTotals.maxArmor, armor + 65);
            alertMessage = '+65 BLINDAJE RECOGIDO';
            mpClient?.send({ type: 'pickup_supply', kind: 'armor' });
          } else {
            slotAmmo.primary = slotStats.primary.magSize;
            slotAmmo.secondary = slotStats.secondary.magSize;
            slotAmmo.rpg = slotStats.rpg.magSize;
            grenadeCount = Math.min(4, grenadeCount + 1);
            isReloading = false;
            alertMessage = 'MUNICIÓN + GRANADA RECARGADA';
          }
          alertTimer = 1.6;
        }
      }

      // Battle Royale Storm Logic (offline shrinks here; online comes from server)
      const distFromCenter = Math.hypot(playerPos.x, playerPos.z);
      const outsideZone = arenaMode === 'battle_royale' && distFromCenter > zoneRadius;
      if (!isOnline && arenaMode === 'battle_royale' && waveStatus === 'combat') {
        offlineZoneShrinkTimer -= dt;
        if (offlineZoneShrinkTimer <= 0 && zoneRadius > 12) {
          zoneRadius = Math.max(12, zoneRadius - 14);
          zonePhase += 1;
          offlineZoneShrinkTimer = 20;
          alertMessage = `¡ZONA SEGURA REDUCIDA A ${zoneRadius}m!`;
          alertTimer = 2.6;
        }
        if (outsideZone && hp > 0) {
          offlineStormTick += dt;
          if (offlineStormTick >= 0.8) {
            offlineStormTick = 0;
            hp = Math.max(0, hp - 5);
            damageFlash = 0.6;
            damageAngleDeg = null;
            audioSynth.playPlayerHit();
            if (hp <= 0) waveStatus = 'gameover';
          }
        }
      }

      // Camera, dynamic crosshair spread & recoil
      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 11));
      recoilYaw = THREE.MathUtils.lerp(recoilYaw, 0, Math.min(1, dt * 11));
      weaponKickZ = THREE.MathUtils.lerp(weaponKickZ, 0, Math.min(1, dt * 14));
      boltKick = Math.max(0, boltKick - dt * 14);
      inspectTimer = Math.max(0, inspectTimer - dt);

      const targetSpread = isAds ? 4 : sprintingNow ? 19 : movingNow ? 14 : isCrouching ? 6 : 9;
      crosshairSpread = THREE.MathUtils.lerp(crosshairSpread, targetSpread, Math.min(1, dt * 12));

      const bobY = jumpHeightOffset > 0.05 ? 0 : Math.sin(walkPhase) * 0.03;
      camera.position.set(playerPos.x, playerPos.y + bobY, playerPos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw + recoilYaw;
      camera.rotation.x = Math.max(-1.0, Math.min(1.0, pitch + recoilPitch));

      const targetFov = isAds ? slotStats[activeSlot].adsFov : sprintingNow ? 77 : 72;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 14));
        camera.updateProjectionMatrix();
      }

      if (builtWeapon) {
        const mult = progress.rpgClass === 'vanguardia' && skillActiveLeft > 0 ? 0.45 : 1;
        const reloadDur = Math.max(0.1, slotStats[activeSlot].reloadTimeSec * mult);
        applyWeaponViewmodelMotion(builtWeapon, {
          isPistol: weaponSlots[activeSlot] === 'glock19',
          adsAmount: isAds ? 1 : 0,
          isMoving: movingNow,
          isSprinting: sprintingNow,
          isSliding: slideTimer > 0,
          isReloading,
          reloadProgress: isReloading ? Math.min(1, reloadElapsed / reloadDur) : 0,
          inspectProgress: inspectTimer > 0 ? 1 - inspectTimer / 1.65 : 0,
          gunKickZ: weaponKickZ,
          boltKick,
          recoilPitch,
          elapsed,
        });
      }

      // Target-lock detection on dead-center reticle (0,0) + Mobile Aim-Assist + Auto-Fire
      targetLocked = false;
      if (hp > 0 && waveStatus !== 'gameover' && shootableTargetMeshes.length > 0) {
        const forwardRay = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        raycaster.set(camera.position, forwardRay);
        const centerHits = raycaster.intersectObjects(
          [...shootableTargetMeshes, ...arena.shootableWorldMeshes],
          false
        );
        if (
          centerHits.length > 0 &&
          (centerHits[0].object.userData?.enemyId || centerHits[0].object.userData?.remotePlayerId)
        ) {
          targetLocked = true;
        } else if (autoFireRef.current || isFiring) {
          // Subtle CoD Mobile aim-assist cone (~2.3 deg around crosshair)
          const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
          const candidateTargets: THREE.Vector3[] = [];
          for (const b of bots.values()) {
            if (b.alive) candidateTargets.push(new THREE.Vector3(b.x, 1.25, b.z));
          }
          if (isPvpLike) {
            for (const rp of remotePlayers.values()) {
              if (rp.data.alive) {
                candidateTargets.push(
                  new THREE.Vector3(rp.built.root.position.x, 1.25, rp.built.root.position.z)
                );
              }
            }
          }
          for (const tgt of candidateTargets) {
            const toTgt = tgt.clone().sub(camera.position);
            const dist = toTgt.length();
            if (dist < 1 || dist > 48) continue;
            const dot = camDir.dot(toTgt.clone().normalize());
            if (dot > 0.9965) {
              // Verify LOS isn't blocked by wall
              raycaster.set(camera.position, toTgt.clone().normalize());
              const wallHits = raycaster.intersectObjects(arena.shootableWorldMeshes, false);
              if (wallHits.length === 0 || wallHits[0].distance > dist - 0.5) {
                const desiredYaw = Math.atan2(-toTgt.x, -toTgt.z);
                let dyaw = desiredYaw - yaw;
                while (dyaw > Math.PI) dyaw -= Math.PI * 2;
                while (dyaw < -Math.PI) dyaw += Math.PI * 2;
                const desiredPitch = Math.atan2(toTgt.y, Math.hypot(toTgt.x, toTgt.z));
                yaw += THREE.MathUtils.clamp(dyaw, -0.025, 0.025);
                pitch += THREE.MathUtils.clamp(desiredPitch - pitch, -0.02, 0.02);
                targetLocked = true;
                break;
              }
            }
          }
        }
      }

      // Reload & firing (manual OR Auto-Fire)
      fireCooldown = Math.max(0, fireCooldown - dt);
      if (isReloading) {
        const mult = progress.rpgClass === 'vanguardia' && skillActiveLeft > 0 ? 0.45 : 1;
        reloadElapsed += dt;
        const targetTime = slotStats[activeSlot].reloadTimeSec * mult;
        if (reloadElapsed >= targetTime) {
          slotAmmo[activeSlot] = slotStats[activeSlot].magSize;
          isReloading = false;
          audioSynth.playReloadEnd();
        }
      } else if ((isFiring || (autoFireRef.current && targetLocked)) && fireCooldown <= 0) {
        fireOnce();
      }

      // Muzzle flash
      if (muzzleFlashTimer > 0) {
        muzzleFlashTimer -= dt;
        if (muzzleFlashMesh) muzzleFlashMesh.visible = muzzleFlashTimer > 0;
        if (muzzleFlashLight) muzzleFlashLight.intensity = muzzleFlashTimer > 0 ? 8 : 0;
      } else {
        if (muzzleFlashMesh) muzzleFlashMesh.visible = false;
        if (muzzleFlashLight) muzzleFlashLight.intensity = 0;
      }

      // RPG Cooldowns
      skillCooldownLeft = Math.max(0, skillCooldownLeft - dt);
      skillActiveLeft = Math.max(0, skillActiveLeft - dt);
      damageFlash = Math.max(0, damageFlash - dt * 2.2);
      if (hitMarkerTimer > 0) {
        hitMarkerTimer -= dt;
        if (hitMarkerTimer <= 0) hitMarkerType = 'none';
      }
      if (alertTimer > 0) {
        alertTimer -= dt;
        if (alertTimer <= 0) alertMessage = null;
      }

      // Rockets update
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.life -= dt;
        const stepVec = r.velocity.clone().multiplyScalar(dt);
        raycaster.set(r.mesh.position, stepVec.clone().normalize());
        const hits = raycaster.intersectObjects(
          [...shootableTargetMeshes, ...arena.shootableWorldMeshes],
          false
        );
        if (hits.length > 0 && hits[0].distance <= stepVec.length() + 0.35) {
          spawnExplosion(hits[0].point, r.blastRadius, r.damage);
          scene.remove(r.mesh);
          rockets.splice(i, 1);
          continue;
        }
        r.mesh.position.add(stepVec);
        if (r.life <= 0 || r.mesh.position.y <= 0.1) {
          spawnExplosion(r.mesh.position.clone(), r.blastRadius, r.damage);
          scene.remove(r.mesh);
          rockets.splice(i, 1);
        }
      }

      // Frag Grenades + Airstrike Shells + Tracers & Explosions cleanup
      for (let i = frags.length - 1; i >= 0; i--) {
        const fg = frags[i];
        fg.fuse -= dt;
        fg.velocity.y -= 17.5 * dt;
        fg.mesh.position.addScaledVector(fg.velocity, dt);
        fg.mesh.rotation.x += 8 * dt;
        fg.mesh.rotation.z += 6 * dt;
        const gFloor = arena.getFloorHeightAt(fg.mesh.position.x, fg.mesh.position.z) + 0.12;
        if (fg.mesh.position.y < gFloor) {
          fg.mesh.position.y = gFloor;
          if (Math.abs(fg.velocity.y) > 1.8) audioSynth.playGrenadeBounce();
          fg.velocity.y = Math.abs(fg.velocity.y) * 0.42;
          fg.velocity.x *= 0.68;
          fg.velocity.z *= 0.68;
        }
        if (fg.fuse <= 0) {
          const blastPos = fg.mesh.position.clone();
          if (fg.fromEnemy) {
            const distToP = _vTmp2.copy(playerPos).distanceTo(blastPos);
            if (distToP < fg.blastRadius && hp > 0) {
              const gDmg = Math.round(fg.damage * (1 - distToP / fg.blastRadius));
              hp = Math.max(0, hp - gDmg);
              damageFlash = 0.9;
              const angToB = Math.atan2(blastPos.x - playerPos.x, blastPos.z - playerPos.z);
              damageAngleDeg = THREE.MathUtils.radToDeg(yaw - angToB + Math.PI);
              audioSynth.playPlayerHit();
              if (hp <= 0) {
                streakKills = 0;
                if (arenaMode === 'pvp') {
                  offlineRespawnTimer = 3.0;
                } else {
                  waveStatus = 'gameover';
                }
              }
            }
            const mat = new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0.88 });
            const exM = new THREE.Mesh(blastGeo, mat);
            exM.position.copy(blastPos);
            const exL = new THREE.PointLight(0xff7722, 14, 16);
            exL.position.copy(blastPos);
            scene.add(exM, exL);
            explosions.push({ mesh: exM, light: exL, age: 0 });
            audioSynth.playExplosion();
          } else {
            spawnExplosion(blastPos, fg.blastRadius, fg.damage);
          }
          scene.remove(fg.mesh);
          frags.splice(i, 1);
        }
      }

      for (let i = airstrikes.length - 1; i >= 0; i--) {
        const as = airstrikes[i];
        if (as.delay > 0) {
          as.delay -= dt;
          continue;
        }
        as.y -= 48 * dt;
        as.mesh.position.y = as.y;
        if (as.y <= 0.3) {
          spawnExplosion(_vTmp1.set(as.x, 0.4, as.z).clone(), 7.8, as.fromLocal ? 175 : 40);
          scene.remove(as.mesh);
          airstrikes.splice(i, 1);
        }
      }

      for (let i = tracers.length - 1; i >= 0; i--) {
        tracers[i].life -= dt;
        if (tracers[i].life <= 0) {
          scene.remove(tracers[i].mesh);
          tracers.splice(i, 1);
        }
      }
      for (let i = explosions.length - 1; i >= 0; i--) {
        const ex = explosions[i];
        ex.age += dt;
        const t = ex.age / 0.45;
        ex.mesh.scale.setScalar(0.6 + t * 5.2);
        (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
        ex.light.intensity = Math.max(0, 16 * (1 - t));
        if (t >= 1) {
          scene.remove(ex.mesh, ex.light);
          (ex.mesh.material as THREE.Material).dispose();
          explosions.splice(i, 1);
        }
      }

      // Tactical Bot AI (Flanking, Strafing, Cover Seeking, Reloading, Grenades & Death Collapses)
      let activeBoss: SurvivalHudState['activeBoss'] = null;
      let aliveBots = 0;

      for (const bot of bots.values()) {
        if (!bot.alive) {
          // Multi-limb death animation while corpse lingers
          if (bot.deathTimer > 0) {
            bot.deathTimer -= dt;
            const elapsedDeath = bot.deathMaxTime - bot.deathTimer;
            animateEnemyDeath(
              bot.built,
              Math.min(1, elapsedDeath / 0.72),
              bot.deathStyle,
              bot.deathDirX,
              bot.deathDirZ
            );
            bot.built.muzzleFlash.visible = false;
            bot.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
            if (bot.deathTimer <= 0) {
              bot.built.root.visible = false;
              if (!bot.isPvpBot || arenaMode === 'battle_royale') {
                // Keep cleanup lightweight
              }
            }
          }
          if (bot.isPvpBot && arenaMode === 'pvp' && bot.respawnTimer > 0) {
            bot.respawnTimer -= dt;
            if (bot.respawnTimer <= 0) {
              const sp = ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
              bot.x = sp[0];
              bot.z = sp[1];
              bot.hp = bot.maxHp;
              bot.alive = true;
              bot.ammoInMag = 18;
              bot.reloadTimer = 0;
              bot.deathTimer = 0;
              bot.aiState = 'advance';
              resetEnemyRigPose(bot.built);
              bot.built.root.position.set(bot.x, 0, bot.z);
              bot.built.root.visible = true;
              rebuildShootableTargets();
            }
          }
          continue;
        }
        aliveBots += 1;

        const isBoss = bot.role === 'boss_juggernaut' || bot.role === 'boss_titan';
        if (isBoss) {
          activeBoss = {
            name: bot.bossName || 'JEFE TÁCTICO',
            title: bot.role === 'boss_titan' ? 'EXOTRAJE PESADO' : 'UNIDAD JUGGERNAUT',
            hp: bot.hp,
            maxHp: bot.maxHp,
            enraged: bot.hp < bot.maxHp * 0.5,
          };
          if (bot.built.bossRotor) {
            bot.built.bossRotor.rotation.z += dt * (bot.hp < bot.maxHp * 0.5 ? 24 : 13);
          }
        }

        if (bot.hitFlash > 0) {
          bot.hitFlash -= dt;
          bot.built.hitMaterials.forEach((m) => m.emissive.setHex(0xff5555));
        } else {
          bot.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
        }

        // Reload timer
        if (bot.reloadTimer > 0) {
          bot.reloadTimer -= dt;
          bot.crouching = true;
          if (bot.reloadTimer <= 0) {
            bot.ammoInMag = bot.role === 'heavy' || isBoss ? 40 : 18;
            bot.crouching = false;
            bot.aiState = 'strafe';
          }
        }

        // Target selection (PvP/BR picks nearest rival; Survival targets player)
        let targetX = playerPos.x;
        let targetZ = playerPos.z;
        let targetIsBot: ArenaBotEntity | null = null;

        if (bot.isPvpBot) {
          let bestDist = hp > 0 ? Math.hypot(playerPos.x - bot.x, playerPos.z - bot.z) : 999;
          for (const other of bots.values()) {
            if (!other.alive || other.id === bot.id) continue;
            const d = Math.hypot(other.x - bot.x, other.z - bot.z);
            if (d < bestDist - 2) {
              bestDist = d;
              targetX = other.x;
              targetZ = other.z;
              targetIsBot = other;
            }
          }
        }

        const dxTgt = targetX - bot.x;
        const dzTgt = targetZ - bot.z;
        const distTgt = Math.hypot(dxTgt, dzTgt) || 1;
        const dirX = dxTgt / distTgt;
        const dirZ = dzTgt / distTgt;
        const perpX = -dirZ;
        const perpZ = dirX;

        // Strafe timer & smart state transitions
        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeTimer = 1.1 + Math.random() * 1.4;
          bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
          if (bot.reloadTimer <= 0) {
            if (bot.hp < bot.maxHp * 0.38 && arena.coverSpots.length > 0) {
              bot.aiState = 'cover';
              let nearest = arena.coverSpots[0];
              let bestD = Infinity;
              for (const cs of arena.coverSpots) {
                const cd = Math.hypot(cs.x - bot.x, cs.z - bot.z);
                if (cd < bestD) {
                  bestD = cd;
                  nearest = cs;
                }
              }
              bot.coverX = nearest.x;
              bot.coverZ = nearest.z;
            } else if (distTgt < 24) {
              bot.aiState = 'strafe';
              bot.crouching = Math.random() < 0.25;
            } else {
              bot.aiState = Math.random() < 0.55 ? 'flank' : 'advance';
              bot.crouching = false;
            }
          }
        }

        // Compute movement vector based on tactical state
        let moveX = 0;
        let moveZ = 0;
        let moveSpeed = (isBoss ? 2.8 : bot.role === 'heavy' ? 3.1 : 4.2) * (1 + Math.min(0.35, round * 0.025));

        const outsideStorm = arenaMode === 'battle_royale' && Math.hypot(bot.x, bot.z) > zoneRadius - 4;
        if (outsideStorm) {
          // Urgent sprint toward safe zone center
          const centerLen = Math.hypot(bot.x, bot.z) || 1;
          moveX = -bot.x / centerLen;
          moveZ = -bot.z / centerLen;
          moveSpeed = 5.1;
          bot.crouching = false;
        } else if (bot.aiState === 'cover' && bot.coverX !== null && bot.coverZ !== null) {
          const cx = bot.coverX - bot.x;
          const cz = bot.coverZ - bot.z;
          const cd = Math.hypot(cx, cz);
          if (cd > 1.0) {
            moveX = cx / cd;
            moveZ = cz / cd;
            moveSpeed = 4.6;
          } else {
            bot.crouching = true;
          }
        } else if (bot.isPvpBot && bot.hp < bot.maxHp * 0.55) {
          // Hunt nearest active medkit pickup in PvP/BR
          let medPickup: SupplyPickup | null = null;
          let bestMedD = 42;
          for (const sup of supplyPickups) {
            if (!sup.active || sup.kind !== 'medkit') continue;
            const sd = Math.hypot(sup.x - bot.x, sup.z - bot.z);
            if (sd < bestMedD) {
              bestMedD = sd;
              medPickup = sup;
            }
          }
          if (medPickup) {
            const md = Math.hypot(medPickup.x - bot.x, medPickup.z - bot.z) || 1;
            moveX = (medPickup.x - bot.x) / md;
            moveZ = (medPickup.z - bot.z) / md;
            if (md < 1.6) {
              medPickup.active = false;
              medPickup.mesh.visible = false;
              medPickup.respawnTimer = 15;
              bot.hp = Math.min(bot.maxHp, bot.hp + 55);
            }
          }
        }

        if (moveX === 0 && moveZ === 0 && (targetIsBot || hp > 0)) {
          const preferredMin = bot.role === 'sniper' ? 18 : isBoss ? 9 : 7.5;
          if (distTgt > preferredMin) {
            if (bot.aiState === 'flank') {
              moveX = dirX * 0.72 + perpX * bot.flankSign * 0.69;
              moveZ = dirZ * 0.72 + perpZ * bot.flankSign * 0.69;
            } else {
              moveX = dirX;
              moveZ = dirZ;
            }
          } else {
            // Lateral combat strafing in duels!
            moveX = perpX * bot.strafeDir * 0.85 - (distTgt < 4.5 ? dirX * 0.45 : 0);
            moveZ = perpZ * bot.strafeDir * 0.85 - (distTgt < 4.5 ? dirZ * 0.45 : 0);
            moveSpeed *= 0.82;
          }
        }

        if (Math.hypot(moveX, moveZ) > 0.05 && bot.reloadTimer <= 0) {
          const mLen = Math.hypot(moveX, moveZ) || 1;
          const step = moveSpeed * dt;
          const res = resolveCylinderColliders(
            bot.x + (moveX / mLen) * step,
            bot.z + (moveZ / mLen) * step,
            0.62,
            arena.colliders,
            arena.bounds
          );
          bot.x = res.x;
          bot.z = res.z;
          bot.walkPhase += dt * (bot.crouching ? 6 : 9.8);
          const swing = Math.sin(bot.walkPhase) * 0.46;
          bot.built.leftLeg.rotation.x = swing;
          bot.built.rightLeg.rotation.x = -swing;
        } else {
          bot.built.leftLeg.rotation.x = THREE.MathUtils.lerp(bot.built.leftLeg.rotation.x, 0, dt * 8);
          bot.built.rightLeg.rotation.x = THREE.MathUtils.lerp(bot.built.rightLeg.rotation.x, 0, dt * 8);
        }

        bot.built.bodyPivot.position.y = THREE.MathUtils.lerp(
          bot.built.bodyPivot.position.y,
          bot.crouching ? -0.4 : 0,
          dt * 8
        );
        bot.built.root.position.set(bot.x, 0, bot.z);
        bot.built.root.rotation.y = Math.atan2(dxTgt, dzTgt);

        // Enemy Grenade Throw when player is mid-range & exposed
        bot.grenadeCooldown -= dt;
        if (
          !isOnline &&
          !targetIsBot &&
          hp > 0 &&
          bot.reloadTimer <= 0 &&
          bot.grenadeCooldown <= 0 &&
          distTgt > 11 &&
          distTgt < 26 &&
          (bot.isPvpBot || bot.role === 'commander' || isBoss)
        ) {
          bot.grenadeCooldown = 11 + Math.random() * 6;
          const gOrigin = new THREE.Vector3(bot.x, 1.55, bot.z);
          const flightT = 1.15;
          const gVel = new THREE.Vector3(
            (playerPos.x - bot.x) / flightT,
            0.5 * 17.5 * flightT - (1.55 - floorY) / flightT,
            (playerPos.z - bot.z) / flightT
          );
          spawnFrag(gOrigin, gVel, true);
          alertMessage = '¡CUIDADO — GRANADA ENEMIGA!';
          alertTimer = 1.8;
        }

        bot.attackCooldown -= dt;
        if (bot.muzzleFlashTimer > 0) {
          bot.muzzleFlashTimer -= dt;
          bot.built.muzzleFlash.visible = bot.muzzleFlashTimer > 0;
        }
        if (
          bot.reloadTimer <= 0 &&
          bot.attackCooldown <= 0 &&
          (targetIsBot || hp > 0) &&
          distTgt < 62
        ) {
          bot.attackCooldown = isBoss ? 0.65 : bot.isPvpBot ? 1.15 : bot.role === 'sniper' ? 2.2 : 1.35;
          bot.muzzleFlashTimer = 0.08;
          bot.built.muzzleFlash.visible = true;
          bot.ammoInMag -= 1;
          if (bot.ammoInMag <= 0) {
            bot.reloadTimer = 1.65;
          }

          const eyePos = _vTmp1.set(bot.x, 1.45, bot.z);
          const targetPt = _vTmp2.set(targetX, targetIsBot ? 1.25 : playerPos.y - 0.1, targetZ);
          const aimVec = _vTmp3.copy(targetPt).sub(eyePos).normalize();
          raycaster.set(eyePos, aimVec);
          const blockers = raycaster.intersectObjects(arena.shootableWorldMeshes, false);
          const blocked = blockers.length > 0 && blockers[0].distance < distTgt - 0.8;

          if (!blocked) {
            // Visible enemy tracer beam!
            spawnTracer(eyePos.clone().addScaledVector(aimVec, 0.8), targetPt.clone());

            if (targetIsBot) {
              if (Math.random() < 0.55) {
                targetIsBot.hp -= 24;
                targetIsBot.hitFlash = 0.14;
                if (targetIsBot.hp <= 0) {
                  targetIsBot.alive = false;
                  targetIsBot.deathTimer = 2.1;
                  targetIsBot.deathMaxTime = 2.1;
                  targetIsBot.deathStyle = 'backward';
                  pushKillFeed(`${bot.name} → ${targetIsBot.name}`);
                  rebuildShootableTargets();
                }
              }
            } else if (!isOnline && Math.random() < (isBoss ? 0.72 : bot.isPvpBot ? 0.44 : 0.48)) {
              const titanShield = progress.rpgClass === 'titan' && skillActiveLeft > 0 ? 0.5 : 1;
              const rawDmg = Math.round(
                (isBoss ? 14 : bot.isPvpBot ? 11 : 8) * (1 + round * 0.05) * titanShield
              );
              if (armor > 0) {
                const abs = Math.min(armor, Math.round(rawDmg * 0.75));
                armor = Math.max(0, armor - abs);
                hp = Math.max(0, hp - Math.max(1, rawDmg - abs));
              } else {
                hp = Math.max(0, hp - rawDmg);
              }
              damageFlash = 0.85;
              const angToBot = Math.atan2(bot.x - playerPos.x, bot.z - playerPos.z);
              damageAngleDeg = THREE.MathUtils.radToDeg(yaw - angToBot + Math.PI);
              audioSynth.playPlayerHit();
              if (hp <= 0) {
                streakKills = 0;
                if (arenaMode === 'pvp') {
                  offlineRespawnTimer = 3.0;
                  pushKillFeed(`${bot.name} → Tú`);
                  alertMessage = `¡ABATIDO POR ${bot.name}! REAPARECIENDO...`;
                  alertTimer = 2.8;
                } else {
                  waveStatus = 'gameover';
                }
              }
            }
          } else if (blockers[0].object.userData?.propId) {
            // Bots shooting destructible cover chip away at it!
            damageDestructible(blockers[0].object.userData.propId, 16, blockers[0].point, false);
          }
        }
      }

      // Offline Survival & Battle Royale End Conditions
      if (!isOnline && arenaMode === 'survival') {
        if (waveStatus === 'combat' && aliveBots === 0) {
          waveStatus = 'intermission';
          offlineIntermissionTimer = 4.2;
          onSaveRewardsRef.current(round, 85 + round * 15, 70 + round * 12);
          matchCredits += 85;
          hp = Math.min(rpgTotals.maxHp, hp + 25);
          alertMessage = `¡RONDA ${round} SUPERADA! +${85 + round * 15} CR`;
          alertTimer = 3.0;
        } else if (waveStatus === 'intermission') {
          offlineIntermissionTimer -= dt;
          if (offlineIntermissionTimer <= 0) {
            round += 1;
            spawnOfflineSurvivalWave(round);
          }
        }
      } else if (!isOnline && arenaMode === 'battle_royale' && waveStatus === 'combat') {
        if (aliveBots === 0 && hp > 0) {
          waveStatus = 'gameover';
          winnerName = progress.playerName;
          onSaveRewardsRef.current(round, 220, 180);
        }
      }

      if (waveStatus === 'gameover' && !rewardsFlushedForGameOver) {
        rewardsFlushedForGameOver = true;
        onSaveRewardsRef.current(
          round,
          Math.max(50, rewardsBankedCredits),
          Math.max(40, rewardsBankedXp)
        );
      }

      // Interpolate remote players + project HUD nameplates
      const projectedEntities: SurvivalHudState['projectedEntities'] = [];
      const w = container.clientWidth;
      const h = container.clientHeight;
      const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

      for (const rp of remotePlayers.values()) {
        if (!rp.data.alive) {
          if (rp.deathTimer > 0) {
            rp.deathTimer -= dt;
            animateEnemyDeath(rp.built, Math.min(1, (2.2 - rp.deathTimer) / 0.7), rp.deathStyle);
            if (rp.deathTimer <= 0) rp.built.root.visible = false;
          }
          continue;
        }
        const moveDist = rp.built.root.position.distanceTo(rp.targetPos);
        rp.built.root.position.lerp(rp.targetPos, Math.min(1, dt * 12));
        rp.built.root.rotation.y = rp.targetYaw + Math.PI;
        rp.built.bodyPivot.position.y = THREE.MathUtils.lerp(
          rp.built.bodyPivot.position.y,
          rp.data.crouching ? -0.42 : 0,
          dt * 10
        );
        if (moveDist > 0.03) {
          rp.walkPhase += dt * 10;
          const sw = Math.sin(rp.walkPhase) * 0.45;
          rp.built.leftLeg.rotation.x = sw;
          rp.built.rightLeg.rotation.x = -sw;
        }
        if (rp.hitFlash > 0) {
          rp.hitFlash -= dt;
          rp.built.hitMaterials.forEach((m) => m.emissive.setHex(0xffffff));
        } else {
          rp.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
        }

        const headWorld = rp.built.root.position.clone().add(new THREE.Vector3(0, 2.05, 0));
        const toRp = headWorld.clone().sub(camera.position);
        if (toRp.dot(camForward) > 0.1) {
          const proj = headWorld.project(camera);
          if (proj.z < 1) {
            projectedEntities.push({
              id: rp.id,
              name: rp.data.name,
              x: (proj.x * 0.5 + 0.5) * w,
              y: (-proj.y * 0.5 + 0.5) * h,
              hp: rp.data.hp,
              maxHp: rp.data.maxHp,
              armor: rp.data.armor,
              alive: rp.data.alive,
              isEnemy: isPvpLike,
            });
          }
        }
      }

      // Also project PvP bot nameplates when close & in front so they feel like real opponents
      if (isPvpLike) {
        for (const bot of bots.values()) {
          if (!bot.alive) continue;
          const headWorld = new THREE.Vector3(bot.x, 2.02, bot.z);
          const toBot = headWorld.clone().sub(camera.position);
          const d = toBot.length();
          if (d < 46 && toBot.dot(camForward) > 0.3) {
            const proj = headWorld.project(camera);
            if (proj.z < 1) {
              projectedEntities.push({
                id: bot.id,
                name: bot.name,
                x: (proj.x * 0.5 + 0.5) * w,
                y: (-proj.y * 0.5 + 0.5) * h,
                hp: bot.hp,
                maxHp: bot.maxHp,
                alive: true,
                isEnemy: true,
              });
            }
          }
        }
      }

      // Sync local entry in roster map & send WebSocket update (~20Hz)
      const meEntry = playersRosterMap.get(myPlayerId);
      if (meEntry) {
        meEntry.x = playerPos.x;
        meEntry.y = playerPos.y;
        meEntry.z = playerPos.z;
        meEntry.yaw = yaw;
        meEntry.crouching = isCrouching;
        meEntry.hp = Math.round(hp);
        meEntry.armor = Math.round(armor);
        meEntry.kills = kills;
        meEntry.score = score;
        meEntry.alive = hp > 0;
        meEntry.weaponId = weaponSlots[activeSlot];
      }

      netSyncAccum += dt;
      if (mpClient && netSyncAccum >= 0.05) {
        netSyncAccum = 0;
        mpClient.send({
          type: 'player_update',
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw,
          crouching: isCrouching,
          hp: Math.round(hp),
          armor: Math.round(armor),
          alive: hp > 0,
          weaponId: weaponSlots[activeSlot],
        });
      }

      // Push React HUD + Radar Blips snapshot ~20Hz
      hudAccum += dt;
      if (hudAccum >= 0.05) {
        hudAccum = 0;
        const stats = slotStats[activeSlot];
        const radarBlips: RadarBlip[] = [];
        for (const bot of bots.values()) {
          if (!bot.alive) continue;
          radarBlips.push({
            x: bot.x,
            z: bot.z,
            kind: bot.role.startsWith('boss_') ? 'boss' : 'enemy',
          });
        }
        for (const rp of remotePlayers.values()) {
          if (!rp.data.alive) continue;
          radarBlips.push({
            x: rp.built.root.position.x,
            z: rp.built.root.position.z,
            kind: isPvpLike ? 'enemy' : 'ally',
          });
        }
        for (const sup of supplyPickups) {
          if (sup.active) {
            radarBlips.push({ x: sup.x, z: sup.z, kind: 'loot' });
          }
        }

        const aliveHumanOpponents = Array.from(remotePlayers.values()).filter((rp) => rp.data.alive)
          .length;

        setHud({
          arenaMode,
          round,
          waveStatus,
          enemiesRemaining: aliveBots + (isPvpLike ? aliveHumanOpponents : 0),
          hp,
          maxHp: rpgTotals.maxHp,
          armor,
          maxArmor: rpgTotals.maxArmor,
          ammo: slotAmmo[activeSlot],
          maxAmmo: stats.magSize,
          isReloading,
          reloadProgress: Math.min(1, reloadElapsed / Math.max(0.1, stats.reloadTimeSec)),
          isAds,
          isSprinting,
          isCrouching,
          activeSlot,
          weaponName: WEAPONS[weaponSlots[activeSlot]].name,
          optic: stats.optic,
          kills,
          score,
          matchCredits,
          skillCooldownLeft,
          skillActiveLeft,
          damageFlash,
          hitMarkerType,
          targetLocked,
          alertMessage,
          activeBoss,
          roomCode: activeRoomCode,
          connected: isConnected,
          connectedPlayers: Array.from(playersRosterMap.values()),
          projectedEntities,
          zoneRadius,
          zonePhase,
          outsideZone,
          winnerName,
          killFeed: [...killFeed],
          playerX: playerPos.x,
          playerZ: playerPos.z,
          playerYaw: yaw,
          radarBlips,
          grenadeCount,
          streakKills,
          uavActiveLeft,
          airstrikeReady,
          crosshairSpread,
          damageAngleDeg,
          medalBanner,
        });
      }

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      mpClient?.disconnect();
      clearAllBots();
      for (const rp of remotePlayers.values()) {
        scene.remove(rp.built.root);
        rp.built.dispose();
      }
      remotePlayers.clear();
      for (const fg of frags) scene.remove(fg.mesh);
      for (const as of airstrikes) scene.remove(as.mesh);
      if (builtWeapon) builtWeapon.dispose();
      debrisSystem.dispose(scene);
      zoneWallGeo.dispose();
      zoneWallMat.dispose();
      zoneRingGeo.dispose();
      zoneRingMat.dispose();
      pickupGeo.dispose();
      Object.values(pickupMats).forEach((m) => m.dispose());
      arena.dispose();
      envTex.dispose();
      textures.dispose();
      tracerGeo.dispose();
      tracerMat.dispose();
      rocketGeo.dispose();
      rocketMat.dispose();
      fragGeo.dispose();
      fragFriendlyMat.dispose();
      fragEnemyMat.dispose();
      blastGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative w-full h-full bg-[#090b0f] overflow-hidden">
      <div ref={mountRef} className="w-full h-full touch-none" />
      <SurvivalHUD
        hud={hud}
        rpgClass={progress.rpgClass}
        primaryWeaponId={progress.primaryWeapon}
        secondaryWeaponId={progress.secondaryWeapon}
        isOnline={isOnline}
        hudLayout={progress.hudLayout}
        autoFire={progress.autoFire}
        onSaveHudSettings={(hudLayout, autoFire) =>
          onUpdateProgress({
            ...progressRef.current,
            hudLayout,
            autoFire,
          })
        }
        controlsRef={controlsRef}
        muted={muted}
        onToggleMute={onToggleMute}
        onExit={onExit}
      />
    </div>
  );
}
