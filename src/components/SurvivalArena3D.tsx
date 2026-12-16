import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { computeEffectiveRpgTotals, RPG_CLASSES } from '../data/rpg';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import { audioSynth } from '../engine/audioSynth';
import { buildEnemy3D, BuiltEnemy } from '../engine/enemyBuilder';
import { ArenaCollider, buildSurvivalArenaScene } from '../engine/levelBuilder';
import { createProceduralTextures } from '../engine/proceduralTextures';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { EnemyRole, PlayerProgress, WeaponId } from '../types/game';
import { MultiplayerClient, NetEnemy, NetPlayer, ServerEvent } from '../utils/multiplayerClient';
import { getShortWeaponName } from './MissionHUD';
import { SurvivalControlsHandle, SurvivalHUD, SurvivalHudState } from './SurvivalHUD';

interface SurvivalArena3DProps {
  progress: PlayerProgress;
  isOnline: boolean;
  roomCode?: string;
  createNewRoom?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onSaveRewards: (roundReached: number, creditsEarned: number, xpEarned: number) => void;
  onExit: () => void;
}

interface SurvivalEnemyEntity {
  id: string;
  role: EnemyRole;
  bossName?: string;
  built: BuiltEnemy;
  hp: number;
  maxHp: number;
  alive: boolean;
  x: number;
  z: number;
  attackCooldown: number;
  hitFlash: number;
  muzzleFlashTimer: number;
}

