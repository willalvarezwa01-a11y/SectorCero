import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import { audioSynth } from '../engine/audioSynth';
import {
  animateEnemyDeath,
  applyWeaponViewmodelMotion,
  DeathStyle,
  DebrisSystem,
  DestructibleProp,
} from '../engine/combatFx';
import { buildEnemy3D, BuiltEnemy } from '../engine/enemyBuilder';
import { BarrelInstance, buildLevel3D, BuiltLevel } from '../engine/levelBuilder';
import { createProceduralTextures, ProceduralTextureCache } from '../engine/proceduralTextures';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { applyStudioEnvironment, createStudioRenderer, detectSoftwareWebGL, scheduleAfterDraw } from '../engine/webglSetup';
import {
  ComputedWeaponStats,
  EnemyRole,
  HudSnapshot,
  MissionDef,
  WeaponCustomization,
  WeaponId,
} from '../types/game';

export interface FloatingDamageEvent {
  id: number;
  x: number;
  y: number;
  amount: number;
  headshot: boolean;
}

export interface GameEngineHandle {
  setFiring: (firing: boolean) => void;
  toggleAds: (force?: boolean) => void;
  toggleCover: (force?: boolean) => void;
  triggerReload: () => void;
  switchWeaponSlot: (slot: 'primary' | 'secondary') => void;
  nudgeAim: (dx: number, dy: number) => void;
}

interface GameViewport3DProps {
  mission: MissionDef;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  weaponConfigs: Record<WeaponId, WeaponCustomization>;
  paused: boolean;
  onHudUpdate: (hud: HudSnapshot) => void;
  onFloatingDamage: (evt: FloatingDamageEvent) => void;
  onMissionComplete: (stats: {
    score: number;
    kills: number;
    headshots: number;
    accuracy: number;
  }) => void;
  onMissionFailed: (stats: { score: number; kills: number }) => void;
}

interface ActiveEnemy {
  id: string;
  role: EnemyRole;
  rig: BuiltEnemy;
  basePos: THREE.Vector3;
  peekOffset: THREE.Vector3;
  hp: number;
  maxHp: number;
  armorFactor: number;
  alive: boolean;
  deathProgress: number;
  deathStyle: DeathStyle;
  deathDirX: number;
  deathDirZ: number;
  coverBroken: boolean;
  strafePhase: number;
  spawnDelay: number;
  spawned: boolean;
  peekState: 'cover' | 'peeking' | 'telegraph';
  stateTimer: number;
  hitFlashTimer: number;
  muzzleFlashTimer: number;
  lastPos: THREE.Vector3;
  isBoss: boolean;
  bossName?: string;
  bossTitle?: string;
  enraged: boolean;
  burstLeft: number;
  burstCooldown: number;
}

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleDecay: boolean;
  baseScale?: number;
}

interface ExplosionFlash {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  life: number;
  maxLife: number;
}

// Module-scope reusable math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _raycaster = new THREE.Raycaster();
const _ndcCenter = new THREE.Vector2(0, 0);

const BASE_FOV = 68;

