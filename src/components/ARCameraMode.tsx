import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Check,
  Copy,
  Crosshair,
  Home,
  Radio,
  RotateCw,
  Shield,
  Target,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import {
  ARCameraScanner,
  ARCoveredZone,
  CrosshairLockResult,
  TargetSampleRgb,
} from '../engine/arScanner';
import { audioSynth } from '../engine/audioSynth';
import { buildEnemy3D, BuiltEnemy } from '../engine/enemyBuilder';
import { createProceduralTextures } from '../engine/proceduralTextures';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { PlayerProgress, WeaponId } from '../types/game';
import { MultiplayerClient, NetPlayer, ServerEvent } from '../utils/multiplayerClient';
import { getShortWeaponName } from './MissionHUD';

interface ARCameraModeProps {
  progress: PlayerProgress;
  muted: boolean;
  onToggleMute: () => void;
  onSaveRewards: (creditsEarned: number, xpEarned: number) => void;
  onExit: () => void;
}

type ARSubMode = 'solo_cover' | 'friend_pvp';

interface ARSoloEnemy {
  id: string;
  zoneId: string;
  built: BuiltEnemy;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: 'cover' | 'peeking' | 'telegraph';
  stateTimer: number;
  peekSide: number;
  baseWorld: THREE.Vector3;
  hitFlash: number;
}

