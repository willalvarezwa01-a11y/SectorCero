import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { computeEffectiveRpgTotals, RPG_CLASSES } from '../data/rpg';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import { audioSynth } from '../engine/audioSynth';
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
}

interface RemotePlayerEntity {
  id: string;
  data: NetPlayer;
  built: BuiltEnemy;
  targetPos: THREE.Vector3;
  targetYaw: number;
  walkPhase: number;
  hitFlash: number;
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

interface ExplosionVfx {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
}

const ARENA_SPAWN_RING: [number, number][] = [
  [-26, -58],
  [48, -54],
  [-62, -4],
  [62, -4],
  [-42, 46],
  [48, 48],
  [0, -64],
  [0, 62],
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
  { kind: 'medkit', x: 24, z: 22 },
  { kind: 'armor', x: -24, z: 22 },
  { kind: 'ammo', x: 0, z: -38 },
  { kind: 'medkit', x: 46, z: -10 },
  { kind: 'armor', x: -46, z: 0 },
  { kind: 'ammo', x: 38, z: -42 },
  { kind: 'medkit', x: -42, z: -42 },
  { kind: 'armor', x: 38, z: 42 },
  { kind: 'ammo', x: -12, z: 46 },
];

function resolveCylinderColliders(
  nx: number,
  nz: number,
  radius: number,
  colliders: ArenaCollider[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number } {
  let x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, nx));
  let z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, nz));

  for (const c of colliders) {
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
    zoneRadius: 74,
    zonePhase: 1,
    outsideZone: false,
    winnerName: null,
    killFeed: [],
    playerX: 0,
    playerZ: 16,
    playerYaw: 0,
    radarBlips: [],
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    const renderer = createStudioRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl && !isCoarse;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = applyStudioEnvironment(renderer, scene);
    const camera = new THREE.PerspectiveCamera(
      72,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      540
    );
    scene.add(camera);

    const textures = createProceduralTextures();
    const arena = buildSurvivalArenaScene(scene, textures, !isSoftwareGl && !isCoarse);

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
    let eyeHeightCurrent = 1.68;
    let jumpHeightOffset = 0;
    let velocityY = 0;
    let yaw = arenaMode === 'survival' ? 0 : Math.atan2(initialSpawn[0], initialSpawn[1]);
    let pitch = 0;
    let recoilPitch = 0;
    let recoilYaw = 0;
    let weaponKickZ = 0;
    let walkPhase = 0;
    let slideTimer = 0;
    let slideDirX = 0;
    let slideDirZ = 0;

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
    let hitMarkerType: 'none' | 'normal' | 'headshot' | 'kill' = 'none';
    let hitMarkerTimer = 0;
    let targetLocked = false;
    let muzzleFlashTimer = 0;
    let alertMessage: string | null = initialBanner;
    let alertTimer = 3.0;
    let rewardsBankedCredits = 0;
    let rewardsBankedXp = 0;
    let offlineRespawnTimer = 0;

    let round = 1;
    let waveStatus: 'combat' | 'intermission' | 'gameover' = 'combat';
    let offlineIntermissionTimer = 0;
    let zoneRadius = 74;
    let zonePhase = 1;
    let offlineZoneShrinkTimer = 18;
    let offlineStormTick = 0;
    let winnerName: string | null = null;
    const killFeed: string[] = [];

    const pushKillFeed = (line: string) => {
      killFeed.unshift(line);
      if (killFeed.length > 4) killFeed.length = 4;
    };

    const bots = new Map<string, ArenaBotEntity>();
    const remotePlayers = new Map<string, RemotePlayerEntity>();
    const playersRosterMap = new Map<string, NetPlayer>();
    const shootableTargetMeshes: THREE.Object3D[] = [];
    const tracers: TracerBeam[] = [];
    const rockets: RocketProjectile[] = [];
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
          existing.data = p;
          existing.targetPos.set(p.x, 0, p.z);
          existing.targetYaw = p.yaw;
          existing.built.root.visible = p.alive;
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
            rp.targetPos.set(evt.x, 0, evt.z);
            rp.targetYaw = evt.yaw;
            rp.data.crouching = evt.crouching;
            rp.data.hp = evt.hp;
            rp.data.armor = evt.armor;
            rp.data.alive = evt.alive;
            rp.built.root.visible = evt.alive;
          }
        } else if (evt.type === 'ar_damage_event') {
          syncRemotePlayers(evt.players);
          if (evt.winnerName !== undefined) winnerName = evt.winnerName;
          if (evt.waveStatus) waveStatus = evt.waveStatus;

          if (evt.targetId === myPlayerId) {
            damageFlash = 0.92;
            audioSynth.playPlayerHit();
            if (evt.eliminated) {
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
              audioSynth.playHitConfirm(true, true);
              alertMessage = `¡BAJA CONFIRMADA: ${evt.targetName}!`;
              alertTimer = 2.0;
            }
          }
        } else if (evt.type === 'enemy_damaged') {
          const ent = bots.get(evt.enemyId);
          if (ent) {
            ent.hp = evt.hp;
            ent.alive = evt.alive;
            ent.hitFlash = 0.14;
            if (!evt.alive) {
              ent.built.root.visible = false;
              rebuildShootableTargets();
            }
          }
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

    const applyBotDamage = (bot: ArenaBotEntity, dmg: number, isHead: boolean) => {
      if (!bot.alive) return;
      bot.hitFlash = 0.14;
      hitMarkerTimer = 0.15;

      if (mpClient && arenaMode === 'survival') {
        bot.hp = Math.max(0, bot.hp - dmg);
        mpClient.send({ type: 'enemy_hit', enemyId: bot.id, damage: dmg });
        if (bot.hp <= 0) {
          bot.alive = false;
          bot.built.root.visible = false;
          kills += 1;
          score += bot.role.startsWith('boss_') ? 1500 : 120;
          matchCredits += bot.role.startsWith('boss_') ? 220 : 28;
          rewardsBankedCredits += bot.role.startsWith('boss_') ? 120 : 14;
          rewardsBankedXp += bot.role.startsWith('boss_') ? 160 : 18;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true, true);
          pushKillFeed(`Tú → ${bot.name}`);
          rebuildShootableTargets();
        } else {
          hitMarkerType = isHead ? 'headshot' : 'normal';
          audioSynth.playHitConfirm(isHead, false);
        }
      } else {
        bot.hp = Math.max(0, bot.hp - dmg);
        if (bot.hp <= 0) {
          bot.alive = false;
          if (arenaMode === 'pvp') {
            bot.built.root.visible = false;
            bot.respawnTimer = 3.2;
          } else {
            scene.remove(bot.built.root);
            bot.built.dispose();
          }
          kills += 1;
          const pts = bot.role.startsWith('boss_') ? 1500 : bot.isPvpBot ? 250 : 120;
          score += pts;
          matchCredits += bot.role.startsWith('boss_') ? 220 : 45;
          rewardsBankedCredits += bot.role.startsWith('boss_') ? 120 : 24;
          rewardsBankedXp += bot.role.startsWith('boss_') ? 160 : 30;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true, true);
          pushKillFeed(`Tú → ${bot.name}`);
          rebuildShootableTargets();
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
        const pos = new THREE.Vector3(bot.x, 1.0, bot.z);
        const d = pos.distanceTo(center);
        if (d <= radius) {
          const finalDmg = Math.round(damage * Math.max(0.45, 1 - d / radius));
          applyBotDamage(bot, finalDmg, false);
        }
      }

      if (mpClient && isPvpLike) {
        for (const rp of remotePlayers.values()) {
          if (!rp.data.alive) continue;
          const d = rp.built.root.position.clone().setY(1.0).distanceTo(center);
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
      weaponKickZ = 0.05;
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
          velocity: dir.multiplyScalar(36),
          damage: Math.round(stats.damage * rpgTotals.explosiveMult),
          blastRadius: stats.blastRadius || 6.2,
          life: 3.0,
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
        const jitterScale = p === 0 && isAds ? 0.35 : 1;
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
          const isHead = hit.object.userData?.hitbox === 'head';

          if (hitRemoteId && isPvpLike && mpClient) {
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
          spawnTracer(muzzleWorld, camera.position.clone().add(rayDir.multiplyScalar(60)));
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

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR' && !isReloading) {
        isReloading = true;
        reloadElapsed = 0;
        audioSynth.playReloadStart();
      } else if (e.code === 'Space') {
        triggerJump();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        toggleCrouch();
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
      lookPointerId = e.pointerId;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (lookPointerId !== e.pointerId) return;
      applyLookDelta(e.clientX - lookLastX, e.clientY - lookLastY);
      lookLastX = e.clientX;
      lookLastY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (lookPointerId === e.pointerId) lookPointerId = null;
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
      switchSlot: (slot) => {
        if (slot === activeSlot) return;
        activeSlot = slot;
        isReloading = false;
        isAds = false;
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
          isReloading = false;
          skillActiveLeft = 6.0;
          alertMessage = 'SOBRECARGA HEAT + MUNICIÓN LISTA';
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
        return false;
      },
      restartMatch: () => {
        hp = rpgTotals.maxHp;
        armor = rpgTotals.maxArmor;
        kills = 0;
        score = 0;
        matchCredits = 180;
        waveStatus = 'combat';
        winnerName = null;
        zoneRadius = 74;
        zonePhase = 1;
        offlineZoneShrinkTimer = 18;
        killFeed.length = 0;
        const sp =
          arenaMode === 'survival'
            ? ([0, 16] as [number, number])
            : ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
        playerPos.set(sp[0], 1.68, sp[1]);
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
          hp = rpgTotals.maxHp;
          armor = rpgTotals.maxArmor;
          alertMessage = '¡REAPARICIÓN EN COMBATE!';
          alertTimer = 1.8;
        }
      }

      // Movement + Slide + Jump + Crouch
      if (hp > 0 && waveStatus !== 'gameover') {
        let forward = stickMove.y;
        let strafe = stickMove.x;
        if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;

        const sprinting = (isSprinting || keys.has('ShiftLeft')) && forward > 0.2 && !isCrouching;
        if (slideTimer > 0) {
          slideTimer -= dt;
          const res = resolveCylinderColliders(
            playerPos.x + slideDirX * 11.2 * dt,
            playerPos.z + slideDirZ * 11.2 * dt,
            0.55,
            arena.colliders,
            arena.bounds
          );
          playerPos.x = res.x;
          playerPos.z = res.z;
        } else {
          const mag = Math.hypot(forward, strafe);
          if (mag > 0.05) {
            const nf = forward / Math.max(1, mag);
            const ns = strafe / Math.max(1, mag);
            const speed =
              (sprinting ? 8.4 : isCrouching ? 3.8 : 5.6) *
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
              arena.bounds
            );
            playerPos.x = resolved.x;
            playerPos.z = resolved.z;

            walkPhase += dt * (sprinting ? 14 : 9.5);
            stepAccum += dt * (sprinting ? 1.5 : 1.0);
            if (stepAccum > 0.42 && jumpHeightOffset < 0.05) {
              stepAccum = 0;
              audioSynth.playFootstep();
            }
          }
        }

        // Jump physics
        if (jumpHeightOffset > 0 || velocityY !== 0) {
          velocityY -= 16 * dt;
          jumpHeightOffset += velocityY * dt;
          if (jumpHeightOffset <= 0) {
            jumpHeightOffset = 0;
            velocityY = 0;
          }
        }
      }

      const targetStandY = isCrouching ? 1.12 : 1.68;
      eyeHeightCurrent = THREE.MathUtils.lerp(eyeHeightCurrent, targetStandY, Math.min(1, dt * 12));
      playerPos.y = eyeHeightCurrent + jumpHeightOffset;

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
            isReloading = false;
            alertMessage = 'MUNICIÓN RECARGADA AL 100%';
          }
          alertTimer = 1.6;
        }
      }

      // Battle Royale Storm Logic (offline shrinks here; online comes from server)
      const distFromCenter = Math.hypot(playerPos.x, playerPos.z);
      const outsideZone = arenaMode === 'battle_royale' && distFromCenter > zoneRadius;
      if (!isOnline && arenaMode === 'battle_royale' && waveStatus === 'combat') {
        offlineZoneShrinkTimer -= dt;
        if (offlineZoneShrinkTimer <= 0 && zoneRadius > 10) {
          zoneRadius = Math.max(10, zoneRadius - 12);
          zonePhase += 1;
          offlineZoneShrinkTimer = 18;
          alertMessage = `¡ZONA SEGURA REDUCIDA A ${zoneRadius}m!`;
          alertTimer = 2.6;
        }
        if (outsideZone && hp > 0) {
          offlineStormTick += dt;
          if (offlineStormTick >= 0.8) {
            offlineStormTick = 0;
            hp = Math.max(0, hp - 5);
            damageFlash = 0.6;
            audioSynth.playPlayerHit();
            if (hp <= 0) waveStatus = 'gameover';
          }
        }
      }

      // Camera & recoil
      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 11));
      recoilYaw = THREE.MathUtils.lerp(recoilYaw, 0, Math.min(1, dt * 11));
      weaponKickZ = THREE.MathUtils.lerp(weaponKickZ, 0, Math.min(1, dt * 14));

      const bobY = jumpHeightOffset > 0.05 ? 0 : Math.sin(walkPhase) * 0.03;
      const bobX = jumpHeightOffset > 0.05 ? 0 : Math.cos(walkPhase * 0.5) * 0.014;
      camera.position.set(playerPos.x, playerPos.y + bobY, playerPos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw + recoilYaw;
      camera.rotation.x = Math.max(-1.0, Math.min(1.0, pitch + recoilPitch));

      const targetFov = isAds ? slotStats[activeSlot].adsFov : 72;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 14));
        camera.updateProjectionMatrix();
      }

      if (builtWeapon) {
        const targetPos = isAds
          ? new THREE.Vector3(0, -0.155, -0.3)
          : new THREE.Vector3(0.22 + bobX, -0.22 - Math.abs(bobY) * 0.4, -0.42);
        builtWeapon.root.position.lerp(targetPos, Math.min(1, dt * 14));
        builtWeapon.root.position.z += weaponKickZ;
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

      // Tracers & Explosions cleanup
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

      // Bots AI (Survival waves OR PvP/BR tactical bots)
      let activeBoss: SurvivalHudState['activeBoss'] = null;
      let aliveBots = 0;

      for (const bot of bots.values()) {
        if (!bot.alive) {
          if (bot.isPvpBot && arenaMode === 'pvp' && bot.respawnTimer > 0) {
            bot.respawnTimer -= dt;
            if (bot.respawnTimer <= 0) {
              const sp = ARENA_SPAWN_RING[Math.floor(Math.random() * ARENA_SPAWN_RING.length)];
              bot.x = sp[0];
              bot.z = sp[1];
              bot.hp = bot.maxHp;
              bot.alive = true;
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

        // PvP / BR Bots patrol tactical waypoints + duel player/each other; Survival bots chase player
        let targetX = playerPos.x;
        let targetZ = playerPos.z;
        let targetIsBot: ArenaBotEntity | null = null;

        if (bot.isPvpBot) {
          // Battle Royale bots fight nearest rival (player or another bot!)
          if (arenaMode === 'battle_royale') {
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

          // Move toward waypoint (stay inside safe zone in BR)
          const gx = bot.waypointX - bot.x;
          const gz = bot.waypointZ - bot.z;
          const gDist = Math.hypot(gx, gz);
          if (gDist < 1.2 || Math.hypot(bot.x, bot.z) > zoneRadius - 2) {
            const safeLim = Math.max(5, zoneRadius - 4);
            const ang = Math.random() * Math.PI * 2;
            const r = Math.random() * safeLim;
            bot.waypointX = Math.cos(ang) * r;
            bot.waypointZ = Math.sin(ang) * r;
            bot.crouching = Math.random() < 0.25;
          } else {
            const step = 4.1 * dt;
            const res = resolveCylinderColliders(
              bot.x + (gx / gDist) * step,
              bot.z + (gz / gDist) * step,
              0.6,
              arena.colliders,
              arena.bounds
            );
            bot.x = res.x;
            bot.z = res.z;
            bot.walkPhase += dt * 9.5;
            const swing = Math.sin(bot.walkPhase) * 0.48;
            bot.built.leftLeg.rotation.x = swing;
            bot.built.rightLeg.rotation.x = -swing;
          }
          bot.built.bodyPivot.position.y = THREE.MathUtils.lerp(
            bot.built.bodyPivot.position.y,
            bot.crouching ? -0.42 : 0,
            dt * 8
          );
          bot.built.root.position.set(bot.x, 0, bot.z);
        } else {
          const dx = playerPos.x - bot.x;
          const dz = playerPos.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          const minRange = bot.role === 'sniper' ? 14 : isBoss ? 8 : 5.5;
          const moveSpeed =
            (isBoss ? 2.6 : bot.role === 'heavy' ? 2.9 : 3.7) * (1 + Math.min(0.4, round * 0.03));

          if (dist > minRange && hp > 0) {
            const step = moveSpeed * dt;
            const res = resolveCylinderColliders(
              bot.x + (dx / dist) * step,
              bot.z + (dz / dist) * step,
              0.65,
              arena.colliders,
              arena.bounds
            );
            bot.x = res.x;
            bot.z = res.z;
            bot.walkPhase += dt * 9;
            const swing = Math.sin(bot.walkPhase) * 0.42;
            bot.built.leftLeg.rotation.x = swing;
            bot.built.rightLeg.rotation.x = -swing;
            bot.built.root.position.set(bot.x, 0, bot.z);
          }
        }

        const dx = targetX - bot.x;
        const dz = targetZ - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        bot.built.root.rotation.y = Math.atan2(dx, dz);

        bot.attackCooldown -= dt;
        if (bot.muzzleFlashTimer > 0) {
          bot.muzzleFlashTimer -= dt;
          bot.built.muzzleFlash.visible = bot.muzzleFlashTimer > 0;
        }
        if (bot.attackCooldown <= 0 && (targetIsBot || hp > 0) && dist < 56) {
          bot.attackCooldown = isBoss ? 0.95 : bot.isPvpBot ? 1.35 : bot.role === 'sniper' ? 2.4 : 1.55;
          bot.muzzleFlashTimer = 0.08;
          bot.built.muzzleFlash.visible = true;

          const eyePos = new THREE.Vector3(bot.x, 1.45, bot.z);
          const aimVec = new THREE.Vector3(targetX, targetIsBot ? 1.25 : playerPos.y - 0.1, targetZ).sub(
            eyePos
          );
          raycaster.set(eyePos, aimVec.clone().normalize());
          const blockers = raycaster.intersectObjects(arena.shootableWorldMeshes, false);
          const blocked = blockers.length > 0 && blockers[0].distance < dist - 0.8;

          if (!blocked) {
            if (targetIsBot) {
              if (Math.random() < 0.55) {
                targetIsBot.hp -= 24;
                targetIsBot.hitFlash = 0.14;
                if (targetIsBot.hp <= 0) {
                  targetIsBot.alive = false;
                  scene.remove(targetIsBot.built.root);
                  targetIsBot.built.dispose();
                  pushKillFeed(`${bot.name} → ${targetIsBot.name}`);
                  rebuildShootableTargets();
                }
              }
            } else if (!isOnline && Math.random() < (isBoss ? 0.72 : bot.isPvpBot ? 0.42 : 0.48)) {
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
              audioSynth.playPlayerHit();
              if (hp <= 0) {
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
      mpClient?.disconnect();
      clearAllBots();
      for (const rp of remotePlayers.values()) {
        scene.remove(rp.built.root);
        rp.built.dispose();
      }
      remotePlayers.clear();
      if (builtWeapon) builtWeapon.dispose();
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