export const GameViewport3D = forwardRef<GameEngineHandle, GameViewport3DProps>(function GameViewport3D(
  {
    mission,
    primaryWeapon,
    secondaryWeapon,
    weaponConfigs,
    paused,
    onHudUpdate,
    onFloatingDamage,
    onMissionComplete,
    onMissionFailed,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);

  const callbacksRef = useRef({
    onHudUpdate,
    onFloatingDamage,
    onMissionComplete,
    onMissionFailed,
  });
  callbacksRef.current = {
    onHudUpdate,
    onFloatingDamage,
    onMissionComplete,
    onMissionFailed,
  };

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const stateRef = useRef({
    hp: 100,
    maxHp: 100,
    armor: 60,
    maxArmor: 60,
    activeSlot: 'primary' as 'primary' | 'secondary',
    ammo: { primary: 30, secondary: 15 },
    isReloading: false,
    reloadTimer: 0,
    isFiring: false,
    semiShotConsumed: false,
    fireCooldown: 0,
    isAds: false,
    adsAmount: 0,
    isCovering: false,
    coverAmount: 0,
    sectorIndex: 0,
    isMoving: false,
    transitProgress: 0,
    transitCurve: null as THREE.CatmullRomCurve3 | null,
    transitFromYaw: 0,
    transitFromPitch: 0,
    transitToYaw: 0,
    transitToPitch: 0,
    stepAccumulator: 0,
    sectorClearPause: 0,
    baseYaw: 0,
    basePitch: 0,
    aimYawOffset: 0,
    aimPitchOffset: 0,
    targetYawOffset: 0,
    targetPitchOffset: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    gunKickZ: 0,
    boltKick: 0,
    muzzleFlashLife: 0,
    shakeIntensity: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    headshots: 0,
    kills: 0,
    shotsFired: 0,
    shotsHit: 0,
    alertMessage: null as string | null,
    alertTimer: 0,
    damageFlash: 0,
    hitMarkerType: 'none' as 'none' | 'normal' | 'headshot' | 'kill',
    hitMarkerTimer: 0,
    inspectTimer: 0,
    finished: false,
    nextDmgId: 1,
  });

  const touchDragRef = useRef({
    activePointerId: null as number | null,
    lastX: 0,
    lastY: 0,
    startX: 0,
    startY: 0,
    startTime: 0,
    movedDist: 0,
  });

  const slotStatsRef = useRef<{
    primary: { id: WeaponId; stats: ComputedWeaponStats };
    secondary: { id: WeaponId; stats: ComputedWeaponStats };
  }>({
    primary: { id: primaryWeapon, stats: computeWeaponStats(primaryWeapon, weaponConfigs[primaryWeapon]) },
    secondary: { id: secondaryWeapon, stats: computeWeaponStats(secondaryWeapon, weaponConfigs[secondaryWeapon]) },
  });

  const rebuildWeaponSlotRef = useRef<((slot: 'primary' | 'secondary') => void) | null>(null);

  useImperativeHandle(ref, () => ({
    setFiring: (firing: boolean) => {
      stateRef.current.isFiring = firing;
      if (!firing) stateRef.current.semiShotConsumed = false;
    },
    toggleAds: (force?: boolean) => {
      const s = stateRef.current;
      s.isAds = force !== undefined ? force : !s.isAds;
      if (s.isAds) s.isCovering = false; // Pop up from cover when aiming!
    },
    toggleCover: (force?: boolean) => {
      const s = stateRef.current;
      if (s.isMoving) return;
      s.isCovering = force !== undefined ? force : !s.isCovering;
      if (s.isCovering) s.isAds = false;
    },
    triggerReload: () => {
      const s = stateRef.current;
      const curSlot = slotStatsRef.current[s.activeSlot];
      if (s.isReloading || s.ammo[s.activeSlot] >= curSlot.stats.magSize) return;
      s.isReloading = true;
      s.reloadTimer = curSlot.stats.reloadTimeSec;
      s.isAds = false;
      audioSynth.playReload();
    },
    switchWeaponSlot: (slot: 'primary' | 'secondary') => {
      const s = stateRef.current;
      if (s.activeSlot === slot) return;
      s.activeSlot = slot;
      s.isReloading = false;
      s.reloadTimer = 0;
      s.isAds = false;
      rebuildWeaponSlotRef.current?.(slot);
    },
    nudgeAim: (dx: number, dy: number) => {
      const s = stateRef.current;
      const sector = mission.sectors[s.sectorIndex];
      if (!sector || s.isMoving) return;
      const sens = s.isAds ? 0.0016 : 0.0028;
      s.targetYawOffset -= dx * sens;
      s.targetPitchOffset -= dy * sens;
      const minY = THREE.MathUtils.degToRad(sector.yawRangeDeg[0]);
      const maxY = THREE.MathUtils.degToRad(sector.yawRangeDeg[1]);
      const minP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[0]);
      const maxP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[1]);
      s.targetYawOffset = THREE.MathUtils.clamp(s.targetYawOffset, minY, maxY);
      s.targetPitchOffset = THREE.MathUtils.clamp(s.targetPitchOffset, minP, maxP);
    },
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const s = stateRef.current;
    s.ammo.primary = slotStatsRef.current.primary.stats.magSize;
    s.ammo.secondary = slotStatsRef.current.secondary.stats.magSize;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      BASE_FOV,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.04,
      680
    );
    scene.add(camera);

    const textures: ProceduralTextureCache = createProceduralTextures(
      renderer.capabilities.getMaxAnisotropy()
    );

    const builtLevel: BuiltLevel = buildLevel3D(mission, scene, textures, !isSoftwareGl);
    scene.add(builtLevel.root);
    const debrisSystem = new DebrisSystem();

    // Atmospheric Dust / Ember Motes
    const moteCount = 160;
    const moteGeo = new THREE.BufferGeometry();
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 36;
      motePos[i * 3 + 1] = 0.5 + Math.random() * 8;
      motePos[i * 3 + 2] = 24 - Math.random() * 76;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteColor =
      mission.theme === 'refinery'
        ? 0xfb923c
        : mission.theme === 'desert_compound'
        ? 0xfde68a
        : mission.theme === 'citadel_rooftop'
        ? 0xbae6fd
        : mission.theme === 'night_suburb'
        ? 0x93c5fd
        : mission.theme === 'alpine_bunker'
        ? 0xffffff
        : 0xffedd5;
    const moteMat = new THREE.PointsMaterial({
      color: moteColor,
      size: mission.theme === 'alpine_bunker' ? 0.13 : mission.theme === 'refinery' ? 0.11 : 0.08,
      transparent: true,
      opacity: mission.theme === 'alpine_bunker' ? 0.78 : 0.55,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    scene.add(motePoints);

    // Viewmodel Anchor attached to Camera
    const weaponMount = new THREE.Group();
    camera.add(weaponMount);

    // Muzzle flash Light + Star Mesh
    const muzzleLight = new THREE.PointLight(0xffb84d, 0, 7, 2);
    weaponMount.add(muzzleLight);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const flashGeo = new THREE.OctahedronGeometry(0.065, 0);
    const flashMesh = new THREE.Mesh(flashGeo, flashMat);
    flashMesh.visible = false;
    weaponMount.add(flashMesh);

    let activeWeaponMesh: BuiltWeapon | null = null;
    const mountWeapon = (slot: 'primary' | 'secondary') => {
      if (activeWeaponMesh) {
        weaponMount.remove(activeWeaponMesh.root);
        activeWeaponMesh.dispose();
      }
      const wId = slotStatsRef.current[slot].id;
      const cfg = weaponConfigs[wId];
      activeWeaponMesh = buildWeapon3D(wId, cfg, textures, true);
      weaponMount.add(activeWeaponMesh.root);
    };
    rebuildWeaponSlotRef.current = mountWeapon;
    mountWeapon('primary');

    // Dynamic FX Pools
    const tracers: Tracer[] = [];
    const particles: Particle[] = [];
    const explosions: ExplosionFlash[] = [];
    const sharedTracerGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6);
    sharedTracerGeo.rotateX(Math.PI / 2);
    const playerTracerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const enemyTracerMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const sparkGeo = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    const shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 6);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.9, roughness: 0.25 });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const debrisMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const explosionGeo = new THREE.SphereGeometry(1, 14, 12);
    const explosionMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 });
    const smokeGeo = new THREE.SphereGeometry(0.032, 7, 7);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xd1d5db,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const laserDotGeo = new THREE.SphereGeometry(0.034, 8, 8);
    const laserDotMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.85,
    });
    const laserDotMesh = new THREE.Mesh(laserDotGeo, laserDotMat);
    laserDotMesh.visible = false;
    scene.add(laserDotMesh);
    const reusableTargets: THREE.Object3D[] = [];

    // Sector & Enemy Management
    let activeEnemies: ActiveEnemy[] = [];
    let enemyHitMeshes: THREE.Object3D[] = [];

    const computeLookAngles = (fromArr: [number, number, number], toArr: [number, number, number]) => {
      _v1.set(fromArr[0], fromArr[1], fromArr[2]);
      _v2.set(toArr[0], toArr[1], toArr[2]);
      _dir.subVectors(_v2, _v1).normalize();
      const yaw = Math.atan2(-_dir.x, -_dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(_dir.y, -0.95, 0.95));
      return { yaw, pitch };
    };

    const spawnSectorEnemies = (sectorIdx: number) => {
      // Dispose previous enemies
      activeEnemies.forEach((e) => {
        scene.remove(e.rig.root);
        e.rig.dispose();
      });
      activeEnemies = [];
      enemyHitMeshes = [];

      const sec = mission.sectors[sectorIdx];
      for (const def of sec.enemies) {
        const rig = buildEnemy3D(def.id, def.role, textures, mission.theme);
        rig.root.position.set(def.position[0], def.position[1], def.position[2]);
        rig.root.visible = false;
        scene.add(rig.root);

        // Collect hitbox meshes for fast raycasting
        rig.headGroup.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });
        rig.torsoGroup.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });
        rig.rightArm.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });
        rig.leftArm.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });
        rig.leftLeg.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });
        rig.rightLeg.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) enemyHitMeshes.push(c);
        });

        const isBoss = def.role === 'boss_juggernaut' || def.role === 'boss_titan';
        const maxHp =
          def.role === 'boss_titan'
            ? 1250
            : def.role === 'boss_juggernaut'
            ? 780
            : def.role === 'commander'
            ? 320
            : def.role === 'heavy'
            ? 185
            : def.role === 'sniper'
            ? 85
            : 100;

        activeEnemies.push({
          id: def.id,
          role: def.role,
          rig,
          basePos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
          peekOffset: new THREE.Vector3(def.peekOffset[0], def.peekOffset[1], def.peekOffset[2]),
          hp: maxHp,
          maxHp,
          armorFactor:
            def.role === 'boss_titan'
              ? 0.58
              : def.role === 'boss_juggernaut'
              ? 0.64
              : def.role === 'commander'
              ? 0.68
              : def.role === 'heavy'
              ? 0.72
              : 1.0,
          alive: true,
          deathProgress: 0,
          deathStyle: 'backward',
          deathDirX: 0,
          deathDirZ: -1,
          coverBroken: false,
          strafePhase: Math.random() * Math.PI * 2,
          spawnDelay: def.spawnDelay ?? 0.2,
          spawned: false,
          peekState: 'cover',
          stateTimer: isBoss ? 0.65 : 0.7 + Math.random() * 1.1,
          hitFlashTimer: 0,
          muzzleFlashTimer: 0,
          lastPos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
          isBoss,
          bossName: def.bossName,
          bossTitle: def.bossTitle,
          enraged: false,
          burstLeft: 0,
          burstCooldown: 0,
        });

        if (isBoss) {
          audioSynth.playBossAlert();
          s.alertMessage = `¡JEFE FINAL: ${def.bossName ?? 'JUGGERNAUT'}!`;
          s.alertTimer = 3.2;
        }
      }
    };

    // Init Sector 0
    const firstSec = mission.sectors[0];
    camera.position.set(firstSec.playerPos[0], firstSec.playerPos[1], firstSec.playerPos[2]);
    const initialAngles = computeLookAngles(firstSec.playerPos, firstSec.lookAt);
    s.baseYaw = initialAngles.yaw;
    s.basePitch = initialAngles.pitch;
    s.alertMessage = firstSec.title;
    s.alertTimer = 2.6;
    spawnSectorEnemies(0);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // FX helpers
    const spawnTracer = (start: THREE.Vector3, end: THREE.Vector3, isEnemy: boolean) => {
      const dist = start.distanceTo(end);
      if (dist < 0.2) return;
      const mesh = new THREE.Mesh(sharedTracerGeo, isEnemy ? enemyTracerMat : playerTracerMat);
      mesh.scale.set(isEnemy ? 1.5 : 1.0, isEnemy ? 1.5 : 1.0, Math.min(dist, 5.5));
      _v1.lerpVectors(start, end, 0.5);
      mesh.position.copy(_v1);
      mesh.lookAt(end);
      scene.add(mesh);
      tracers.push({ mesh, life: isEnemy ? 0.18 : 0.08, maxLife: isEnemy ? 0.18 : 0.08 });
    };

    const spawnSparks = (pos: THREE.Vector3, count: number, isBloodOrCrit = false) => {
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(sparkGeo, isBloodOrCrit ? debrisMat : sparkMat);
        mesh.position.copy(pos);
        scene.add(mesh);
        particles.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 6,
            1.2 + Math.random() * 4.5,
            (Math.random() - 0.5) * 6
          ),
          life: 0.35 + Math.random() * 0.2,
          maxLife: 0.55,
          gravity: 14,
          scaleDecay: true,
        });
      }
    };

    const spawnShellCasing = () => {
      if (!activeWeaponMesh) return;
      const casing = new THREE.Mesh(shellGeo, shellMat);
      activeWeaponMesh.boltGroup.getWorldPosition(_v1);
      casing.position.copy(_v1);
      scene.add(casing);
      _v2.set(1.8 + Math.random() * 1.2, 1.8 + Math.random() * 0.8, 0.4).applyQuaternion(camera.quaternion);
      particles.push({
        mesh: casing,
        vel: _v2.clone(),
        life: 0.65,
        maxLife: 0.65,
        gravity: 12,
        scaleDecay: false,
      });
    };

    const spawnBarrelSmoke = (pos: THREE.Vector3, count = 2) => {
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(smokeGeo, smokeMat);
        mesh.position.copy(pos);
        scene.add(mesh);
        particles.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.28,
            0.45 + Math.random() * 0.4,
            (Math.random() - 0.5) * 0.28
          ),
          life: 0.42 + Math.random() * 0.25,
          maxLife: 0.67,
          gravity: -1.35,
          scaleDecay: true,
          baseScale: 1.85,
        });
      }
    };

    const damageDestructibleProp = (
      prop: DestructibleProp,
      dmg: number,
      hitPoint?: THREE.Vector3
    ) => {
      if (prop.destroyed) return;
      prop.hp = Math.max(0, prop.hp - dmg);
      const hpRatio = prop.hp / Math.max(1, prop.maxHp);
      for (let i = 0; i < prop.materials.length; i++) {
        const m = prop.materials[i];
        const baseHex = prop.baseColors[i] ?? 0xffffff;
        m.color.setHex(baseHex).multiplyScalar(0.55 + hpRatio * 0.45);
      }
      debrisSystem.spawn(scene, hitPoint ?? prop.center, prop.kind, prop.hp <= 0 ? 18 : 4);

      if (prop.hp <= 0) {
        prop.destroyed = true;
        prop.mesh.visible = false;
        const idx = builtLevel.shootableWorldMeshes.indexOf(prop.mesh);
        if (idx !== -1) builtLevel.shootableWorldMeshes.splice(idx, 1);
        audioSynth.playDestruction(prop.kind);
        s.score += 45;

        if (prop.coverId) {
          const exposed = activeEnemies.find((e) => e.id === prop.coverId);
          if (exposed && exposed.alive) {
            exposed.coverBroken = true;
            if (exposed.peekState === 'cover') {
              exposed.peekState = 'peeking';
              exposed.stateTimer = 0.25;
            }
            s.alertMessage = 'COBERTURA ENEMIGA DESTRUIDA';
            s.alertTimer = 1.6;
          }
        }
      }
    };

    const detonateBarrel = (barrel: BarrelInstance) => {
      if (barrel.exploded) return;
      barrel.exploded = true;
      barrel.mesh.visible = false;
      audioSynth.playExplosion();
      s.shakeIntensity = Math.max(s.shakeIntensity, 0.45);

      const expMesh = new THREE.Mesh(explosionGeo, explosionMat.clone());
      expMesh.position.copy(barrel.position);
      scene.add(expMesh);
      const expLight = new THREE.PointLight(0xff6b00, 28, 18, 1.5);
      expLight.position.copy(barrel.position);
      scene.add(expLight);
      explosions.push({ mesh: expMesh, light: expLight, life: 0.5, maxLife: 0.5 });

      spawnSparks(barrel.position, 14, true);

      // Splash damage to nearby enemies
      for (const enemy of activeEnemies) {
        if (!enemy.alive || !enemy.spawned) continue;
        const dist = enemy.rig.root.position.distanceTo(barrel.position);
        if (dist < 6.5) {
          const dmg = Math.round(160 * (1 - dist / 7.5));
          damageEnemy(enemy, dmg, false, enemy.rig.root.position.clone().setY(1.2), 'explosion', barrel.position);
        }
      }

      // Splash damage to nearby destructible cover/crates
      for (const prop of builtLevel.destructibles.values()) {
        if (prop.destroyed) continue;
        const dist = prop.center.distanceTo(barrel.position);
        if (dist < 6.5) {
          damageDestructibleProp(prop, Math.round(140 * (1 - dist / 7.5)), prop.center);
        }
      }
    };

    const damageEnemy = (
      enemy: ActiveEnemy,
      amount: number,
      isHeadshot: boolean,
      worldHitPos: THREE.Vector3,
      forcedStyle?: DeathStyle,
      hitOrigin?: THREE.Vector3
    ) => {
      if (!enemy.alive) return;
      enemy.hp = Math.max(0, enemy.hp - amount);
      enemy.hitFlashTimer = 0.09;

      // Project 3D hit point to screen for floating damage number
      _v3.copy(worldHitPos).project(camera);
      if (_v3.z < 1) {
        const sx = ((_v3.x + 1) * 0.5) * container.clientWidth;
        const sy = ((-_v3.y + 1) * 0.5) * container.clientHeight;
        callbacksRef.current.onFloatingDamage({
          id: s.nextDmgId++,
          x: sx,
          y: sy,
          amount,
          headshot: isHeadshot,
        });
      }

      if (enemy.isBoss && !enemy.enraged && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
        enemy.enraged = true;
        s.alertMessage = `¡${enemy.bossName ?? 'JEFE'} ENFURECIDO · FUEGO INTENSIFICADO!`;
        s.alertTimer = 2.6;
        audioSynth.playBossAlert();
      }

      if (enemy.hp <= 0) {
        enemy.alive = false;
        enemy.deathProgress = 0;
        const origin = hitOrigin ?? camera.position;
        _dir.subVectors(enemy.rig.root.position, origin).setY(0);
        if (_dir.lengthSq() > 0.001) {
          _dir.normalize();
          enemy.deathDirX = _dir.x;
          enemy.deathDirZ = _dir.z;
        }
        enemy.deathStyle =
          forcedStyle ??
          (isHeadshot ? 'headshot_spin' : Math.random() < 0.3 ? 'forward' : 'backward');
        if (enemy.rig.laserBeam) enemy.rig.laserBeam.visible = false;
        s.kills += 1;
        s.combo += 1;
        s.comboTimer = 4.2;
        if (isHeadshot) s.headshots += 1;
        const pts =
          (enemy.role === 'boss_titan'
            ? 2000
            : enemy.role === 'boss_juggernaut'
            ? 1200
            : enemy.role === 'commander'
            ? 400
            : enemy.role === 'heavy'
            ? 220
            : 120) + (isHeadshot ? 80 : 0);
        s.score += pts * Math.min(4, Math.max(1, s.combo));
        s.hitMarkerType = 'kill';
        s.hitMarkerTimer = 0.24;
        audioSynth.playHitmarker(isHeadshot, true);

        if (enemy.isBoss) {
          audioSynth.playExplosion();
          s.shakeIntensity = Math.max(s.shakeIntensity, 0.5);
          const bossPos = enemy.rig.root.position.clone().setY(1.6);
          const expMesh = new THREE.Mesh(explosionGeo, explosionMat.clone());
          expMesh.position.copy(bossPos);
          scene.add(expMesh);
          const expLight = new THREE.PointLight(0xff6b00, 32, 22, 1.5);
          expLight.position.copy(bossPos);
          scene.add(expLight);
          explosions.push({ mesh: expMesh, light: expLight, life: 0.65, maxLife: 0.65 });
          spawnSparks(bossPos, 20, true);
        }
      } else {
        s.hitMarkerType = isHeadshot ? 'headshot' : 'normal';
        s.hitMarkerTimer = 0.16;
        audioSynth.playHitmarker(isHeadshot, false);
      }
    };

    const fireWeaponShot = () => {
      const cur = slotStatsRef.current[s.activeSlot];
      const stats = cur.stats;
      if (s.isReloading || s.isMoving || s.isCovering) return;
      if (s.ammo[s.activeSlot] <= 0) {
        // Auto-trigger reload when empty
        s.isReloading = true;
        s.reloadTimer = stats.reloadTimeSec;
        s.isAds = false;
        audioSynth.playReload();
        return;
      }

      s.ammo[s.activeSlot] -= 1;
      s.shotsFired += 1;
      s.fireCooldown = 60 / stats.fireRateRpm;
      if (stats.fireMode === 'semi') {
        s.semiShotConsumed = true;
      }

      audioSynth.playGunshot(cur.id, stats.suppressed);

      // Viewmodel kick & muzzle flash
      const kickScale = s.isAds ? 0.55 : 0.85;
      s.recoilPitch = Math.min(
        THREE.MathUtils.degToRad(4.8),
        s.recoilPitch + THREE.MathUtils.degToRad(stats.recoilKick * kickScale * 0.72)
      );
      s.recoilYaw += THREE.MathUtils.degToRad((Math.random() - 0.5) * stats.recoilKick * 0.4 * kickScale);
      s.gunKickZ = Math.min(0.08, s.gunKickZ + 0.045);
      s.boltKick = 1.0;
      s.muzzleFlashLife = stats.suppressed ? 0.025 : 0.055;
      spawnShellCasing();

      if (activeWeaponMesh) {
        activeWeaponMesh.muzzlePoint.getWorldPosition(_v1);
        spawnBarrelSmoke(_v1, 2);
      } else {
        _v1.copy(camera.position);
      }

      const spreadRad = THREE.MathUtils.degToRad(s.isAds ? stats.adsSpreadDeg : stats.spreadDeg);
      let registeredHitThisShot = false;

      // Build combined raycast targets (visible enemy hitboxes + shootable world/barrels)
      reusableTargets.length = 0;
      for (let i = 0; i < builtLevel.shootableWorldMeshes.length; i++) {
        reusableTargets.push(builtLevel.shootableWorldMeshes[i]);
      }
      for (const e of activeEnemies) {
        if (e.alive && e.spawned) {
          reusableTargets.push(
            e.rig.headGroup,
            e.rig.torsoGroup,
            e.rig.rightArm,
            e.rig.leftArm,
            e.rig.leftLeg,
            e.rig.rightLeg
          );
        }
      }

      for (let p = 0; p < stats.pellets; p++) {
        const offsetX = (Math.random() - 0.5) * 2 * spreadRad;
        const offsetY = (Math.random() - 0.5) * 2 * spreadRad;

        _ndcCenter.set(offsetX * 1.4, offsetY * 1.4);
        _raycaster.setFromCamera(_ndcCenter, camera);
        _raycaster.far = 160;

        const hits = _raycaster.intersectObjects(reusableTargets, true);
        if (hits.length > 0) {
          const hit = hits[0];
          spawnTracer(_v1, hit.point, false);

          if (stats.isExplosive) {
            // RPG-7 Explosive Detonation with Splash Damage!
            registeredHitThisShot = true;
            audioSynth.playExplosion();
            s.shakeIntensity = Math.max(s.shakeIntensity, 0.42);
            const expMesh = new THREE.Mesh(explosionGeo, explosionMat.clone());
            expMesh.position.copy(hit.point);
            scene.add(expMesh);
            const expLight = new THREE.PointLight(0xff7722, 30, 20, 1.5);
            expLight.position.copy(hit.point);
            scene.add(expLight);
            explosions.push({ mesh: expMesh, light: expLight, life: 0.55, maxLife: 0.55 });
            spawnSparks(hit.point, 16, true);
            const blastR = stats.blastRadius ?? 6.0;
            for (const e of activeEnemies) {
              if (!e.alive || !e.spawned) continue;
              const dist = e.rig.root.position.distanceTo(hit.point);
              if (dist <= blastR) {
                const splashDmg = Math.round(stats.damage * (1 - (dist / (blastR * 1.15)) * 0.55));
                damageEnemy(e, Math.max(40, splashDmg), false, e.rig.root.position.clone().setY(1.2), 'explosion', hit.point);
              }
            }
            for (const barrel of builtLevel.barrels.values()) {
              if (!barrel.exploded && barrel.position.distanceTo(hit.point) <= blastR) {
                detonateBarrel(barrel);
              }
            }
            for (const prop of builtLevel.destructibles.values()) {
              if (!prop.destroyed && prop.center.distanceTo(hit.point) <= blastR) {
                damageDestructibleProp(prop, Math.round(stats.damage * 0.8), hit.point);
              }
            }
          } else {
            const uData = hit.object.userData;
            if (uData && uData.enemyId) {
              const enemy = activeEnemies.find((e) => e.id === uData.enemyId);
              if (enemy && enemy.alive) {
                registeredHitThisShot = true;
                const isHead = uData.hitbox === 'head';
                const armorMul =
                  enemy.role === 'heavy' || enemy.role === 'commander' || enemy.isBoss
                    ? stats.armorPenetration * enemy.armorFactor
                    : 1.0;
                const dmg = Math.round(stats.damage * (isHead ? 2.5 : 1.0) * armorMul);
                damageEnemy(enemy, dmg, isHead, hit.point);
                spawnSparks(hit.point, isHead ? 7 : 4, true);
              }
            } else if (uData && uData.barrelId) {
              const barrel = builtLevel.barrels.get(uData.barrelId);
              if (barrel && !barrel.exploded) {
                registeredHitThisShot = true;
                detonateBarrel(barrel);
              }
            } else if (uData && uData.propId) {
              const prop = builtLevel.destructibles.get(uData.propId);
              if (prop && !prop.destroyed) {
                registeredHitThisShot = true;
                damageDestructibleProp(prop, stats.damage, hit.point);
                s.hitMarkerType = 'normal';
                s.hitMarkerTimer = 0.08;
              }
            } else {
              spawnSparks(hit.point, 3, false);
            }
          }
        } else {
          _v2.copy(_raycaster.ray.origin).addScaledVector(_raycaster.ray.direction, 70);
          spawnTracer(_v1, _v2, false);
        }
      }

      if (registeredHitThisShot) {
        s.shotsHit += 1;
      }
    };

    // Keyboard Controls
    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current || s.finished) return;
      if (e.code === 'KeyR') {
        const curSlot = slotStatsRef.current[s.activeSlot];
        if (!s.isReloading && s.ammo[s.activeSlot] < curSlot.stats.magSize) {
          s.isReloading = true;
          s.reloadTimer = curSlot.stats.reloadTimeSec;
          s.isAds = false;
          audioSynth.playReload();
        }
      } else if (e.code === 'Space' || e.code === 'KeyC') {
        e.preventDefault();
        if (!s.isMoving) {
          s.isCovering = !s.isCovering;
          if (s.isCovering) s.isAds = false;
        }
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        s.isAds = true;
        s.isCovering = false;
      } else if (e.code === 'Digit1') {
        if (s.activeSlot !== 'primary') {
          s.activeSlot = 'primary';
          s.isReloading = false;
          s.isAds = false;
          mountWeapon('primary');
        }
      } else if (e.code === 'Digit2') {
        if (s.activeSlot !== 'secondary') {
          s.activeSlot = 'secondary';
          s.isReloading = false;
          s.isAds = false;
          mountWeapon('secondary');
        }
      } else if (e.code === 'KeyI' && !s.isReloading && !s.isMoving && !s.isCovering) {
        s.inspectTimer = 1.4;
        s.isAds = false;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        s.isAds = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Main Game Loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let hudEmitTimer = 0;

    const tick = () => {
      if (disposed) return;
      const rawDt = clock.getDelta();
      const dt = pausedRef.current || s.finished ? 0 : Math.min(rawDt, 0.05);

      if (dt > 0) {
        const elapsed = clock.elapsedTime;
        builtLevel.update(elapsed);
        motePoints.position.y = Math.sin(elapsed * 0.4) * 0.25;
        motePoints.position.x = Math.cos(elapsed * 0.25) * 0.35;

        const cur = slotStatsRef.current[s.activeSlot];
        const stats = cur.stats;
        const currentSector = mission.sectors[s.sectorIndex];

        // Timers
        if (s.fireCooldown > 0) s.fireCooldown = Math.max(0, s.fireCooldown - dt);
        if (s.alertTimer > 0) {
          s.alertTimer -= dt;
          if (s.alertTimer <= 0) s.alertMessage = null;
        }
        if (s.comboTimer > 0) {
          s.comboTimer -= dt;
          if (s.comboTimer <= 0) s.combo = 0;
        }
        if (s.damageFlash > 0) s.damageFlash = Math.max(0, s.damageFlash - dt * 2.5);
        if (s.hitMarkerTimer > 0) {
          s.hitMarkerTimer -= dt;
          if (s.hitMarkerTimer <= 0) s.hitMarkerType = 'none';
        }
        if (s.shakeIntensity > 0) s.shakeIntensity = Math.max(0, s.shakeIntensity - dt * 1.4);

        // Armor regen while tucked in cover
        if (s.isCovering && s.coverAmount > 0.7 && s.armor < s.maxArmor) {
          s.armor = Math.min(s.maxArmor, s.armor + dt * 14);
        }

        // Reload & Inspect logic
        if (s.inspectTimer > 0) {
          s.inspectTimer = Math.max(0, s.inspectTimer - dt);
        }
        if (s.isReloading) {
          s.inspectTimer = 0;
          s.reloadTimer -= dt;
          if (s.reloadTimer <= 0) {
            s.isReloading = false;
            s.reloadTimer = 0;
            s.ammo[s.activeSlot] = stats.magSize;
          }
        }

        // Firing logic
        if (s.isFiring && s.fireCooldown <= 0 && !s.isReloading && !s.isMoving && !s.isCovering) {
          if (stats.fireMode === 'auto' || !s.semiShotConsumed) {
            fireWeaponShot();
          }
        }

        // Sector Clear & Dynamic Traversal between vantage points
        const remaining = activeEnemies.filter((e) => e.alive).length;
        if (!s.isMoving && remaining === 0 && !s.finished) {
          if (s.sectorClearPause === 0) {
            audioSynth.playSectorClear();
            const hasNext = s.sectorIndex + 1 < mission.sectors.length;
            s.alertMessage = hasNext
              ? 'SECTOR DESPEJADO · AVANZANDO AL SIGUIENTE PUNTO'
              : 'OBJETIVOS COMPLETADOS';
            s.alertTimer = 2.6;
          }
          s.sectorClearPause += dt;
          if (s.sectorClearPause >= 0.85) {
            s.sectorClearPause = 0;
            if (s.sectorIndex + 1 < mission.sectors.length) {
              const prevSec = mission.sectors[s.sectorIndex];
              const nextSec = mission.sectors[s.sectorIndex + 1];
              const pts: THREE.Vector3[] = [
                new THREE.Vector3(...prevSec.playerPos),
                ...(nextSec.transitControlPoints ?? []).map((p) => new THREE.Vector3(...p)),
                new THREE.Vector3(...nextSec.playerPos),
              ];
              s.transitCurve = new THREE.CatmullRomCurve3(pts);
              s.transitProgress = 0;
              s.transitFromYaw = s.baseYaw + s.aimYawOffset;
              s.transitFromPitch = s.basePitch + s.aimPitchOffset;
              const nextAngles = computeLookAngles(nextSec.playerPos, nextSec.lookAt);
              s.transitToYaw = nextAngles.yaw;
              s.transitToPitch = nextAngles.pitch;
              s.isMoving = true;
              s.isCovering = false;
              s.isAds = false;
              s.sectorIndex += 1;
            } else {
              s.finished = true;
              const accuracy = s.shotsFired > 0 ? Math.round((s.shotsHit / s.shotsFired) * 100) : 0;
              callbacksRef.current.onMissionComplete({
                score: s.score,
                kills: s.kills,
                headshots: s.headshots,
                accuracy,
              });
            }
          }
        }

        // Camera position & orientation
        if (s.isMoving && s.transitCurve) {
          s.transitProgress = Math.min(1, s.transitProgress + dt * 0.42);
          const smoothT = THREE.MathUtils.smoothstep(s.transitProgress, 0, 1);
          s.transitCurve.getPointAt(smoothT, _v1);

          // Tactical sprint stride bobbing
          const bob = Math.sin(s.transitProgress * Math.PI * 10) * 0.055;
          camera.position.set(_v1.x, _v1.y + bob, _v1.z);

          // Footstep audio cadence
          s.stepAccumulator += dt;
          if (s.stepAccumulator >= 0.34) {
            s.stepAccumulator = 0;
            audioSynth.playFootstep();
          }

          // Smoothly rotate camera along transit toward next vantage target
          const curYaw = THREE.MathUtils.lerp(s.transitFromYaw, s.transitToYaw, smoothT);
          const curPitch = THREE.MathUtils.lerp(s.transitFromPitch, s.transitToPitch, smoothT);
          _euler.set(curPitch, curYaw, Math.sin(s.transitProgress * Math.PI * 5) * 0.014);
          camera.quaternion.setFromEuler(_euler);

          if (s.transitProgress >= 1) {
            s.isMoving = false;
            s.transitCurve = null;
            const newSec = mission.sectors[s.sectorIndex];
            const nextAngles = computeLookAngles(newSec.playerPos, newSec.lookAt);
            s.baseYaw = nextAngles.yaw;
            s.basePitch = nextAngles.pitch;
            s.aimYawOffset = 0;
            s.aimPitchOffset = 0;
            s.targetYawOffset = 0;
            s.targetPitchOffset = 0;
            s.alertMessage = newSec.title;
            s.alertTimer = 2.6;
            spawnSectorEnemies(s.sectorIndex);
          }
        } else {
          // Static Combat Vantage Position + Cover crouch damping
          s.coverAmount = THREE.MathUtils.damp(s.coverAmount, s.isCovering ? 1 : 0, 11, dt);
          s.adsAmount = THREE.MathUtils.damp(s.adsAmount, s.isAds ? 1 : 0, 14, dt);

          s.aimYawOffset = THREE.MathUtils.damp(s.aimYawOffset, s.targetYawOffset, 18, dt);
          s.aimPitchOffset = THREE.MathUtils.damp(s.aimPitchOffset, s.targetPitchOffset, 18, dt);

          // Recoil recovery
          s.recoilPitch = THREE.MathUtils.damp(s.recoilPitch, 0, 10, dt);
          s.recoilYaw = THREE.MathUtils.damp(s.recoilYaw, 0, 10, dt);
          s.gunKickZ = THREE.MathUtils.damp(s.gunKickZ, 0, 16, dt);
          s.boltKick = THREE.MathUtils.damp(s.boltKick, 0, 28, dt);

          const [px, py, pz] = currentSector.playerPos;
          const shakeX = (Math.random() - 0.5) * s.shakeIntensity * 0.08;
          const shakeY = (Math.random() - 0.5) * s.shakeIntensity * 0.08;
          camera.position.set(px + shakeX, py - s.coverAmount * 0.72 + shakeY, pz);

          _euler.set(
            s.basePitch + s.aimPitchOffset + s.recoilPitch,
            s.baseYaw + s.aimYawOffset + s.recoilYaw,
            0
          );
          camera.quaternion.setFromEuler(_euler);
        }

        // Dynamic FOV zoom for ADS
        const targetFov = s.isMoving ? 74 : THREE.MathUtils.lerp(BASE_FOV, stats.adsFov, s.adsAmount);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 14, dt);
          camera.updateProjectionMatrix();
        }

        // Update First-Person Weapon Viewmodel Pose (CoD-style 3-stage reload + inspect + sprint cant)
        if (activeWeaponMesh) {
          const reloadProg = s.isReloading
            ? THREE.MathUtils.clamp(1 - s.reloadTimer / Math.max(0.1, stats.reloadTimeSec), 0, 1)
            : 0;
          const inspectProg = s.inspectTimer > 0 ? 1 - s.inspectTimer / 1.4 : 0;

          applyWeaponViewmodelMotion(activeWeaponMesh, {
            isPistol: cur.id === 'glock19',
            adsAmount: s.adsAmount,
            isMoving: s.isMoving,
            isSprinting: s.isMoving,
            isSliding: false,
            isCovering: s.isCovering,
            coverAmount: s.coverAmount,
            isReloading: s.isReloading,
            reloadProgress: reloadProg,
            inspectProgress: inspectProg,
            gunKickZ: s.gunKickZ,
            boltKick: s.boltKick,
            recoilPitch: s.recoilPitch * 0.65,
            elapsed,
            swayScale: s.isMoving ? 1.15 : 0.65,
          });

          // Muzzle flash light & star
          if (s.muzzleFlashLife > 0) {
            s.muzzleFlashLife -= dt;
            activeWeaponMesh.muzzlePoint.getWorldPosition(_v1);
            weaponMount.worldToLocal(_v1);
            muzzleLight.position.copy(_v1);
            muzzleLight.intensity = stats.suppressed ? 1.5 : 8.5;
            flashMesh.position.copy(_v1);
            flashMesh.rotation.z += dt * 40;
            flashMesh.scale.setScalar(stats.suppressed ? 0.4 : 1.0);
            flashMesh.visible = true;
          } else {
            muzzleLight.intensity = 0;
            flashMesh.visible = false;
          }
        }

        // Tactical Weapon Laser Dot at aim intersection
        if (!s.isMoving && !s.isCovering && !s.isReloading && activeWeaponMesh) {
          reusableTargets.length = 0;
          for (let i = 0; i < builtLevel.shootableWorldMeshes.length; i++) {
            reusableTargets.push(builtLevel.shootableWorldMeshes[i]);
          }
          for (const e of activeEnemies) {
            if (e.alive && e.spawned) {
              reusableTargets.push(
                e.rig.headGroup,
                e.rig.torsoGroup,
                e.rig.rightArm,
                e.rig.leftArm,
                e.rig.leftLeg,
                e.rig.rightLeg
              );
            }
          }
          _ndcCenter.set(0, 0);
          _raycaster.setFromCamera(_ndcCenter, camera);
          _raycaster.far = 140;
          const lHits = _raycaster.intersectObjects(reusableTargets, true);
          if (lHits.length > 0) {
            const d = lHits[0].distance;
            laserDotMesh.position.copy(lHits[0].point).addScaledVector(_raycaster.ray.direction, -0.04);
            const dotScale = THREE.MathUtils.clamp(0.45 + d * 0.04, 0.45, 2.2);
            laserDotMesh.scale.setScalar(dotScale);
            laserDotMesh.visible = true;
          } else {
            laserDotMesh.visible = false;
          }
        } else {
          laserDotMesh.visible = false;
        }

        // Update Active Enemies (Peek / Laser Telegraph / Shoot / Death)
        let anyLaserWarning = false;
        for (const enemy of activeEnemies) {
          if (!enemy.spawned) {
            enemy.spawnDelay -= dt;
            if (enemy.spawnDelay <= 0) {
              enemy.spawned = true;
              enemy.rig.root.visible = true;
            } else {
              continue;
            }
          }

          // Hit flash feedback
          if (enemy.hitFlashTimer > 0) {
            enemy.hitFlashTimer -= dt;
            const emissiveVal = enemy.hitFlashTimer > 0 ? 0x991b1b : 0x000000;
            for (const m of enemy.rig.hitMaterials) {
              m.emissive.setHex(emissiveVal);
            }
          }

          if (!enemy.alive) {
            enemy.rig.muzzleFlash.visible = false;
            if (enemy.deathProgress < 1) {
              enemy.deathProgress = Math.min(1, enemy.deathProgress + dt * 1.75);
              animateEnemyDeath(
                enemy.rig,
                enemy.deathProgress,
                enemy.deathStyle,
                enemy.deathDirX,
                enemy.deathDirZ
              );
            }
            continue;
          }

          // Face player horizontally + subtle combat breathing sway + leg stride animation
          _v1.copy(camera.position);
          _v1.y = enemy.rig.root.position.y;
          enemy.rig.root.lookAt(_v1);
          enemy.rig.torsoGroup.rotation.z = Math.sin(elapsed * 2.4 + enemy.basePos.x) * 0.025;
          enemy.rig.rightArm.rotation.x = Math.sin(elapsed * 3.1 + enemy.basePos.z) * 0.03;

          const moveDx = enemy.rig.root.position.x - enemy.lastPos.x;
          const moveDz = enemy.rig.root.position.z - enemy.lastPos.z;
          const horizSpeed = Math.hypot(moveDx, moveDz) / dt;
          enemy.lastPos.copy(enemy.rig.root.position);

          if (horizSpeed > 0.15) {
            const stride = Math.sin(elapsed * 12 + enemy.basePos.x) * 0.55;
            enemy.rig.leftLeg.rotation.x = stride;
            enemy.rig.rightLeg.rotation.x = -stride;
            enemy.rig.torsoGroup.position.y = 1.14 + Math.abs(Math.sin(elapsed * 12 + enemy.basePos.x)) * 0.045;
          } else {
            enemy.rig.leftLeg.rotation.x = THREE.MathUtils.damp(enemy.rig.leftLeg.rotation.x, 0, 12, dt);
            enemy.rig.rightLeg.rotation.x = THREE.MathUtils.damp(enemy.rig.rightLeg.rotation.x, 0, 12, dt);
            enemy.rig.torsoGroup.position.y = THREE.MathUtils.damp(enemy.rig.torsoGroup.position.y, 1.14, 10, dt);
          }

          if (enemy.muzzleFlashTimer > 0) {
            enemy.muzzleFlashTimer -= dt;
            enemy.rig.muzzleFlash.visible = enemy.muzzleFlashTimer > 0;
            enemy.rig.muzzleFlash.rotation.z += dt * 45;
            enemy.rig.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.55);
          } else {
            enemy.rig.muzzleFlash.visible = false;
          }

          if (enemy.rig.bossRotor) {
            enemy.rig.bossRotor.rotation.z += dt * (enemy.peekState === 'telegraph' ? 28 : 8);
          }

          // AI Peek / Lateral Evade / Shoot State Machine (adapts if cover destroyed!)
          const lateralWeave = enemy.coverBroken
            ? Math.sin(elapsed * 2.1 + enemy.strafePhase) * 1.45
            : Math.sin(elapsed * 1.1 + enemy.strafePhase) * 0.25;
          enemy.stateTimer -= dt;
          if (enemy.peekState === 'cover') {
            _v2.copy(enemy.basePos);
            _v2.x += lateralWeave;
            enemy.rig.root.position.lerp(_v2, Math.min(1, dt * 6));
            enemy.rig.bodyPivot.position.y = THREE.MathUtils.damp(
              enemy.rig.bodyPivot.position.y,
              enemy.coverBroken ? 0 : -0.34,
              8,
              dt
            );
            if (enemy.rig.laserBeam) enemy.rig.laserBeam.visible = false;

            if (enemy.stateTimer <= 0 || enemy.coverBroken) {
              enemy.peekState = 'peeking';
              enemy.stateTimer = enemy.role === 'sniper' ? 0.65 : enemy.isBoss ? 0.55 : 0.85;
            }
          } else if (enemy.peekState === 'peeking') {
            _v2.copy(enemy.basePos).add(enemy.peekOffset);
            _v2.x += lateralWeave;
            enemy.rig.root.position.lerp(_v2, Math.min(1, dt * 6));
            enemy.rig.bodyPivot.position.y = THREE.MathUtils.damp(enemy.rig.bodyPivot.position.y, 0, 10, dt);

            if (enemy.stateTimer <= 0) {
              enemy.peekState = 'telegraph';
              enemy.stateTimer = enemy.role === 'sniper' ? 1.15 : enemy.isBoss ? 1.35 : 0.85;
              enemy.burstLeft = enemy.isBoss
                ? enemy.enraged
                  ? 7
                  : 5
                : enemy.role === 'sniper'
                ? 1
                : enemy.role === 'commander'
                ? 4
                : 3;
              enemy.burstCooldown = enemy.isBoss ? 0.35 : 0.45;
            }
          } else if (enemy.peekState === 'telegraph') {
            _v2.copy(enemy.basePos).add(enemy.peekOffset);
            _v2.x += lateralWeave;
            enemy.rig.root.position.lerp(_v2, Math.min(1, dt * 6));
            enemy.rig.bodyPivot.position.y = THREE.MathUtils.damp(enemy.rig.bodyPivot.position.y, 0, 10, dt);

            if (enemy.rig.laserBeam) {
              enemy.rig.laserBeam.visible = true;
              anyLaserWarning = true;
            }

            if (enemy.burstLeft > 0) {
              enemy.burstCooldown -= dt;
              if (enemy.burstCooldown <= 0) {
                enemy.burstLeft -= 1;
                enemy.burstCooldown = enemy.isBoss
                  ? enemy.enraged
                    ? 0.11
                    : 0.15
                  : enemy.role === 'commander'
                  ? 0.16
                  : 0.22;

                // Enemy fires tracer toward player!
                enemy.muzzleFlashTimer = 0.065;
                enemy.rig.muzzlePoint.getWorldPosition(_v1);
                if (s.coverAmount > 0.62) {
                  // Blocked by player's concrete/sandbag cover!
                  _v2.set(
                    currentSector.coverPos[0] + (Math.random() - 0.5) * 1.4,
                    0.95 + Math.random() * 0.2,
                    currentSector.coverPos[2]
                  );
                  spawnTracer(_v1, _v2, true);
                  spawnSparks(_v2, 3, false);
                } else {
                  const hitChance = enemy.role === 'sniper' ? 0.72 : enemy.isBoss ? 0.56 : 0.48;
                  const hitPlayer = Math.random() < hitChance;
                  _v2.copy(camera.position).add(
                    new THREE.Vector3(
                      hitPlayer ? 0 : (Math.random() - 0.5) * 2.2,
                      hitPlayer ? -0.12 : (Math.random() - 0.5) * 1.1,
                      0
                    )
                  );
                  spawnTracer(_v1, _v2, true);

                  if (hitPlayer) {
                    const dmg =
                      enemy.role === 'sniper'
                        ? 22
                        : enemy.role === 'boss_titan'
                        ? 15
                        : enemy.role === 'boss_juggernaut'
                        ? 13
                        : enemy.role === 'commander'
                        ? 13
                        : enemy.role === 'heavy'
                        ? 11
                        : 8;
                    if (s.armor > 0) {
                      const absorbed = Math.min(s.armor, dmg);
                      s.armor -= absorbed;
                      s.hp -= Math.max(0, dmg - absorbed);
                    } else {
                      s.hp -= dmg;
                    }
                    s.damageFlash = 1.0;
                    s.shakeIntensity = Math.max(s.shakeIntensity, 0.22);
                    audioSynth.playPlayerHit();

                    if (s.hp <= 0 && !s.finished) {
                      s.hp = 0;
                      s.finished = true;
                      callbacksRef.current.onMissionFailed({ score: s.score, kills: s.kills });
                    }
                  }
                }
              }
            } else if (enemy.stateTimer <= 0) {
              enemy.peekState = 'cover';
              enemy.stateTimer = enemy.isBoss ? (enemy.enraged ? 0.7 : 1.0) : 1.4 + Math.random() * 1.2;
              if (enemy.rig.laserBeam) enemy.rig.laserBeam.visible = false;
            }
          }
        }

        // Update Tracers
        for (let i = tracers.length - 1; i >= 0; i--) {
          const t = tracers[i];
          t.life -= dt;
          if (t.life <= 0) {
            scene.remove(t.mesh);
            tracers.splice(i, 1);
          }
        }

        // Update Particles (Sparks & Casings)
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          if (p.life <= 0) {
            scene.remove(p.mesh);
            particles.splice(i, 1);
            continue;
          }
          p.vel.y -= p.gravity * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.mesh.rotation.x += dt * 12;
          p.mesh.rotation.y += dt * 9;
          if (p.scaleDecay) {
            p.mesh.scale.setScalar(Math.max(0.05, (p.life / p.maxLife) * (p.baseScale ?? 1)));
          }
        }

        // Update Debris & Explosions
        debrisSystem.update(scene, dt);
        for (let i = explosions.length - 1; i >= 0; i--) {
          const ex = explosions[i];
          ex.life -= dt;
          if (ex.life <= 0) {
            scene.remove(ex.mesh);
            scene.remove(ex.light);
            (ex.mesh.material as THREE.Material).dispose();
            explosions.splice(i, 1);
            continue;
          }
          const t = 1 - ex.life / ex.maxLife;
          ex.mesh.scale.setScalar(0.8 + t * 4.2);
          (ex.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
          ex.light.intensity = 28 * (1 - t);
        }

        // Throttled React HUD Sync (~25fps max)
        hudEmitTimer += dt;
        if (hudEmitTimer >= 0.04) {
          hudEmitTimer = 0;
          const bossEnemy = activeEnemies.find((e) => e.isBoss && e.alive && e.spawned);
          callbacksRef.current.onHudUpdate({
            hp: Math.ceil(s.hp),
            maxHp: s.maxHp,
            armor: Math.ceil(s.armor),
            maxArmor: s.maxArmor,
            ammo: s.ammo[s.activeSlot],
            maxAmmo: stats.magSize,
            isReloading: s.isReloading,
            reloadProgress: s.isReloading ? 1 - s.reloadTimer / stats.reloadTimeSec : 0,
            isCovering: s.isCovering,
            isAds: s.isAds,
            isMoving: s.isMoving,
            activeSlot: s.activeSlot,
            weaponName: WEAPONS[cur.id].name,
            optic: stats.optic,
            sectorIndex: s.sectorIndex,
            totalSectors: mission.sectors.length,
            sectorTitle: currentSector.title,
            objectiveText: currentSector.objectiveText,
            enemiesRemaining: remaining,
            score: s.score,
            combo: s.combo,
            headshots: s.headshots,
            kills: s.kills,
            shotsFired: s.shotsFired,
            shotsHit: s.shotsHit,
            alertMessage: s.alertMessage,
            damageFlash: s.damageFlash,
            hitMarkerType: s.hitMarkerType,
            laserWarning: anyLaserWarning && !s.isCovering,
            activeBoss: bossEnemy
              ? {
                  name: bossEnemy.bossName ?? 'JEFE BLINDADO',
                  title: bossEnemy.bossTitle ?? 'Juggernaut de Asalto',
                  hp: bossEnemy.hp,
                  maxHp: bossEnemy.maxHp,
                  enraged: bossEnemy.enraged,
                }
              : null,
          });
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        scheduleAfterDraw(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);

      activeEnemies.forEach((e) => {
        scene.remove(e.rig.root);
        e.rig.dispose();
      });
      activeWeaponMesh?.dispose();
      debrisSystem.dispose(scene);
      builtLevel.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      textures.dispose();
      sharedTracerGeo.dispose();
      playerTracerMat.dispose();
      enemyTracerMat.dispose();
      sparkGeo.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      sparkMat.dispose();
      debrisMat.dispose();
      explosionGeo.dispose();
      explosionMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      scene.remove(laserDotMesh);
      laserDotGeo.dispose();
      laserDotMat.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      envTex.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [mission, primaryWeapon, secondaryWeapon, weaponConfigs]);

  const applyAimDelta = (dx: number, dy: number) => {
    const s = stateRef.current;
    const sector = mission.sectors[s.sectorIndex];
    if (!sector || s.isMoving || pausedRef.current || s.finished) return;
    const sens = s.isAds ? 0.0018 : 0.0031;
    s.targetYawOffset -= dx * sens;
    s.targetPitchOffset -= dy * sens;
    const minY = THREE.MathUtils.degToRad(sector.yawRangeDeg[0]);
    const maxY = THREE.MathUtils.degToRad(sector.yawRangeDeg[1]);
    const minP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[0]);
    const maxP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[1]);
    s.targetYawOffset = THREE.MathUtils.clamp(s.targetYawOffset, minY, maxY);
    s.targetPitchOffset = THREE.MathUtils.clamp(s.targetPitchOffset, minP, maxP);
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-full touch-none cursor-crosshair"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (pausedRef.current || stateRef.current.finished) return;
        if (e.pointerType === 'mouse') {
          if (e.button === 2) {
            stateRef.current.isAds = !stateRef.current.isAds;
            if (stateRef.current.isAds) stateRef.current.isCovering = false;
          } else if (e.button === 0) {
            stateRef.current.isFiring = true;
            stateRef.current.isCovering = false;
          }
          return;
        }
        // Touch drag aiming
        e.currentTarget.setPointerCapture(e.pointerId);
        const td = touchDragRef.current;
        td.activePointerId = e.pointerId;
        td.lastX = e.clientX;
        td.lastY = e.clientY;
        td.startX = e.clientX;
        td.startY = e.clientY;
        td.startTime = performance.now();
        td.movedDist = 0;
      }}
      onPointerMove={(e) => {
        if (pausedRef.current || stateRef.current.finished) return;
        const s = stateRef.current;
        const sector = mission.sectors[s.sectorIndex];
        if (!sector || s.isMoving) return;

        if (e.pointerType === 'mouse') {
          // Smooth desktop cursor-mapped look across the sector firing arc
          const rect = e.currentTarget.getBoundingClientRect();
          const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
          const minY = THREE.MathUtils.degToRad(sector.yawRangeDeg[0]);
          const maxY = THREE.MathUtils.degToRad(sector.yawRangeDeg[1]);
          const minP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[0]);
          const maxP = THREE.MathUtils.degToRad(sector.pitchRangeDeg[1]);
          s.targetYawOffset = THREE.MathUtils.lerp(maxY, minY, (nx + 1) * 0.5);
          s.targetPitchOffset = THREE.MathUtils.lerp(maxP, minP, (ny + 1) * 0.5);
          return;
        }

        const td = touchDragRef.current;
        if (td.activePointerId !== e.pointerId) return;
        const dx = e.clientX - td.lastX;
        const dy = e.clientY - td.lastY;
        td.lastX = e.clientX;
        td.lastY = e.clientY;
        td.movedDist += Math.hypot(dx, dy);
        applyAimDelta(dx, dy);
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'mouse') {
          if (e.button === 0) {
            stateRef.current.isFiring = false;
            stateRef.current.semiShotConsumed = false;
          }
          return;
        }
        const td = touchDragRef.current;
        if (td.activePointerId !== e.pointerId) return;
        td.activePointerId = null;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        // Quick tap on viewport fires one crisp shot!
        const tapDur = performance.now() - td.startTime;
        if (tapDur < 200 && td.movedDist < 10 && !stateRef.current.isCovering) {
          stateRef.current.isFiring = true;
          stateRef.current.semiShotConsumed = false;
          window.setTimeout(() => {
            stateRef.current.isFiring = false;
            stateRef.current.semiShotConsumed = false;
          }, 50);
        }
      }}
      onPointerCancel={() => {
        touchDragRef.current.activePointerId = null;
        stateRef.current.isFiring = false;
        stateRef.current.semiShotConsumed = false;
      }}
    />
  );
});