interface RemoteAllyEntity {
  id: string;
  data: NetPlayer;
  built: BuiltEnemy;
  targetPos: THREE.Vector3;
  targetYaw: number;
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
  [-16, -24],
  [16, -24],
  [-22, -4],
  [22, -4],
  [-18, 18],
  [18, 18],
  [0, -26],
  [0, 24],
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
  isOnline,
  roomCode,
  createNewRoom,
  muted,
  onToggleMute,
  onSaveRewards,
  onExit,
}: SurvivalArena3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<SurvivalControlsHandle | null>(null);
  const onSaveRewardsRef = useRef(onSaveRewards);
  onSaveRewardsRef.current = onSaveRewards;

  const rpgTotals = computeEffectiveRpgTotals(progress.rpgClass, progress.rpgUpgrades);
  const rpgClassSpec = RPG_CLASSES[progress.rpgClass];

  const [hud, setHud] = useState<SurvivalHudState>({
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
    alertMessage: isOnline ? 'CONECTANDO A SALA ONLINE...' : 'RONDA 1 — ¡SOBREVIVE!',
    activeBoss: null,
    roomCode: roomCode || null,
    connected: false,
    allies: [],
    projectedAllies: [],
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    renderer.shadowMap.enabled = !isCoarse;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      70,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      240
    );
    scene.add(camera);

    const textures = createProceduralTextures();
    const arena = buildSurvivalArenaScene(scene, textures, !isCoarse);

    // Weapon slots state
    const weaponSlots: Record<'primary' | 'secondary' | 'rpg', WeaponId> = {
      primary: progress.primaryWeapon,
      secondary: progress.secondaryWeapon,
      rpg: 'rpg7',
    };
    const slotStats = {
      primary: computeWeaponStats(weaponSlots.primary, progress.weaponConfigs[weaponSlots.primary]),
      secondary: computeWeaponStats(weaponSlots.secondary, progress.weaponConfigs[weaponSlots.secondary]),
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

    // Player movement & combat state
    const playerPos = new THREE.Vector3(0, 1.68, 16);
    let velocityY = 0;
    let yaw = 0;
    let pitch = 0;
    let recoilPitch = 0;
    let recoilYaw = 0;
    let weaponKickZ = 0;
    let walkPhase = 0;

    let hp = rpgTotals.maxHp;
    let armor = rpgTotals.maxArmor;
    let isAds = false;
    let isSprinting = false;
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
    let muzzleFlashTimer = 0;
    let alertMessage: string | null = isOnline ? 'CONECTANDO A SALA ONLINE...' : 'RONDA 1 — ¡SOBREVIVE!';
    let alertTimer = 2.6;
    let rewardsBankedCredits = 0;
    let rewardsBankedXp = 0;

    let round = 1;
    let waveStatus: 'combat' | 'intermission' | 'gameover' = 'combat';
    let offlineIntermissionTimer = 0;

    const enemies = new Map<string, SurvivalEnemyEntity>();
    const shootableEnemyMeshes: THREE.Object3D[] = [];
    const tracers: TracerBeam[] = [];
    const rockets: RocketProjectile[] = [];
    const explosions: ExplosionVfx[] = [];

    const tracerGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const rocketGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.42, 8);
    rocketGeo.rotateX(Math.PI / 2);
    const rocketMat = new THREE.MeshStandardMaterial({ color: 0x3f4d36, emissive: 0xd97706, emissiveIntensity: 0.7 });
    const blastGeo = new THREE.SphereGeometry(1, 16, 12);

    const rebuildEnemyShootables = () => {
      shootableEnemyMeshes.length = 0;
      for (const ent of enemies.values()) {
        if (!ent.alive) continue;
        ent.built.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.enemyId) {
            shootableEnemyMeshes.push(obj);
          }
        });
      }
    };

    const spawnEnemyMesh = (
      id: string,
      role: EnemyRole,
      x: number,
      z: number,
      hpVal: number,
      maxHpVal: number,
      bossName?: string
    ) => {
      const built = buildEnemy3D(id, role, textures, 'dockyard');
      built.root.position.set(x, 0, z);
      scene.add(built.root);
      enemies.set(id, {
        id,
        role,
        bossName,
        built,
        hp: hpVal,
        maxHp: maxHpVal,
        alive: true,
        x,
        z,
        attackCooldown: 1.0 + Math.random() * 1.4,
        hitFlash: 0,
        muzzleFlashTimer: 0,
      });
    };

    const clearAllEnemies = () => {
      for (const ent of enemies.values()) {
        scene.remove(ent.built.root);
        ent.built.dispose();
      }
      enemies.clear();
      shootableEnemyMeshes.length = 0;
    };

    const spawnOfflineWave = (waveRound: number) => {
      clearAllEnemies();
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
        spawnEnemyMesh(`off_${waveRound}_${i}`, role, ex, ez, maxHpVal, maxHpVal);
      }

      if (waveRound % 3 === 0) {
        const isTitan = waveRound >= 6;
        const bossHp = Math.round((isTitan ? 1250 : 800) * (1 + (waveRound - 3) * 0.18));
        spawnEnemyMesh(
          `off_${waveRound}_boss`,
          isTitan ? 'boss_titan' : 'boss_juggernaut',
          0,
          -24,
          bossHp,
          bossHp,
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
      rebuildEnemyShootables();
    };

    // Online multiplayer state
    const remoteAllies = new Map<string, RemoteAllyEntity>();
    let myPlayerId = '';
    let activeRoomCode: string | null = roomCode || null;
    let isConnected = false;
    const mpClient = isOnline ? new MultiplayerClient() : null;

    const createAllyEntity = (p: NetPlayer): RemoteAllyEntity => {
      const built = buildEnemy3D(p.id, 'assault', textures, 'citadel_rooftop');
      // Tint ally armor cyan/blue so friends are instantly distinguishable from hostiles
      built.hitMaterials.forEach((m) => {
        m.color.setHex(0x38bdf8);
      });
      built.root.position.set(p.x, 0, p.z);
      scene.add(built.root);
      return {
        id: p.id,
        data: p,
        built,
        targetPos: new THREE.Vector3(p.x, 0, p.z),
        targetYaw: p.yaw,
      };
    };

    const syncRemotePlayers = (list: NetPlayer[]) => {
      const seen = new Set<string>();
      for (const p of list) {
        if (p.id === myPlayerId) {
          // If server revived or healed us, apply upward/revive updates
          if (p.alive && hp <= 0) {
            hp = p.hp;
          } else if (p.hp > hp) {
            hp = p.hp;
          }
          if (p.armor > armor) {
            armor = p.armor;
          }
          continue;
        }
        seen.add(p.id);
        const existing = remoteAllies.get(p.id);
        if (existing) {
          existing.data = p;
          existing.targetPos.set(p.x, 0, p.z);
          existing.targetYaw = p.yaw;
          existing.built.root.visible = p.alive;
        } else {
          remoteAllies.set(p.id, createAllyEntity(p));
        }
      }
      for (const [id, ally] of remoteAllies.entries()) {
        if (!seen.has(id)) {
          scene.remove(ally.built.root);
          ally.built.dispose();
          remoteAllies.delete(id);
        }
      }
    };

    const syncServerEnemies = (list: NetEnemy[]) => {
      const incomingIds = new Set(list.map((e) => e.id));
      for (const [id, ent] of enemies.entries()) {
        if (!incomingIds.has(id)) {
          scene.remove(ent.built.root);
          ent.built.dispose();
          enemies.delete(id);
        }
      }
      for (const se of list) {
        const existing = enemies.get(se.id);
        if (existing) {
          existing.hp = se.hp;
          existing.alive = se.alive;
          existing.built.root.visible = se.alive;
        } else if (se.alive) {
          spawnEnemyMesh(se.id, se.role, se.x, se.z, se.hp, se.maxHp, se.bossName);
        }
      }
      rebuildEnemyShootables();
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
          syncRemotePlayers(evt.room.players);
          syncServerEnemies(evt.room.enemies);
          alertMessage = `SALA ${evt.room.code} CONECTADA · RONDA ${round}`;
          alertTimer = 2.8;
        } else if (evt.type === 'room_sync') {
          const prevRound = round;
          round = evt.room.round;
          waveStatus = evt.room.waveStatus;
          syncRemotePlayers(evt.room.players);
          syncServerEnemies(evt.room.enemies);
          if (round > prevRound) {
            onSaveRewardsRef.current(round, 90, 75);
            matchCredits += 90;
            alertMessage =
              round % 3 === 0 ? `¡RONDA ${round} — JEFE ACTIVO!` : `¡RONDA ${round} INICIADA!`;
            alertTimer = 3.0;
            if (round % 3 === 0) audioSynth.playBossAlert();
          } else if (waveStatus === 'intermission') {
            alertMessage = '¡RONDA DESPEJADA! REABASTECIENDO...';
            alertTimer = 2.5;
          }
        } else if (evt.type === 'player_moved') {
          const ally = remoteAllies.get(evt.playerId);
          if (ally) {
            ally.targetPos.set(evt.x, 0, evt.z);
            ally.targetYaw = evt.yaw;
            ally.data.hp = evt.hp;
            ally.data.armor = evt.armor;
            ally.data.alive = evt.alive;
            ally.built.root.visible = evt.alive;
          }
        } else if (evt.type === 'enemy_damaged') {
          const ent = enemies.get(evt.enemyId);
          if (ent) {
            ent.hp = evt.hp;
            ent.alive = evt.alive;
            ent.hitFlash = 0.14;
            if (!evt.alive) {
              ent.built.root.visible = false;
              rebuildEnemyShootables();
            }
          }
        } else if (evt.type === 'remote_shot' && evt.origin && evt.target) {
          const o = new THREE.Vector3(...evt.origin);
          const t = new THREE.Vector3(...evt.target);
          spawnTracer(o, t);
        } else if (evt.type === 'skill_triggered') {
          syncRemotePlayers(evt.players);
          audioSynth.playSkillSound();
          alertMessage = `${evt.playerName} activó habilidad de equipo`;
          alertTimer = 2.2;
        } else if (evt.type === 'error') {
          alertMessage = evt.message;
          alertTimer = 4.0;
        }
      });

      mpClient.connect(progress.serverUrl, {
        mode: 'survival',
        roomCode,
        createNew: createNewRoom,
        playerName: progress.playerName,
        rpgClass: progress.rpgClass,
        weaponId: progress.primaryWeapon,
        maxHp: rpgTotals.maxHp,
        maxArmor: rpgTotals.maxArmor,
      });
    } else {
      spawnOfflineWave(1);
    }

    // Visual VFX helpers
    const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3) => {
      const dist = Math.max(0.2, from.distanceTo(to));
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.scale.set(1, 1, dist);
      mesh.lookAt(to);
      scene.add(mesh);
      tracers.push({ mesh, life: 0.075 });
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

      for (const ent of enemies.values()) {
        if (!ent.alive) continue;
        const pos = new THREE.Vector3(ent.x, 1.0, ent.z);
        const d = pos.distanceTo(center);
        if (d <= radius) {
          const finalDmg = Math.round(damage * Math.max(0.45, 1 - d / radius));
          applyEnemyDamage(ent, finalDmg, false);
        }
      }
    };

    const applyEnemyDamage = (ent: SurvivalEnemyEntity, dmg: number, isHead: boolean) => {
      if (!ent.alive) return;
      ent.hitFlash = 0.14;
      hitMarkerTimer = 0.14;

      if (mpClient) {
        ent.hp = Math.max(0, ent.hp - dmg);
        mpClient.send({ type: 'enemy_hit', enemyId: ent.id, damage: dmg });
        if (ent.hp <= 0) {
          ent.alive = false;
          ent.built.root.visible = false;
          kills += 1;
          const pts = ent.role.startsWith('boss_') ? 1500 : 120;
          score += pts;
          matchCredits += ent.role.startsWith('boss_') ? 220 : 28;
          rewardsBankedCredits += ent.role.startsWith('boss_') ? 120 : 14;
          rewardsBankedXp += ent.role.startsWith('boss_') ? 160 : 18;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true);
          rebuildEnemyShootables();
        } else {
          hitMarkerType = isHead ? 'headshot' : 'normal';
          audioSynth.playHitConfirm(isHead);
        }
      } else {
        ent.hp = Math.max(0, ent.hp - dmg);
        if (ent.hp <= 0) {
          ent.alive = false;
          scene.remove(ent.built.root);
          ent.built.dispose();
          kills += 1;
          const pts = ent.role.startsWith('boss_') ? 1500 : 120;
          score += pts;
          matchCredits += ent.role.startsWith('boss_') ? 220 : 28;
          rewardsBankedCredits += ent.role.startsWith('boss_') ? 120 : 14;
          rewardsBankedXp += ent.role.startsWith('boss_') ? 160 : 18;
          hitMarkerType = 'kill';
          audioSynth.playHitConfirm(true);
          rebuildEnemyShootables();
        } else {
          hitMarkerType = isHead ? 'headshot' : 'normal';
          audioSynth.playHitConfirm(isHead);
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
      weaponKickZ = 0.055;
      recoilPitch += stats.recoilKick * 0.011;
      recoilYaw += (Math.random() - 0.5) * stats.recoilKick * 0.008;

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

      const spreadRad = THREE.MathUtils.degToRad(isAds ? stats.adsSpreadDeg : stats.spreadDeg);
      const targets = [...shootableEnemyMeshes, ...arena.shootableWorldMeshes];

      for (let p = 0; p < stats.pellets; p++) {
        const sx = (Math.random() - 0.5) * spreadRad;
        const sy = (Math.random() - 0.5) * spreadRad;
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
          const hitEnemyId = hit.object.userData?.enemyId as string | undefined;
          if (hitEnemyId) {
            const ent = enemies.get(hitEnemyId);
            if (ent && ent.alive) {
              const isHead = hit.object.userData?.hitZone === 'head';
              const finalDmg = Math.round(stats.damage * dmgMult * (isHead ? 1.85 : 1));
              applyEnemyDamage(ent, finalDmg, isHead);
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

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'KeyR' && !isReloading) {
        isReloading = true;
        reloadElapsed = 0;
        audioSynth.playReloadStart();
      } else if (e.code === 'Space' && playerPos.y <= 1.7) {
        velocityY = 5.4;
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
      },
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
          alertMessage = 'PULSO MÉDICO: +65 SALUD AL ESCUADRÓN';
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
          audioSynth.playReloadEnd();
          return true;
        }
        if (item === 'armor' && matchCredits >= 90) {
          matchCredits -= 90;
          armor = Math.min(rpgTotals.maxArmor, armor + 80);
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
        playerPos.set(0, 1.68, 16);
        slotAmmo.primary = slotStats.primary.magSize;
        slotAmmo.secondary = slotStats.secondary.magSize;
        slotAmmo.rpg = slotStats.rpg.magSize;
        if (mpClient) {
          mpClient.send({ type: 'restart_survival' });
        } else {
          round = 1;
          spawnOfflineWave(1);
        }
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

      // Movement
      if (hp > 0 && waveStatus !== 'gameover') {
        let forward = stickMove.y;
        let strafe = stickMove.x;
        if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;

        const sprinting = (isSprinting || keys.has('ShiftLeft')) && forward > 0.2;
        const mag = Math.hypot(forward, strafe);
        if (mag > 0.05) {
          const nf = forward / Math.max(1, mag);
          const ns = strafe / Math.max(1, mag);
          const speed = (sprinting ? 8.1 : 5.4) * rpgTotals.speedMult * (isAds ? 0.65 : 1);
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
          if (stepAccum > 0.42) {
            stepAccum = 0;
            audioSynth.playFootstep();
          }
        }

        // Jump physics
        if (playerPos.y > 1.68 || velocityY !== 0) {
          velocityY -= 16 * dt;
          playerPos.y += velocityY * dt;
          if (playerPos.y <= 1.68) {
            playerPos.y = 1.68;
            velocityY = 0;
          }
        }
      }

      // Camera & recoil
      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 10));
      recoilYaw = THREE.MathUtils.lerp(recoilYaw, 0, Math.min(1, dt * 10));
      weaponKickZ = THREE.MathUtils.lerp(weaponKickZ, 0, Math.min(1, dt * 14));

      const bobY = Math.sin(walkPhase) * 0.035;
      const bobX = Math.cos(walkPhase * 0.5) * 0.015;
      camera.position.set(playerPos.x, playerPos.y + bobY, playerPos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw + recoilYaw;
      camera.rotation.x = Math.max(-1.0, Math.min(1.0, pitch + recoilPitch));

      const targetFov = isAds ? slotStats[activeSlot].adsFov : 70;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 14));
        camera.updateProjectionMatrix();
      }

      if (builtWeapon) {
        const targetPos = isAds ? new THREE.Vector3(0, -0.155, -0.3) : new THREE.Vector3(0.22 + bobX, -0.22 - Math.abs(bobY) * 0.4, -0.42);
        builtWeapon.root.position.lerp(targetPos, Math.min(1, dt * 14));
        builtWeapon.root.position.z += weaponKickZ;
      }

      // Reload & firing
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
      } else if (isFiring && fireCooldown <= 0) {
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
          [...shootableEnemyMeshes, ...arena.shootableWorldMeshes],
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

      // Enemies AI: Chase player + fire periodically
      let activeBoss: SurvivalHudState['activeBoss'] = null;
      let aliveEnemies = 0;

      for (const ent of enemies.values()) {
        if (!ent.alive) continue;
        aliveEnemies += 1;

        const isBoss = ent.role === 'boss_juggernaut' || ent.role === 'boss_titan';
        if (isBoss) {
          activeBoss = {
            name: ent.bossName || 'JEFE TÁCTICO',
            title: ent.role === 'boss_titan' ? 'EXOTRAJE PESADO' : 'UNIDAD JUGGERNAUT',
            hp: ent.hp,
            maxHp: ent.maxHp,
            enraged: ent.hp < ent.maxHp * 0.5,
          };
          if (ent.built.bossRotor) {
            ent.built.bossRotor.rotation.z += dt * (ent.hp < ent.maxHp * 0.5 ? 24 : 13);
          }
        }

        if (ent.hitFlash > 0) {
          ent.hitFlash -= dt;
          ent.built.hitMaterials.forEach((m) => m.emissive.setHex(0xff5555));
        } else {
          ent.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
        }

        // Move toward player (or keep tactical range)
        const dx = playerPos.x - ent.x;
        const dz = playerPos.z - ent.z;
        const dist = Math.hypot(dx, dz) || 1;
        const minRange = ent.role === 'sniper' ? 14 : isBoss ? 8 : 5.5;
        const moveSpeed =
          (isBoss ? 2.6 : ent.role === 'heavy' ? 2.9 : 3.7) * (1 + Math.min(0.4, round * 0.03));

        if (dist > minRange && hp > 0) {
          const step = moveSpeed * dt;
          const res = resolveCylinderColliders(
            ent.x + (dx / dist) * step,
            ent.z + (dz / dist) * step,
            0.65,
            arena.colliders,
            arena.bounds
          );
          ent.x = res.x;
          ent.z = res.z;
          ent.built.root.position.set(ent.x, 0, ent.z);
        }

        // Face player
        ent.built.root.rotation.y = Math.atan2(dx, dz);

        // Fire at player if line-of-sight is reasonably open
        ent.attackCooldown -= dt;
        if (ent.muzzleFlashTimer > 0) {
          ent.muzzleFlashTimer -= dt;
          ent.built.muzzleFlash.visible = ent.muzzleFlashTimer > 0;
        }
        if (ent.attackCooldown <= 0 && hp > 0 && dist < 34) {
          ent.attackCooldown = isBoss ? 0.95 : ent.role === 'sniper' ? 2.4 : 1.55;
          ent.muzzleFlashTimer = 0.08;
          ent.built.muzzleFlash.visible = true;

          // Check LOS from enemy to player
          const eyePos = new THREE.Vector3(ent.x, 1.5, ent.z);
          const toPlayer = playerPos.clone().sub(eyePos);
          raycaster.set(eyePos, toPlayer.clone().normalize());
          const blockers = raycaster.intersectObjects(arena.shootableWorldMeshes, false);
          const blocked = blockers.length > 0 && blockers[0].distance < dist - 0.8;

          if (!blocked && Math.random() < (isBoss ? 0.72 : 0.48)) {
            const titanShield = progress.rpgClass === 'titan' && skillActiveLeft > 0 ? 0.5 : 1;
            const rawDmg = Math.round((isBoss ? 14 : 8) * (1 + round * 0.06) * titanShield);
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
              waveStatus = 'gameover';
            }
          }
        }
      }

      // Offline Wave Progression
      if (!mpClient && waveStatus === 'combat' && aliveEnemies === 0) {
        waveStatus = 'intermission';
        offlineIntermissionTimer = 4.2;
        onSaveRewardsRef.current(round, 85 + round * 15, 70 + round * 12);
        matchCredits += 85;
        hp = Math.min(rpgTotals.maxHp, hp + 25);
        alertMessage = `¡RONDA ${round} SUPERADA! +${85 + round * 15} CR`;
        alertTimer = 3.0;
      } else if (!mpClient && waveStatus === 'intermission') {
        offlineIntermissionTimer -= dt;
        if (offlineIntermissionTimer <= 0) {
          round += 1;
          spawnOfflineWave(round);
        }
      }

      if (waveStatus === 'gameover' && !rewardsFlushedForGameOver) {
        rewardsFlushedForGameOver = true;
        onSaveRewardsRef.current(round, Math.max(40, rewardsBankedCredits), Math.max(30, rewardsBankedXp));
      }

      // Interpolate remote allies + project HUD labels
      const projectedAllies: SurvivalHudState['projectedAllies'] = [];
      const w = container.clientWidth;
      const h = container.clientHeight;
      for (const ally of remoteAllies.values()) {
        ally.built.root.position.lerp(ally.targetPos, Math.min(1, dt * 12));
        ally.built.root.rotation.y = ally.targetYaw + Math.PI;
        const headWorld = ally.built.root.position.clone().add(new THREE.Vector3(0, 2.05, 0));
        const proj = headWorld.project(camera);
        if (proj.z < 1) {
          projectedAllies.push({
            id: ally.id,
            name: ally.data.name,
            x: (proj.x * 0.5 + 0.5) * w,
            y: (-proj.y * 0.5 + 0.5) * h,
            hp: ally.data.hp,
            maxHp: ally.data.maxHp,
            alive: ally.data.alive,
          });
        }
      }

      // Periodic WebSocket player state sync (~20Hz)
      netSyncAccum += dt;
      if (mpClient && netSyncAccum >= 0.05) {
        netSyncAccum = 0;
        mpClient.send({
          type: 'player_update',
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw,
          hp: Math.round(hp),
          armor: Math.round(armor),
          alive: hp > 0,
          weaponId: weaponSlots[activeSlot],
        });
      }

      // Push React HUD snapshot ~20Hz
      hudAccum += dt;
      if (hudAccum >= 0.05) {
        hudAccum = 0;
        const stats = slotStats[activeSlot];
        setHud({
          round,
          waveStatus,
          enemiesRemaining: aliveEnemies,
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
          alertMessage,
          activeBoss,
          roomCode: activeRoomCode,
          connected: isConnected,
          allies: Array.from(remoteAllies.values()).map((a) => a.data),
          projectedAllies,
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
      clearAllEnemies();
      for (const ally of remoteAllies.values()) {
        scene.remove(ally.built.root);
        ally.built.dispose();
      }
      remoteAllies.clear();
      if (builtWeapon) builtWeapon.dispose();
      arena.dispose();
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
        controlsRef={controlsRef}
        muted={muted}
        onToggleMute={onToggleMute}
        onExit={onExit}
      />
    </div>
  );
}