export function ARCameraMode({
  progress,
  muted,
  onToggleMute,
  onSaveRewards,
  onExit,
}: ARCameraModeProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const scannerRef = useRef<ARCameraScanner | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);

  const [subMode, setSubMode] = useState<ARSubMode>('solo_cover');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [coverZones, setCoverZones] = useState<ARCoveredZone[]>([]);
  const [lockInfo, setLockInfo] = useState<CrosshairLockResult>({
    confidence: 0,
    locked: false,
    isHeadshot: false,
    motionScore: 0,
    edgeDensity: 0,
    colorMatch: 0,
  });
  const [calibratedRgb, setCalibratedRgb] = useState<TargetSampleRgb | null>(null);
  const calibratedRgbRef = useRef<TargetSampleRgb | null>(null);
  calibratedRgbRef.current = calibratedRgb;

  // Player & AR Duel state
  const [activeSlot, setActiveSlot] = useState<'primary' | 'secondary'>('primary');
  const activeSlotRef = useRef<'primary' | 'secondary'>('primary');
  activeSlotRef.current = activeSlot;

  const [ammo, setAmmo] = useState(30);
  const [maxAmmo, setMaxAmmo] = useState(30);
  const [isReloading, setIsReloading] = useState(false);
  const [isAds, setIsAds] = useState(false);
  const isAdsRef = useRef(false);
  isAdsRef.current = isAds;

  const [soloHp, setSoloHp] = useState(100);
  const [soloArmor, setSoloArmor] = useState(60);
  const [soloWave, setSoloWave] = useState(1);
  const [soloKills, setSoloKills] = useState(0);

  // Friend PvP room state
  const [pvpRoomInput, setPvpRoomInput] = useState('');
  const [pvpRoomCode, setPvpRoomCode] = useState<string | null>(null);
  const [myId, setMyId] = useState('');
  const [pvpPlayers, setPvpPlayers] = useState<NetPlayer[]>([]);
  const [duelFeed, setDuelFeed] = useState<string>('Conecta una sala RA con tu amigo para iniciar el duelo.');
  const [damageFlash, setDamageFlash] = useState(0);
  const [hitMarker, setHitMarker] = useState<'none' | 'normal' | 'headshot' | 'kill'>('none');
  const [copied, setCopied] = useState(false);

  const fireActionRef = useRef<(() => void) | null>(null);
  const reloadActionRef = useRef<(() => void) | null>(null);
  const swapActionRef = useRef<((slot: 'primary' | 'secondary') => void) | null>(null);
  const subModeRef = useRef<ARSubMode>('solo_cover');
  subModeRef.current = subMode;
  const pvpRoomCodeRef = useRef<string | null>(null);
  pvpRoomCodeRef.current = pvpRoomCode;
  const myIdRef = useRef('');
  myIdRef.current = myId;
  const pvpPlayersRef = useRef<NetPlayer[]>([]);
  pvpPlayersRef.current = pvpPlayers;

  // Start rear camera stream
  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    const initCam = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Tu navegador no soporta cámara en vivo. Puedes practicar en modo visor táctico.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        setCameraError(
          'Permiso de cámara denegado o sin cámara física. Activa el permiso para detectar obstáculos reales.'
        );
      }
    };

    initCam();
    return () => {
      active = false;
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Main Three.js transparent AR weapon + obstacle-hugging 3D NPCs loop
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      80
    );
    scene.add(camera);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.3);
    const dir = new THREE.DirectionalLight(0xfff1d6, 1.45);
    dir.position.set(4, 9, 6);
    scene.add(hemi, dir);

    const textures = createProceduralTextures();
    const scanner = new ARCameraScanner();
    scannerRef.current = scanner;

    const slots: Record<'primary' | 'secondary', WeaponId> = {
      primary: progress.primaryWeapon,
      secondary: progress.secondaryWeapon,
    };
    const slotStats = {
      primary: computeWeaponStats(slots.primary, progress.weaponConfigs[slots.primary]),
      secondary: computeWeaponStats(slots.secondary, progress.weaponConfigs[slots.secondary]),
    };
    const slotAmmo: Record<'primary' | 'secondary', number> = {
      primary: slotStats.primary.magSize,
      secondary: slotStats.secondary.magSize,
    };
    setAmmo(slotAmmo.primary);
    setMaxAmmo(slotStats.primary.magSize);

    let builtWeapon: BuiltWeapon | null = null;
    let muzzleFlash: THREE.Mesh | null = null;
    let muzzleLight: THREE.PointLight | null = null;

    const mountWeapon = (slot: 'primary' | 'secondary') => {
      if (builtWeapon) {
        camera.remove(builtWeapon.root);
        builtWeapon.dispose();
      }
      const wId = slots[slot];
      builtWeapon = buildWeapon3D(wId, progress.weaponConfigs[wId], textures, true);
      builtWeapon.root.position.set(0.22, -0.22, -0.42);
      camera.add(builtWeapon.root);

      const flashGeo = new THREE.SphereGeometry(0.055, 8, 8);
      const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.92 });
      muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlash.visible = false;
      builtWeapon.muzzlePoint.add(muzzleFlash);

      muzzleLight = new THREE.PointLight(0xffaa44, 0, 6);
      builtWeapon.muzzlePoint.add(muzzleLight);
    };
    mountWeapon('primary');

    // Solo AR NPCs anchored to detected real-world cover obstacles
    const soloNpcs: ARSoloEnemy[] = [];
    const shootableNpcMeshes: THREE.Object3D[] = [];
    let currentWave = 1;
    let playerSoloHp = 100;
    let playerSoloArmor = 60;
    let totalKills = 0;

    const rebuildNpcMeshes = () => {
      shootableNpcMeshes.length = 0;
      for (const npc of soloNpcs) {
        if (!npc.alive) continue;
        npc.built.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.enemyId) {
            shootableNpcMeshes.push(obj);
          }
        });
      }
    };

    const projectScreenToWorld = (nx: number, ny: number, depth: number): THREE.Vector3 => {
      const ndcX = nx * 2 - 1;
      const ndcY = -(ny * 2 - 1);
      const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
      const dirVec = v.sub(camera.position).normalize();
      return camera.position.clone().add(dirVec.multiplyScalar(depth));
    };

    const spawnSoloWave = (wave: number, zones: ARCoveredZone[]) => {
      for (const npc of soloNpcs) {
        scene.remove(npc.built.root);
        npc.built.dispose();
      }
      soloNpcs.length = 0;

      const activeZones =
        zones.length > 0
          ? zones
          : [
              { id: 'c0', nx: 0.25, ny: 0.62, nw: 0.2, nh: 0.25, depthEst: 4.8, label: 'COBERTURA' },
              { id: 'c1', nx: 0.52, ny: 0.56, nw: 0.2, nh: 0.28, depthEst: 5.2, label: 'COBERTURA' },
              { id: 'c2', nx: 0.77, ny: 0.61, nw: 0.2, nh: 0.25, depthEst: 4.6, label: 'COBERTURA' },
            ];

      const count = Math.min(5, 2 + wave);
      for (let i = 0; i < count; i++) {
        const z = activeZones[i % activeZones.length];
        const role = wave >= 3 && i === 0 ? 'heavy' : i % 2 === 1 ? 'sniper' : 'assault';
        const id = `ar_w${wave}_${i}`;
        const built = buildEnemy3D(id, role, textures, 'citadel_rooftop');
        const worldAnchor = projectScreenToWorld(
          Math.max(0.14, Math.min(0.86, z.nx + (i >= activeZones.length ? 0.08 : 0))),
          Math.min(0.82, z.ny + 0.16),
          z.depthEst
        );
        built.root.position.copy(worldAnchor);
        built.root.lookAt(0, worldAnchor.y, 0);
        scene.add(built.root);

        const hpVal = (role === 'heavy' ? 150 : 95) + wave * 18;
        soloNpcs.push({
          id,
          zoneId: z.id,
          built,
          hp: hpVal,
          maxHp: hpVal,
          alive: true,
          state: 'cover',
          stateTimer: 0.7 + i * 0.55,
          peekSide: i % 2 === 0 ? -0.45 : 0.45,
          baseWorld: worldAnchor,
          hitFlash: 0,
        });
      }
      rebuildNpcMeshes();
    };

    const initialZones = videoRef.current ? scanner.scanCoverZones(videoRef.current) : [];
    setCoverZones(initialZones);
    spawnSoloWave(1, initialZones);

    const tracers: { mesh: THREE.Mesh; life: number }[] = [];
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

    let recoilPitch = 0;
    let kickZ = 0;
    let flashTimer = 0;
    let reloadingLocal = false;
    let reloadElapsed = 0;
    const raycaster = new THREE.Raycaster();

    const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3) => {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.scale.set(1, 1, Math.max(0.2, from.distanceTo(to)));
      mesh.lookAt(to);
      scene.add(mesh);
      tracers.push({ mesh, life: 0.07 });
    };

    const performFire = () => {
      if (reloadingLocal) return;
      const slot = activeSlotRef.current;
      const stats = slotStats[slot];
      if (slotAmmo[slot] <= 0) {
        reloadingLocal = true;
        reloadElapsed = 0;
        setIsReloading(true);
        audioSynth.playReloadStart();
        return;
      }

      slotAmmo[slot] -= 1;
      setAmmo(slotAmmo[slot]);
      flashTimer = 0.055;
      kickZ = 0.06;
      recoilPitch = 0.04;
      audioSynth.playGunshot(slots[slot], stats.suppressed);

      const muzzlePos = new THREE.Vector3();
      if (builtWeapon) builtWeapon.muzzlePoint.getWorldPosition(muzzlePos);

      if (subModeRef.current === 'friend_pvp') {
        // Scan camera crosshair target to check if player hit their friend
        const targetPos = new THREE.Vector3(0, 0, -6);
        spawnTracer(muzzlePos, targetPos);

        if (videoRef.current && mpClientRef.current && pvpRoomCodeRef.current) {
          const lock = scanner.scoreCrosshairTarget(videoRef.current, calibratedRgbRef.current);
          const enemyFriend = pvpPlayersRef.current.find((p) => p.id !== myIdRef.current && p.alive);
          if (lock.locked && enemyFriend) {
            mpClientRef.current.send({
              type: 'ar_hit',
              targetId: enemyFriend.id,
              damage: stats.damage,
              isHeadshot: lock.isHeadshot,
              armorPen: stats.armorPenetration,
            });
            setHitMarker(lock.isHeadshot ? 'headshot' : 'normal');
            window.setTimeout(() => setHitMarker('none'), 160);
            audioSynth.playHitConfirm(lock.isHeadshot);
          }
        }
      } else {
        // Solo AR: raycast against cover-hugging 3D NPCs
        raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
        const hits = raycaster.intersectObjects(shootableNpcMeshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          spawnTracer(muzzlePos, hit.point);
          const eId = hit.object.userData?.enemyId as string | undefined;
          const npc = soloNpcs.find((n) => n.id === eId && n.alive);
          if (npc) {
            // Reduced damage if hiding behind detected real-world cover
            const isHead = hit.object.userData?.hitZone === 'head';
            const coverReduction = npc.state === 'cover' ? 0.35 : 1.0;
            const dmg = Math.round(stats.damage * (isHead ? 1.85 : 1.0) * coverReduction);
            npc.hp -= dmg;
            npc.hitFlash = 0.14;
            if (npc.hp <= 0) {
              npc.alive = false;
              scene.remove(npc.built.root);
              npc.built.dispose();
              totalKills += 1;
              setSoloKills(totalKills);
              onSaveRewards(25, 30);
              setHitMarker('kill');
              audioSynth.playHitConfirm(true);
              rebuildNpcMeshes();

              if (soloNpcs.every((n) => !n.alive)) {
                currentWave += 1;
                setSoloWave(currentWave);
                const freshZones = videoRef.current ? scanner.scanCoverZones(videoRef.current) : coverZones;
                spawnSoloWave(currentWave, freshZones);
              }
            } else {
              setHitMarker(isHead ? 'headshot' : 'normal');
              audioSynth.playHitConfirm(isHead);
            }
            window.setTimeout(() => setHitMarker('none'), 150);
          }
        } else {
          spawnTracer(muzzlePos, new THREE.Vector3(0, 0, -14));
        }
      }

      if (slotAmmo[slot] === 0) {
        reloadingLocal = true;
        reloadElapsed = 0;
        setIsReloading(true);
        audioSynth.playReloadStart();
      }
    };

    fireActionRef.current = performFire;
    reloadActionRef.current = () => {
      const slot = activeSlotRef.current;
      if (!reloadingLocal && slotAmmo[slot] < slotStats[slot].magSize) {
        reloadingLocal = true;
        reloadElapsed = 0;
        setIsReloading(true);
        audioSynth.playReloadStart();
      }
    };
    swapActionRef.current = (slot) => {
      setActiveSlot(slot);
      reloadingLocal = false;
      setIsReloading(false);
      setAmmo(slotAmmo[slot]);
      setMaxAmmo(slotStats[slot].magSize);
      mountWeapon(slot);
    };

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let animId = 0;
    let prev = performance.now();
    let scanAccum = 0;

    const tick = (now: number) => {
      animId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      // Weapon sway & ADS
      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 11));
      kickZ = THREE.MathUtils.lerp(kickZ, 0, Math.min(1, dt * 14));
      if (builtWeapon) {
        const target = isAdsRef.current
          ? new THREE.Vector3(0, -0.155, -0.3)
          : new THREE.Vector3(0.22, -0.22 + Math.sin(now * 0.002) * 0.004, -0.42);
        builtWeapon.root.position.lerp(target, Math.min(1, dt * 13));
        builtWeapon.root.position.z += kickZ;
        builtWeapon.root.rotation.x = recoilPitch;
      }

      if (flashTimer > 0) {
        flashTimer -= dt;
        if (muzzleFlash) muzzleFlash.visible = flashTimer > 0;
        if (muzzleLight) muzzleLight.intensity = flashTimer > 0 ? 7 : 0;
      } else {
        if (muzzleFlash) muzzleFlash.visible = false;
        if (muzzleLight) muzzleLight.intensity = 0;
      }

      if (reloadingLocal) {
        reloadElapsed += dt;
        const slot = activeSlotRef.current;
        if (reloadElapsed >= slotStats[slot].reloadTimeSec) {
          reloadingLocal = false;
          slotAmmo[slot] = slotStats[slot].magSize;
          setAmmo(slotAmmo[slot]);
          setIsReloading(false);
          audioSynth.playReloadEnd();
        }
      }

      // Scan live camera feed ~6 times/sec for obstacle cover & friend lock
      scanAccum += dt;
      if (scanAccum >= 0.16 && videoRef.current) {
        scanAccum = 0;
        const zones = scanner.scanCoverZones(videoRef.current);
        setCoverZones(zones);

        // Anchor living AR NPCs behind detected real-world obstacle zones!
        for (let i = 0; i < soloNpcs.length; i++) {
          const npc = soloNpcs[i];
          if (!npc.alive || zones.length === 0) continue;
          const z = zones[i % zones.length];
          const updatedAnchor = projectScreenToWorld(
            Math.max(0.14, Math.min(0.86, z.nx)),
            Math.min(0.84, z.ny + 0.17),
            z.depthEst
          );
          npc.baseWorld.lerp(updatedAnchor, 0.25);
        }

        if (subModeRef.current === 'friend_pvp') {
          setLockInfo(scanner.scoreCrosshairTarget(videoRef.current, calibratedRgbRef.current));
        }
      }

      // Animate AR NPCs crouching behind real obstacles and peeking out to shoot
      if (subModeRef.current === 'solo_cover') {
        for (const npc of soloNpcs) {
          if (!npc.alive) continue;
          npc.built.root.visible = true;
          npc.stateTimer -= dt;
          if (npc.stateTimer <= 0) {
            if (npc.state === 'cover') {
              npc.state = 'peeking';
              npc.stateTimer = 1.6 + Math.random() * 1.1;
            } else if (npc.state === 'peeking') {
              npc.state = 'telegraph';
              npc.stateTimer = 0.65;
            } else {
              // Enemy shoots player!
              npc.built.muzzleFlash.visible = true;
              if (Math.random() < 0.45 && playerSoloHp > 0) {
                const dmg = 9;
                if (playerSoloArmor > 0) {
                  const abs = Math.min(playerSoloArmor, 7);
                  playerSoloArmor -= abs;
                  playerSoloHp = Math.max(0, playerSoloHp - (dmg - abs));
                } else {
                  playerSoloHp = Math.max(0, playerSoloHp - dmg);
                }
                setSoloHp(playerSoloHp);
                setSoloArmor(playerSoloArmor);
                setDamageFlash(0.85);
                audioSynth.playPlayerHit();
                if (playerSoloHp <= 0) {
                  playerSoloHp = 100;
                  playerSoloArmor = 60;
                  setSoloHp(100);
                  setSoloArmor(60);
                }
              }
              npc.state = 'cover';
              npc.stateTimer = 1.4 + Math.random() * 1.1;
            }
          }

          if (npc.state !== 'telegraph') {
            npc.built.muzzleFlash.visible = false;
          }

          const targetPos = npc.baseWorld.clone();
          if (npc.state === 'cover') {
            // Duck down behind detected table/sofa/box
            targetPos.y -= 0.48;
            npc.built.torsoGroup.position.y = THREE.MathUtils.lerp(npc.built.torsoGroup.position.y, -0.25, dt * 8);
          } else {
            // Peek up & sideways over the obstacle
            targetPos.x += npc.peekSide;
            targetPos.y += 0.08;
            npc.built.torsoGroup.position.y = THREE.MathUtils.lerp(npc.built.torsoGroup.position.y, 0, dt * 8);
          }
          npc.built.root.position.lerp(targetPos, Math.min(1, dt * 7));
          npc.built.root.lookAt(0, npc.built.root.position.y, 0);

          if (npc.hitFlash > 0) {
            npc.hitFlash -= dt;
            npc.built.hitMaterials.forEach((m) => m.emissive.setHex(0xff5555));
          } else {
            npc.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
          }
        }
      } else {
        for (const npc of soloNpcs) {
          npc.built.root.visible = false;
        }
      }

      // Tracers fade
      for (let i = tracers.length - 1; i >= 0; i--) {
        tracers[i].life -= dt;
        if (tracers[i].life <= 0) {
          scene.remove(tracers[i].mesh);
          tracers.splice(i, 1);
        }
      }

      setDamageFlash((f) => Math.max(0, f - dt * 2.5));
      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      mpClientRef.current?.disconnect();
      for (const npc of soloNpcs) {
        scene.remove(npc.built.root);
        npc.built.dispose();
      }
      if (builtWeapon) builtWeapon.dispose();
      textures.dispose();
      tracerGeo.dispose();
      tracerMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectFriendDuel = (code: string, createNew: boolean) => {
    mpClientRef.current?.disconnect();
    const client = new MultiplayerClient();
    mpClientRef.current = client;

    client.onEvent((evt: ServerEvent) => {
      if (evt.type === 'joined') {
        setMyId(evt.playerId);
        setPvpRoomCode(evt.room.code);
        setPvpPlayers(evt.room.players);
        setDuelFeed(`Sala RA ${evt.room.code} lista. Comparte el código con tu amigo y apunta con la cámara.`);
      } else if (evt.type === 'room_sync') {
        setPvpPlayers(evt.room.players);
      } else if (evt.type === 'ar_damage_event') {
        setPvpPlayers(evt.players);
        if (evt.targetId === myIdRef.current) {
          setDamageFlash(0.95);
          navigator.vibrate?.([80, 40, 80]);
          audioSynth.playPlayerHit();
          setDuelFeed(
            evt.eliminated
              ? `¡${evt.attackerName} te eliminó! Reapareciendo en 3.5s...`
              : `${evt.attackerName} te dio: -${evt.armorLost} Blindaje / -${evt.hpLost} Vida`
          );
        } else {
          setDuelFeed(
            evt.eliminated
              ? `¡Baja confirmada sobre ${evt.targetName}!`
              : `Impacto a ${evt.targetName}: -${evt.armorLost} Blindaje / -${evt.hpLost} Vida`
          );
        }
      } else if (evt.type === 'error') {
        setDuelFeed(evt.message);
      }
    });

    client.connect(progress.serverUrl, {
      mode: 'ar_duel',
      roomCode: code,
      createNew,
      playerName: progress.playerName,
      rpgClass: progress.rpgClass,
      weaponId: progress.primaryWeapon,
      maxHp: 100,
      maxArmor: 100,
    });
  };

  const mePlayer = pvpPlayers.find((p) => p.id === myId);
  const friendPlayer = pvpPlayers.find((p) => p.id !== myId);

  const displayHp = subMode === 'friend_pvp' && mePlayer ? mePlayer.hp : soloHp;
  const displayMaxHp = subMode === 'friend_pvp' && mePlayer ? mePlayer.maxHp : 100;
  const displayArmor = subMode === 'friend_pvp' && mePlayer ? mePlayer.armor : soloArmor;
  const displayMaxArmor = subMode === 'friend_pvp' && mePlayer ? mePlayer.maxArmor : 60;

  return (
    <div className="relative w-full h-full bg-[#090b0f] overflow-hidden select-none">
      {/* Live Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Fallback grid tint if camera is unavailable */}
      {!cameraReady && (
        <div className="absolute inset-0 bg-gradient-to-b from-slate-900 via-[#0d131f] to-slate-950 flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md text-center rounded-xl bg-[#090b0f]/90 border border-amber-500/35 p-4">
            <Camera className="w-7 h-7 text-amber-400 mx-auto mb-2" />
            <div className="text-sm font-bold text-white">Visor Táctico de Cámara RA</div>
            <p className="text-xs text-slate-300 mt-1">
              {cameraError || 'Activando cámara trasera para detectar obstáculos reales...'}
            </p>
          </div>
        </div>
      )}

      {/* Detected Real-World Cover Overlays */}
      {subMode === 'solo_cover' &&
        coverZones.map((z) => (
          <div
            key={z.id}
            className="pointer-events-none absolute border border-emerald-400/50 bg-emerald-500/5 rounded-sm"
            style={{
              left: `${(z.nx - z.nw / 2) * 100}%`,
              top: `${z.ny * 100}%`,
              width: `${z.nw * 100}%`,
              height: `${z.nh * 100}%`,
            }}
          >
            <span className="inline-block px-1.5 py-0.5 bg-emerald-500/80 text-slate-950 font-mono-num text-[9px] font-bold">
              {z.label}
            </span>
          </div>
        ))}

      {/* Transparent 3D Weapon + Cover-NPC Canvas */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Red Damage Vignette */}
      {damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: damageFlash * 0.82,
            background: 'radial-gradient(circle at center, transparent 45%, rgba(220,38,38,0.8) 100%)',
          }}
        />
      )}

      {/* HUD Layer */}
      <div className="relative z-10 h-full flex flex-col justify-between p-3 sm:p-4 pointer-events-none">
        {/* Top Row */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          {/* Player Vitals */}
          <div className="pointer-events-auto min-w-[185px] rounded-lg bg-[#090b0f]/88 border border-white/15 px-3 py-2.5">
            <div className="text-[10px] font-bold text-amber-400 mb-1">TU OPERADOR (RA)</div>
            <div className="flex items-center justify-between text-xs text-slate-200 mb-1">
              <span>VIDA</span>
              <span className="font-mono-num font-bold">{displayHp}</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-sm overflow-hidden mb-1.5">
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${Math.max(0, Math.min(100, (displayHp / displayMaxHp) * 100))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-sky-300 mb-1">
              <span>BLINDAJE</span>
              <span className="font-mono-num font-bold">{displayArmor}</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-sky-400"
                style={{ width: `${Math.max(0, Math.min(100, (displayArmor / displayMaxArmor) * 100))}%` }}
              />
            </div>
          </div>

          {/* Center Mode Switch + Friend PvP Room / Stats */}
          <div className="pointer-events-auto flex flex-col items-center gap-2 max-w-md">
            <div className="flex items-center gap-1.5 bg-[#090b0f]/90 border border-white/15 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setSubMode('solo_cover')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                  subMode === 'solo_cover' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                NPCs en Entorno (Solo)
              </button>
              <button
                type="button"
                onClick={() => setSubMode('friend_pvp')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  subMode === 'friend_pvp' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Duelo Amigo (PvP)</span>
              </button>
            </div>

            {subMode === 'solo_cover' ? (
              <div className="px-3.5 py-1.5 rounded-lg bg-[#090b0f]/85 border border-white/15 text-xs text-slate-200 font-mono-num">
                OLEADA RA {soloWave} · BAJAS {soloKills} · {coverZones.length} OBSTÁCULOS DETECTADOS
              </div>
            ) : !pvpRoomCode ? (
              <div className="w-full rounded-xl bg-[#090b0f]/92 border border-sky-500/40 p-3 flex flex-col gap-2">
                <div className="text-xs font-bold text-sky-300">
                  Conecta 2 celulares para dispararse en vida real con blindaje y vida
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => connectFriendDuel('', true)}
                    className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Crear Sala</span>
                  </button>
                  <input
                    type="text"
                    maxLength={8}
                    value={pvpRoomInput}
                    onChange={(e) => setPvpRoomInput(e.target.value.toUpperCase())}
                    placeholder="CÓDIGO"
                    className="w-24 h-9 px-2.5 rounded-lg bg-slate-900 border border-white/15 font-mono-num text-xs uppercase text-white"
                  />
                  <button
                    type="button"
                    disabled={pvpRoomInput.trim().length < 3}
                    onClick={() => connectFriendDuel(pvpRoomInput.trim().toUpperCase(), false)}
                    className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-xs cursor-pointer"
                  >
                    Unirse
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full rounded-xl bg-[#090b0f]/90 border border-sky-500/40 px-3.5 py-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(pvpRoomCode).catch(() => {});
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 font-mono-num font-bold text-sky-300 cursor-pointer"
                  >
                    <span>SALA {pvpRoomCode}</span>
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                  <span className="text-slate-400 font-mono-num">
                    {pvpPlayers.length}/4 en sala
                  </span>
                </div>

                {friendPlayer ? (
                  <div>
                    <div className="flex items-center justify-between text-xs text-white font-semibold mb-1">
                      <span>RIVAL: {friendPlayer.name}</span>
                      <span className="font-mono-num text-xs">
                        {friendPlayer.hp} HP · {friendPlayer.armor} BLIND
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-red-500"
                          style={{
                            width: `${Math.max(0, Math.min(100, (friendPlayer.hp / friendPlayer.maxHp) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-sky-400"
                          style={{
                            width: `${Math.max(0, Math.min(100, (friendPlayer.armor / friendPlayer.maxArmor) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-300">
                    Esperando a que tu amigo se una con el código {pvpRoomCode}...
                  </div>
                )}

                <div className="text-[11px] text-slate-300">{duelFeed}</div>
              </div>
            )}
          </div>

          {/* Top Right Controls */}
          <div className="pointer-events-auto flex items-center gap-2">
            {subMode === 'friend_pvp' && (
              <button
                type="button"
                onClick={() => {
                  if (videoRef.current && scannerRef.current) {
                    const rgb = scannerRef.current.sampleCenterRgb(videoRef.current);
                    if (rgb) {
                      setCalibratedRgb(rgb);
                      setDuelFeed('Chaleco/ropa de tu amigo calibrado para mayor precisión de impacto.');
                    }
                  }
                }}
                className="h-10 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Target className="w-4 h-4" />
                <span className="hidden sm:inline">Calibrar Rival</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMute}
              className="h-10 w-10 rounded-lg bg-[#090b0f]/88 border border-white/15 flex items-center justify-center text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onExit}
              className="h-10 px-3 rounded-lg bg-[#090b0f]/88 border border-white/15 flex items-center gap-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        {/* Center AR Crosshair */}
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
          <div className="relative w-14 h-14 flex items-center justify-center">
            <div
              className={`w-2 h-2 rounded-full ${
                subMode === 'friend_pvp' && lockInfo.locked ? 'bg-red-500 scale-125' : 'bg-amber-400'
              }`}
            />
            <div
              className={`absolute inset-1 rounded-full border-2 ${
                subMode === 'friend_pvp' && lockInfo.locked
                  ? 'border-red-400/90'
                  : 'border-white/55'
              }`}
            />
            {subMode === 'friend_pvp' && friendPlayer && (
              <div className="absolute -bottom-6 whitespace-nowrap px-2 py-0.5 rounded bg-[#090b0f]/85 text-[10px] font-bold text-amber-300">
                {lockInfo.locked ? 'OBJETIVO EN MIRA — DISPARA' : 'APUNTA A TU AMIGO'}
              </div>
            )}
            {hitMarker !== 'none' && (
              <svg viewBox="0 0 36 36" className="absolute inset-0 w-full h-full">
                <g
                  stroke={hitMarker === 'kill' ? '#ef4444' : hitMarker === 'headshot' ? '#f59e0b' : '#ffffff'}
                  strokeWidth="2.5"
                >
                  <line x1="7" y1="7" x2="13" y2="13" />
                  <line x1="29" y1="7" x2="23" y2="13" />
                  <line x1="7" y1="29" x2="13" y2="23" />
                  <line x1="29" y1="29" x2="23" y2="23" />
                </g>
              </svg>
            )}
          </div>
        </div>

        {/* Bottom Controls */}
        <div className="flex items-end justify-between gap-3">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => swapActionRef.current?.('primary')}
              className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                activeSlot === 'primary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#090b0f]/85 text-slate-200 border-white/15'
              }`}
            >
              {getShortWeaponName(progress.primaryWeapon)}
            </button>
            <button
              type="button"
              onClick={() => swapActionRef.current?.('secondary')}
              className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                activeSlot === 'secondary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#090b0f]/85 text-slate-200 border-white/15'
              }`}
            >
              {getShortWeaponName(progress.secondaryWeapon)}
            </button>
          </div>

          <div className="pointer-events-auto flex items-end gap-2.5">
            <div className="rounded-lg bg-[#090b0f]/88 border border-white/15 px-3 py-2 text-right">
              <div className="text-[11px] text-slate-300">
                {WEAPONS[activeSlot === 'primary' ? progress.primaryWeapon : progress.secondaryWeapon].name}
              </div>
              <div className="font-mono-num text-xl font-bold text-white leading-tight">
                {isReloading ? 'RECARGANDO...' : `${ammo} / ${maxAmmo}`}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => reloadActionRef.current?.()}
                className="h-11 px-3 rounded-lg bg-[#090b0f]/88 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Recargar</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAds((v) => !v)}
                className={`h-11 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  isAds
                    ? 'bg-sky-500 text-slate-950 border-sky-300'
                    : 'bg-[#090b0f]/88 text-white border-white/15'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mira</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => fireActionRef.current?.()}
              className="w-[84px] h-[84px] sm:w-[94px] sm:h-[94px] rounded-full bg-red-600/92 active:bg-red-500 border-2 border-red-300 shadow-[0_0_24px_rgba(239,68,68,0.45)] flex flex-col items-center justify-center text-white font-display font-bold text-xs cursor-pointer"
            >
              <Crosshair className="w-6 h-6 mb-0.5" />
              <span>DISPARAR</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
