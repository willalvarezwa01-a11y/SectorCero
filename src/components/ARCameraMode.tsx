import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Check,
  Compass,
  Copy,
  Crosshair,
  Home,
  Play,
  Radio,
  RefreshCw,
  RotateCw,
  Search,
  Shield,
  Target,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { computeWeaponStats, WEAPONS } from '../data/weapons';
import {
  ARCameraScanner,
  ARFloorEstimate,
  ARObstacleFeature,
  CrosshairLockResult,
  TargetSampleRgb,
} from '../engine/arScanner';
import { audioSynth } from '../engine/audioSynth';
import { buildEnemy3D, BuiltEnemy } from '../engine/enemyBuilder';
import { createProceduralTextures } from '../engine/proceduralTextures';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { PlayerProgress, WeaponId } from '../types/game';
import {
  checkServerHealth,
  fetchPublicRooms,
  MultiplayerClient,
  NetPlayer,
  PublicRoomSummary,
  resolveHttpUrl,
  scanHotspotServers,
  ServerEvent,
  ServerHealthStatus,
} from '../utils/multiplayerClient';
import { getShortWeaponName } from './MissionHUD';

interface ARCameraModeProps {
  progress: PlayerProgress;
  muted: boolean;
  onToggleMute: () => void;
  onUpdateProgress?: (next: PlayerProgress) => void;
  onSaveRewards: (creditsEarned: number, xpEarned: number) => void;
  onExit: () => void;
}

type ARSubMode = 'solo_cover' | 'friend_pvp';
type WeaponSlot = 'primary' | 'secondary' | 'rpg';

interface ARRoamingEnemy {
  id: string;
  built: BuiltEnemy;
  hp: number;
  maxHp: number;
  alive: boolean;
  pos: THREE.Vector3;
  waypoint: THREE.Vector3;
  state: 'patrol' | 'cover' | 'telegraph';
  stateTimer: number;
  walkPhase: number;
  speed: number;
  hitFlash: number;
}

interface ProjectedEnemyHud {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  onScreen: boolean;
  side: 'left' | 'right';
}

interface VRObstacleBox {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

const VR_COVER_BOXES: VRObstacleBox[] = [
  { x: -3.2, z: -4.8, w: 1.5, h: 1.15, d: 0.7 },
  { x: 3.1, z: -5.2, w: 1.5, h: 1.15, d: 0.7 },
  { x: 0, z: -7.2, w: 2.2, h: 1.35, d: 0.8 },
  { x: -5.2, z: -1.5, w: 1.3, h: 1.25, d: 1.3 },
  { x: 5.2, z: -1.5, w: 1.3, h: 1.25, d: 1.3 },
];

export function ARCameraMode({
  progress,
  muted,
  onToggleMute,
  onUpdateProgress,
  onSaveRewards,
  onExit,
}: ARCameraModeProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const scannerRef = useRef<ARCameraScanner | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);

  const [subMode, setSubMode] = useState<ARSubMode>('solo_cover');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const cameraReadyRef = useRef(false);
  cameraReadyRef.current = cameraReady;

  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [gyroActive, setGyroActive] = useState(false);

  const [roundStarted, setRoundStarted] = useState(false);
  const roundStartedRef = useRef(false);
  roundStartedRef.current = roundStarted;

  const [floorLocked, setFloorLocked] = useState(false);
  const floorLockedRef = useRef(false);
  floorLockedRef.current = floorLocked;

  const [floorInfo, setFloorInfo] = useState<ARFloorEstimate>({
    detected: false,
    floorHorizonNy: 0.68,
    floorWorldY: -1.42,
    panDeltaX: 0,
    panDeltaY: 0,
    confidence: 0,
  });
  const [obstacles, setObstacles] = useState<ARObstacleFeature[]>([]);
  const [projectedEnemies, setProjectedEnemies] = useState<ProjectedEnemyHud[]>([]);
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

  const [activeSlot, setActiveSlot] = useState<WeaponSlot>('primary');
  const activeSlotRef = useRef<WeaponSlot>('primary');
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

  const [pvpRoomInput, setPvpRoomInput] = useState('');
  const [pvpRoomCode, setPvpRoomCode] = useState<string | null>(null);
  const [pvpStatus, setPvpStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [arServerUrl, setArServerUrl] = useState(progress.serverUrl || '');
  const [arServerHealth, setArServerHealth] = useState<ServerHealthStatus | null>(null);
  const [scanningArHotspot, setScanningArHotspot] = useState(false);
  const [pvpError, setPvpError] = useState<string | null>(null);
  const [publicArRooms, setPublicArRooms] = useState<PublicRoomSummary[]>([]);
  const [practiceBotOn, setPracticeBotOn] = useState(true);
  const practiceBotOnRef = useRef(true);
  practiceBotOnRef.current = practiceBotOn;
  const [practiceHits, setPracticeHits] = useState(0);
  const [myId, setMyId] = useState('');
  const [pvpPlayers, setPvpPlayers] = useState<NetPlayer[]>([]);
  const [duelFeed, setDuelFeed] = useState<string>('Sala lista. Apunta y dispara.');
  const [damageFlash, setDamageFlash] = useState(0);
  const [hitMarker, setHitMarker] = useState<'none' | 'normal' | 'headshot' | 'kill'>('none');
  const [copied, setCopied] = useState(false);
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });

  const startRoundActionRef = useRef<(() => void) | null>(null);
  const stopRoundActionRef = useRef<(() => void) | null>(null);
  const setFiringActionRef = useRef<((firing: boolean) => void) | null>(null);
  const setMoveStickRef = useRef<((dx: number, dy: number) => void) | null>(null);
  const stickPointerRef = useRef<{ id: number | null; cx: number; cy: number }>({
    id: null,
    cx: 0,
    cy: 0,
  });
  const nudgeAimActionRef = useRef<((dx: number, dy: number) => void) | null>(null);
  const recenterGyroActionRef = useRef<(() => void) | null>(null);
  const toggleFloorLockActionRef = useRef<(() => void) | null>(null);
  const reloadActionRef = useRef<(() => void) | null>(null);
  const swapActionRef = useRef<((slot: WeaponSlot) => void) | null>(null);
  const fireDragRef = useRef<{ id: number | null; lastX: number; lastY: number }>({
    id: null,
    lastX: 0,
    lastY: 0,
  });

  const subModeRef = useRef<ARSubMode>('solo_cover');
  subModeRef.current = subMode;
  const pvpRoomCodeRef = useRef<string | null>(null);
  pvpRoomCodeRef.current = pvpRoomCode;
  const myIdRef = useRef('');
  myIdRef.current = myId;
  const pvpPlayersRef = useRef<NetPlayer[]>([]);
  pvpPlayersRef.current = pvpPlayers;

  const requestGyroPermission = useCallback(async () => {
    try {
      const devOrient = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (devOrient && typeof devOrient.requestPermission === 'function') {
        const res = await devOrient.requestPermission();
        if (res === 'granted') setGyroActive(true);
      }
    } catch {
      // Non-iOS browsers emit deviceorientation directly
    }
  }, []);

  const startCamera = useCallback(async (mode: 'environment' | 'user') => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraReady(false);
      setCameraError('Navegador sin acceso a cámara — Modo VR 360° activo.');
      return;
    }

    setCameraStarting(true);
    setCameraError(null);

    const attempts: MediaStreamConstraints[] = [
      {
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      },
      { video: { facingMode: mode }, audio: false },
      { video: true, audio: false },
    ];

    let acquired: MediaStream | null = null;
    for (const constraints of attempts) {
      try {
        acquired = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch {
        // Try fallback
      }
    }

    setCameraStarting(false);

    if (!acquired) {
      setCameraReady(false);
      setCameraError(
        'Cámara bloqueada en este visor — jugando en Entorno VR 360° (abre en pestaña directa o APK para usar la cámara).'
      );
      return;
    }

    streamRef.current = acquired;
    const vid = videoRef.current;
    if (vid) {
      vid.srcObject = acquired;
      vid.setAttribute('playsinline', 'true');
      vid.muted = true;
      try {
        await vid.play();
      } catch {
        // Will play on tap
      }
    }
    setCameraReady(true);
  }, []);

  useEffect(() => {
    startCamera(facingMode);
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode, startCamera]);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialAspect = container.clientWidth / Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(
      initialAspect < 1 ? 74 : 62,
      initialAspect,
      0.08,
      120
    );
    scene.add(camera);

    const hemi = new THREE.HemisphereLight(0xa5d8ff, 0x1f2937, 1.35);
    const dir = new THREE.DirectionalLight(0xfff1d6, 1.55);
    dir.position.set(5, 11, 6);
    scene.add(hemi, dir);

    const textures = createProceduralTextures();
    const scanner = new ARCameraScanner();
    scannerRef.current = scanner;

    // 1. AR Holographic Floor Reference (shown when real camera IS streaming)
    const arFloorGroup = new THREE.Group();
    const floorGrid = new THREE.GridHelper(8, 10, 0x10b981, 0x38bdf8);
    const gridMats = Array.isArray(floorGrid.material) ? floorGrid.material : [floorGrid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.28;
    });
    const floorRingGeo = new THREE.RingGeometry(0.92, 1.02, 42);
    floorRingGeo.rotateX(-Math.PI / 2);
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRing.position.set(0, 0.015, -3.8);
    floorGrid.position.set(0, 0, -3.8);
    arFloorGroup.add(floorGrid, floorRing);
    arFloorGroup.position.y = -1.42;
    scene.add(arFloorGroup);

    // 2. Full 360° Sunlit Daytime VR Tactical Valley (shown seamlessly whenever camera is unavailable!)
    const vrArenaGroup = new THREE.Group();
    const vrGeos: THREE.BufferGeometry[] = [];
    const vrMats: THREE.Material[] = [];

    const vrFloorMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      roughness: 0.9,
      metalness: 0.03,
    });
    const vrWallMat = new THREE.MeshStandardMaterial({
      map: textures.concrete,
      roughness: 0.85,
      metalness: 0.08,
    });
    const vrCrateMat = new THREE.MeshStandardMaterial({
      map: textures.corrugatedBlue,
      roughness: 0.55,
      metalness: 0.45,
    });
    const vrWoodMat = new THREE.MeshStandardMaterial({
      map: textures.woodCrate,
      roughness: 0.82,
    });
    const vrTrunkMat = new THREE.MeshStandardMaterial({ color: 0x593e25, roughness: 0.9 });
    const vrLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a2c, roughness: 0.84 });
    const vrNeonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    vrMats.push(vrFloorMat, vrWallMat, vrCrateMat, vrWoodMat, vrTrunkMat, vrLeafMat, vrNeonMat);

    const vrFloorGeo = new THREE.CircleGeometry(46, 48);
    vrFloorGeo.rotateX(-Math.PI / 2);
    vrGeos.push(vrFloorGeo);
    const vrFloorMesh = new THREE.Mesh(vrFloorGeo, vrFloorMat);
    vrArenaGroup.add(vrFloorMesh);

    const vrRingGeo = new THREE.RingGeometry(8.5, 8.8, 48);
    vrRingGeo.rotateX(-Math.PI / 2);
    vrGeos.push(vrRingGeo);
    const vrZoneRing = new THREE.Mesh(vrRingGeo, vrNeonMat);
    vrZoneRing.position.y = 0.02;
    vrArenaGroup.add(vrZoneRing);

    // Trees & natural perimeter around the sunlit 360° VR valley
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 2.8, 8);
    const crownGeo = new THREE.DodecahedronGeometry(1.8, 1);
    const hillGeo = new THREE.ConeGeometry(8, 7, 7);
    vrGeos.push(trunkGeo, crownGeo, hillGeo);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const px = Math.cos(ang) * (15 + (i % 3) * 3.5);
      const pz = Math.sin(ang) * (15 + (i % 3) * 3.5);
      const trunk = new THREE.Mesh(trunkGeo, vrTrunkMat);
      trunk.position.set(px, 1.4, pz);
      const crown = new THREE.Mesh(crownGeo, vrLeafMat);
      crown.position.set(px, 3.6, pz);
      const hill = new THREE.Mesh(hillGeo, vrLeafMat);
      hill.position.set(Math.cos(ang) * 34, 3.2, Math.sin(ang) * 34);
      vrArenaGroup.add(trunk, crown, hill);
    }

    // Tactical VR cover barriers & crates around the player
    const vrShootableObstacles: THREE.Object3D[] = [vrFloorMesh];
    for (let i = 0; i < VR_COVER_BOXES.length; i++) {
      const b = VR_COVER_BOXES[i];
      const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
      vrGeos.push(geo);
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? vrCrateMat : vrWoodMat);
      mesh.position.set(b.x, b.h / 2, b.z);
      vrArenaGroup.add(mesh);
      vrShootableObstacles.push(mesh);
    }

    // Bright Daytime Sky Dome for VR mode
    const domeGeo = new THREE.SphereGeometry(68, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x7bc4f2,
      side: THREE.BackSide,
    });
    vrGeos.push(domeGeo);
    vrMats.push(domeMat);
    vrArenaGroup.add(new THREE.Mesh(domeGeo, domeMat));

    vrArenaGroup.position.y = -1.5;
    scene.add(vrArenaGroup);

    // Weapon slots (Primary + Secondary + RPG-7!)
    const slots: Record<WeaponSlot, WeaponId> = {
      primary: progress.primaryWeapon,
      secondary: progress.secondaryWeapon,
      rpg: 'rpg7',
    };
    const slotStats = {
      primary: computeWeaponStats(slots.primary, progress.weaponConfigs[slots.primary]),
      secondary: computeWeaponStats(slots.secondary, progress.weaponConfigs[slots.secondary]),
      rpg: computeWeaponStats('rpg7', progress.weaponConfigs.rpg7),
    };
    const slotAmmo: Record<WeaponSlot, number> = {
      primary: slotStats.primary.magSize,
      secondary: slotStats.secondary.magSize,
      rpg: slotStats.rpg.magSize,
    };
    setAmmo(slotAmmo.primary);
    setMaxAmmo(slotStats.primary.magSize);

    let builtWeapon: BuiltWeapon | null = null;
    let muzzleFlash: THREE.Mesh | null = null;
    let muzzleLight: THREE.PointLight | null = null;

    // Relaxed hipfire carry when !ads (lower and tucked right so it is NOT permanently aiming!)
    const getWeaponBaseOffset = (ads: boolean) => {
      const portrait = container.clientWidth < container.clientHeight;
      if (ads) return new THREE.Vector3(0, -0.155, portrait ? -0.34 : -0.3);
      return portrait
        ? new THREE.Vector3(0.2, -0.31, -0.45)
        : new THREE.Vector3(0.29, -0.28, -0.44);
    };

    const mountWeapon = (slot: WeaponSlot) => {
      if (builtWeapon) {
        camera.remove(builtWeapon.root);
        builtWeapon.dispose();
      }
      const wId = slots[slot];
      builtWeapon = buildWeapon3D(wId, progress.weaponConfigs[wId], textures, true);
      builtWeapon.root.position.copy(getWeaponBaseOffset(false));
      camera.add(builtWeapon.root);

      const flashGeo = new THREE.SphereGeometry(wId === 'rpg7' ? 0.08 : 0.055, 8, 8);
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.92,
      });
      muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlash.visible = false;
      builtWeapon.muzzlePoint.add(muzzleFlash);

      muzzleLight = new THREE.PointLight(0xffaa44, 0, 6);
      builtWeapon.muzzlePoint.add(muzzleLight);
    };
    mountWeapon('primary');

    // Invisible 3D Depth Occluders for real camera obstacles
    const occluderMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
    });
    const occluderGeo = new THREE.PlaneGeometry(1, 1);
    const occluderMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(occluderGeo, occluderMat);
      m.renderOrder = -1;
      m.visible = false;
      scene.add(m);
      occluderMeshes.push(m);
    }

    const soloNpcs: ARRoamingEnemy[] = [];
    const shootableNpcMeshes: THREE.Object3D[] = [];
    let currentWave = 1;
    let playerSoloHp = 100;
    let playerSoloArmor = 60;
    let totalKills = 0;
    let currentFloorY = -1.42;
    let latestObstacles: ARObstacleFeature[] = [];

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

    const clearSoloNpcs = () => {
      for (const npc of soloNpcs) {
        scene.remove(npc.built.root);
        npc.built.dispose();
      }
      soloNpcs.length = 0;
      shootableNpcMeshes.length = 0;
    };

    const projectScreenToWorld = (nx: number, ny: number, depth: number): THREE.Vector3 => {
      const ndcX = nx * 2 - 1;
      const ndcY = -(ny * 2 - 1);
      const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
      const dirVec = v.sub(camera.position).normalize();
      return camera.position.clone().add(dirVec.multiplyScalar(depth));
    };

    const pickArenaWaypoint = (floorY: number): THREE.Vector3 => {
      if (cameraReadyRef.current) {
        // Real AR camera: roam strictly across the visible foreground/midground floor
        const wx = (Math.random() - 0.5) * 4.4;
        const wz = -(2.9 + Math.random() * 2.3);
        return new THREE.Vector3(wx, floorY, wz);
      }
      // 360° VR Arena: roam across the full tactical yard!
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 1.7;
      const radius = 3.8 + Math.random() * 4.8;
      return new THREE.Vector3(Math.sin(ang) * radius, floorY, -Math.cos(ang) * radius);
    };

    const syncOccluders = (obsList: ARObstacleFeature[]) => {
      for (let i = 0; i < occluderMeshes.length; i++) {
        const occ = occluderMeshes[i];
        const o = obsList[i];
        if (!o || !cameraReadyRef.current || subModeRef.current !== 'solo_cover') {
          occ.visible = false;
          continue;
        }
        const topW = projectScreenToWorld(o.nx, o.ny, o.depthEst - 0.35);
        const botW = projectScreenToWorld(o.nx, o.ny + o.nh, o.depthEst - 0.35);
        const leftW = projectScreenToWorld(o.nx - o.nw / 2, o.ny, o.depthEst - 0.35);
        const rightW = projectScreenToWorld(o.nx + o.nw / 2, o.ny, o.depthEst - 0.35);
        occ.position.copy(topW).lerp(botW, 0.5);
        occ.scale.set(
          Math.max(0.5, leftW.distanceTo(rightW)),
          Math.max(0.5, topW.distanceTo(botW)),
          1
        );
        occ.lookAt(camera.position);
        occ.visible = true;
      }
    };

    const spawnSoloWave = (wave: number) => {
      clearSoloNpcs();
      const count = Math.min(6, 2 + Math.floor((wave + 1) / 2));

      for (let i = 0; i < count; i++) {
        const role =
          wave >= 4 && i === 0 ? 'commander' : wave >= 3 && i === 0 ? 'heavy' : i % 2 === 1 ? 'sniper' : 'assault';
        const id = `ar_w${wave}_${i}`;
        const built = buildEnemy3D(id, role, textures, 'citadel_rooftop');

        const isCam = cameraReadyRef.current;
        const spawnX = isCam
          ? (i - (count - 1) / 2) * 1.35 + (Math.random() - 0.5) * 0.35
          : (i - (count - 1) / 2) * 1.9 + (Math.random() - 0.5) * 0.5;
        const spawnZ = isCam ? -(3.3 + (i % 2) * 1.05) : -(4.8 + (i % 2) * 1.6);
        const spawnPos = new THREE.Vector3(spawnX, currentFloorY, spawnZ);
        built.root.position.copy(spawnPos);
        built.root.scale.setScalar(isCam ? 0.72 : 0.92);
        scene.add(built.root);

        const hpVal = (role === 'commander' ? 210 : role === 'heavy' ? 145 : 92) + wave * 18;
        soloNpcs.push({
          id,
          built,
          hp: hpVal,
          maxHp: hpVal,
          alive: true,
          pos: spawnPos,
          waypoint: pickArenaWaypoint(currentFloorY),
          state: 'patrol',
          stateTimer: 1.4 + Math.random() * 1.6,
          walkPhase: Math.random() * Math.PI * 2,
          speed: role === 'heavy' ? 1.25 : 1.9,
          hitFlash: 0,
        });
      }
      rebuildNpcMeshes();
    };

    // 3D Rival / Practice Bot in Duelo Amigo (renders live friend in VR OR Bot de Práctica RA while waiting!)
    let vrFriendAvatar: { id: string; built: BuiltEnemy; meshes: THREE.Object3D[]; hitFlash: number; hp: number } | null = null;
    let practiceBotAngle = 0;
    const ensureVrFriendAvatar = (friend: NetPlayer | undefined) => {
      const showFriend = Boolean(friend && friend.alive && subModeRef.current === 'friend_pvp' && !cameraReadyRef.current);
      const showPracticeBot = Boolean(
        !friend &&
          subModeRef.current === 'friend_pvp' &&
          Boolean(pvpRoomCodeRef.current) &&
          practiceBotOnRef.current
      );

      if (!showFriend && !showPracticeBot) {
        if (vrFriendAvatar) {
          vrFriendAvatar.built.root.visible = false;
        }
        return;
      }

      const targetId = showFriend && friend ? friend.id : 'ar_practice_bot';
      if (!vrFriendAvatar || vrFriendAvatar.id !== targetId) {
        if (vrFriendAvatar) {
          scene.remove(vrFriendAvatar.built.root);
          vrFriendAvatar.built.dispose();
        }
        const built = buildEnemy3D(targetId, 'assault', textures, 'citadel_rooftop');
        built.hitMaterials.forEach((m) => m.color.setHex(showFriend ? 0xef4444 : 0x38bdf8));
        built.root.position.set(0, currentFloorY, -5.2);
        built.root.lookAt(camera.position.x, currentFloorY, camera.position.z);
        scene.add(built.root);
        const meshes: THREE.Object3D[] = [];
        built.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && obj.userData?.enemyId) {
            meshes.push(obj);
          }
        });
        vrFriendAvatar = { id: targetId, built, meshes, hitFlash: 0, hp: 100 };
      }
      vrFriendAvatar.built.root.visible = true;
      vrFriendAvatar.built.root.position.y = currentFloorY;
    };

    // Tracers, Rockets & Explosions for AR/VR including RPG-7!
    const tracers: { mesh: THREE.Mesh; life: number }[] = [];
    const rockets: { mesh: THREE.Mesh; vel: THREE.Vector3; dmg: number; radius: number; life: number }[] = [];
    const explosions: { mesh: THREE.Mesh; light: THREE.PointLight; age: number }[] = [];

    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const rocketGeo = new THREE.CylinderGeometry(0.05, 0.04, 0.36, 8);
    rocketGeo.rotateX(Math.PI / 2);
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0x3f4d36,
      emissive: 0xd97706,
      emissiveIntensity: 0.7,
    });
    const blastGeo = new THREE.SphereGeometry(1, 14, 10);

    // Camera Look State: Hardware Gyroscope + Touch Drag
    let dragYaw = 0;
    let dragPitch = 0;
    let gyroBaseAlpha: number | null = null;
    let gyroYaw = 0;
    let gyroPitch = 0;
    let hasGyroData = false;

    const onDeviceOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;
      if (!hasGyroData) {
        hasGyroData = true;
        setGyroActive(true);
      }
      if (gyroBaseAlpha === null) {
        gyroBaseAlpha = ev.alpha;
      }
      // Compute shortest angular delta around 360° compass
      let deltaAlpha = ev.alpha - gyroBaseAlpha;
      if (deltaAlpha > 180) deltaAlpha -= 360;
      if (deltaAlpha < -180) deltaAlpha += 360;

      const isLandscape = window.innerWidth > window.innerHeight;
      const rawPitchDeg = isLandscape ? Math.abs(ev.gamma) - 84 : ev.beta - 84;
      gyroYaw = THREE.MathUtils.degToRad(deltaAlpha);
      gyroPitch = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(rawPitchDeg) * 0.85, -0.78, 0.7);
    };
    window.addEventListener('deviceorientation', onDeviceOrientation, true);

    recenterGyroActionRef.current = () => {
      gyroBaseAlpha = null;
      dragYaw = 0;
      dragPitch = 0;
    };

    toggleFloorLockActionRef.current = () => {
      if (floorLockedRef.current) {
        setFloorLocked(false);
        return;
      }
      // Lock floor Y precisely where the center crosshair aims (or natural standing height if looking level)
      const aimAngle = camera.rotation.x < -0.16 ? camera.rotation.x : -0.36;
      currentFloorY = THREE.MathUtils.clamp(3.5 * Math.tan(aimAngle), -1.88, -0.78);
      arFloorGroup.position.y = currentFloorY;
      for (const npc of soloNpcs) {
        npc.pos.y = currentFloorY;
        npc.waypoint.y = currentFloorY;
        npc.built.root.position.y = currentFloorY;
      }
      setFloorLocked(true);
    };

    let dragPointerId: number | null = null;
    let dragLastX = 0;
    let dragLastY = 0;
    let isFiring = false;
    let fireCooldown = 0;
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
      tracers.push({ mesh, life: 0.075 });
    };

    const damageNpc = (npc: ARRoamingEnemy, dmg: number, isHead: boolean) => {
      if (!npc.alive) return;
      npc.hp -= dmg;
      npc.hitFlash = 0.14;
      if (npc.hp <= 0) {
        npc.alive = false;
        scene.remove(npc.built.root);
        npc.built.dispose();
        totalKills += 1;
        setSoloKills(totalKills);
        onSaveRewards(28, 34);
        setHitMarker('kill');
        audioSynth.playHitConfirm(true, true);
        rebuildNpcMeshes();

        if (soloNpcs.every((n) => !n.alive)) {
          currentWave += 1;
          setSoloWave(currentWave);
          spawnSoloWave(currentWave);
        }
      } else {
        setHitMarker(isHead ? 'headshot' : 'normal');
        audioSynth.playHitConfirm(isHead, false);
      }
      window.setTimeout(() => setHitMarker('none'), 150);
    };

    const spawnExplosion = (center: THREE.Vector3, radius: number, dmg: number) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff7a18,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(blastGeo, mat);
      mesh.position.copy(center);
      mesh.scale.setScalar(0.5);
      const light = new THREE.PointLight(0xff7722, 14, 16);
      light.position.copy(center);
      scene.add(mesh, light);
      explosions.push({ mesh, light, age: 0 });
      audioSynth.playExplosion();

      for (const npc of [...soloNpcs]) {
        if (!npc.alive) continue;
        const d = npc.pos.distanceTo(center);
        if (d <= radius) {
          damageNpc(npc, Math.round(dmg * Math.max(0.45, 1 - d / radius)), false);
        }
      }
    };

    startRoundActionRef.current = () => {
      requestGyroPermission();
      gyroBaseAlpha = null;
      currentWave = 1;
      playerSoloHp = 100;
      playerSoloArmor = 60;
      totalKills = 0;
      setSoloWave(1);
      setSoloHp(100);
      setSoloArmor(60);
      setSoloKills(0);
      setRoundStarted(true);
      spawnSoloWave(1);
    };

    stopRoundActionRef.current = () => {
      setRoundStarted(false);
      isFiring = false;
      clearSoloNpcs();
    };

    const fireOnce = () => {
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
      fireCooldown = 60 / stats.fireRateRpm;
      flashTimer = 0.055;
      kickZ = 0.055;
      recoilPitch = Math.min(0.085, recoilPitch + stats.recoilKick * 0.008);
      audioSynth.playGunshot(slots[slot], stats.suppressed);

      const muzzlePos = new THREE.Vector3();
      if (builtWeapon) builtWeapon.muzzlePoint.getWorldPosition(muzzlePos);

      if (subModeRef.current === 'friend_pvp') {
        const aimEnd = camera.position
          .clone()
          .add(new THREE.Vector3(0, 0, -14).applyQuaternion(camera.quaternion));
        spawnTracer(muzzlePos, aimEnd);

        const enemyFriend = pvpPlayersRef.current.find((p) => p.id !== myIdRef.current && p.alive);
        if (vrFriendAvatar && vrFriendAvatar.built.root.visible) {
          const rDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
          raycaster.set(camera.position, rDir);
          const hits = raycaster.intersectObjects(vrFriendAvatar.meshes, false);
          if (hits.length > 0) {
            const isHeadshot = hits[0].object.userData?.hitbox === 'head';
            vrFriendAvatar.hitFlash = 0.14;
            if (enemyFriend && mpClientRef.current && pvpRoomCodeRef.current) {
              mpClientRef.current.send({
                type: 'ar_hit',
                targetId: enemyFriend.id,
                damage: stats.damage,
                isHeadshot,
                armorPen: stats.armorPenetration,
              });
            } else {
              vrFriendAvatar.hp -= Math.round(stats.damage * (isHeadshot ? 1.6 : 1));
              setPracticeHits((h) => h + 1);
              if (vrFriendAvatar.hp <= 0) {
                vrFriendAvatar.hp = 100;
                onSaveRewards(20, 25);
                setDuelFeed('¡Bot de práctica abatido! Reapareciendo...');
                setHitMarker('kill');
                audioSynth.playHitConfirm(true, true);
              } else {
                setHitMarker(isHeadshot ? 'headshot' : 'normal');
                audioSynth.playHitConfirm(isHeadshot, false);
              }
              window.setTimeout(() => setHitMarker('none'), 160);
              return;
            }
            setHitMarker(isHeadshot ? 'headshot' : 'normal');
            window.setTimeout(() => setHitMarker('none'), 160);
            audioSynth.playHitConfirm(isHeadshot);
            return;
          }
        }

        if (mpClientRef.current && pvpRoomCodeRef.current && enemyFriend && cameraReadyRef.current && videoRef.current) {
          const lock = scanner.scoreCrosshairTarget(videoRef.current, calibratedRgbRef.current);
          const hitConfirmed = lock.locked || lock.confidence >= 0.28;
          if (hitConfirmed) {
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
      } else if (stats.isExplosive) {
        const dirVec = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        const rocket = new THREE.Mesh(rocketGeo, rocketMat);
        rocket.position.copy(muzzlePos);
        rocket.lookAt(muzzlePos.clone().add(dirVec));
        scene.add(rocket);
        rockets.push({
          mesh: rocket,
          vel: dirVec.multiplyScalar(32),
          dmg: stats.damage,
          radius: stats.blastRadius || 5.8,
          life: 2.5,
        });
      } else {
        const spreadRad = THREE.MathUtils.degToRad(isAdsRef.current ? stats.adsSpreadDeg : stats.spreadDeg);
        const activeOccs = occluderMeshes.filter((o) => o.visible);
        const worldBlockers = cameraReadyRef.current ? activeOccs : vrShootableObstacles;
        const targets = [...shootableNpcMeshes, ...worldBlockers];

        for (let p = 0; p < stats.pellets; p++) {
          const sx = (Math.random() - 0.5) * spreadRad;
          const sy = (Math.random() - 0.5) * spreadRad;
          const rDir = new THREE.Vector3(sx, sy, -1).normalize().applyQuaternion(camera.quaternion);
          raycaster.set(camera.position, rDir);
          const hits = raycaster.intersectObjects(targets, false);

          if (hits.length > 0) {
            const hit = hits[0];
            if (p === 0) spawnTracer(muzzlePos, hit.point);
            const eId = hit.object.userData?.enemyId as string | undefined;
            if (eId) {
              const npc = soloNpcs.find((n) => n.id === eId && n.alive);
              if (npc) {
                const isHead = hit.object.userData?.hitbox === 'head';
                const coverMult = npc.state === 'cover' ? 0.55 : 1.0;
                damageNpc(npc, Math.round(stats.damage * (isHead ? 1.85 : 1.0) * coverMult), isHead);
              }
            }
          } else if (p === 0) {
            spawnTracer(muzzlePos, camera.position.clone().add(rDir.multiplyScalar(28)));
          }
        }
      }

      if (slotAmmo[slot] === 0) {
        reloadingLocal = true;
        reloadElapsed = 0;
        setIsReloading(true);
        audioSynth.playReloadStart();
      }
      if (stats.fireMode === 'semi') isFiring = false;
    };

    setFiringActionRef.current = (val) => {
      isFiring = val;
      if (val && fireCooldown <= 0) {
        fireOnce();
      }
    };
    nudgeAimActionRef.current = (dx, dy) => {
      const sens = isAdsRef.current ? 0.0022 : 0.0038;
      dragYaw -= dx * sens;
      dragPitch = THREE.MathUtils.clamp(dragPitch - dy * sens, -0.75, 0.75);
    };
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

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== container && e.target !== renderer.domElement) return;
      if (dragPointerId !== null) return;
      dragPointerId = e.pointerId;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      nudgeAimActionRef.current?.(e.clientX - dragLastX, e.clientY - dragLastY);
      dragLastX = e.clientX;
      dragLastY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId === e.pointerId) dragPointerId = null;
    };
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.fov = aspect < 1 ? 74 : 62;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let animId = 0;
    let prev = performance.now();
    let scanAccum = 0;
    let uiAccum = 0;

    const vrMoveStick = { x: 0, y: 0 };
    setMoveStickRef.current = (dx, dy) => {
      vrMoveStick.x = dx;
      vrMoveStick.y = dy;
    };

    const tick = (now: number) => {
      animId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      // Toggle Real Camera AR floor vs Full 360° VR Tactical Valley
      const isCamLive = cameraReadyRef.current;
      vrArenaGroup.visible = !isCamLive;
      arFloorGroup.visible = isCamLive && subModeRef.current === 'solo_cover';
      vrArenaGroup.position.y = currentFloorY;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = gyroYaw + dragYaw;
      camera.rotation.x = THREE.MathUtils.clamp(gyroPitch + dragPitch + recoilPitch, -0.9, 0.9);

      // Walk around in VR 360° mode with virtual joystick
      if (!isCamLive && (Math.abs(vrMoveStick.x) > 0.05 || Math.abs(vrMoveStick.y) > 0.05)) {
        const yawAngle = camera.rotation.y;
        const speed = 4.6 * dt;
        const dx = (-Math.sin(yawAngle) * vrMoveStick.y + Math.cos(yawAngle) * vrMoveStick.x) * speed;
        const dz = (-Math.cos(yawAngle) * vrMoveStick.y - Math.sin(yawAngle) * vrMoveStick.x) * speed;
        camera.position.x = THREE.MathUtils.clamp(camera.position.x + dx, -11, 11);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z + dz, -11, 11);
      } else if (isCamLive) {
        camera.position.set(0, 0, 0);
      }

      const targetFov = isAdsRef.current
        ? slotStats[activeSlotRef.current].adsFov
        : container.clientWidth < container.clientHeight
        ? 74
        : 62;
      if (Math.abs(camera.fov - targetFov) > 0.15) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 14));
        camera.updateProjectionMatrix();
      }

      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 11));
      kickZ = THREE.MathUtils.lerp(kickZ, 0, Math.min(1, dt * 14));
      if (builtWeapon) {
        const aimingOrFiring = isAdsRef.current || isFiring || flashTimer > 0;
        const target = getWeaponBaseOffset(isAdsRef.current);
        if (!isAdsRef.current) {
          target.y += Math.sin(now * 0.0022) * 0.004;
        }
        builtWeapon.root.position.lerp(target, Math.min(1, dt * 13));
        builtWeapon.root.position.z += kickZ;
        // Relaxed hipfire angle when not aiming so weapon is never stuck in permanent aim!
        const targetRotX = aimingOrFiring ? 0 : -0.07;
        const targetRotY = aimingOrFiring ? 0 : 0.08;
        builtWeapon.root.rotation.x = THREE.MathUtils.lerp(builtWeapon.root.rotation.x, targetRotX, Math.min(1, dt * 12));
        builtWeapon.root.rotation.y = THREE.MathUtils.lerp(builtWeapon.root.rotation.y, targetRotY, Math.min(1, dt * 12));
      }

      if (flashTimer > 0) {
        flashTimer -= dt;
        if (muzzleFlash) muzzleFlash.visible = flashTimer > 0;
        if (muzzleLight) muzzleLight.intensity = flashTimer > 0 ? 7 : 0;
      } else {
        if (muzzleFlash) muzzleFlash.visible = false;
        if (muzzleLight) muzzleLight.intensity = 0;
      }

      fireCooldown = Math.max(0, fireCooldown - dt);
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
      } else if (isFiring && fireCooldown <= 0) {
        fireOnce();
      }

      // Live Camera Floor & Optical Flow Assist (~10 Hz when camera is active)
      scanAccum += dt;
      if (scanAccum >= 0.1 && videoRef.current && isCamLive) {
        scanAccum = 0;
        if (subModeRef.current === 'solo_cover') {
          const { floor, obstacles: obs } = scanner.analyzeEnvironment(
            videoRef.current,
            camera.rotation.x,
            camera.fov
          );
          setFloorInfo(floor);
          setObstacles(obs);
          latestObstacles = obs;
          syncOccluders(obs);

          if (!floorLockedRef.current && floor.detected && floor.confidence >= 0.32) {
            currentFloorY = THREE.MathUtils.clamp(
              THREE.MathUtils.lerp(currentFloorY, floor.floorWorldY, 0.14),
              -1.85,
              -0.95
            );
          }
          arFloorGroup.position.y = currentFloorY;
          floorRingMat.opacity = roundStartedRef.current ? 0.35 : 0.72;
          gridMats.forEach((m) => {
            m.opacity = roundStartedRef.current ? 0.16 : 0.34;
          });

          if (floor.detected && !hasGyroData && dragPointerId === null) {
            dragYaw = Math.max(-1.2, Math.min(1.2, dragYaw - floor.panDeltaX * 0.9));
            dragPitch = Math.max(-0.5, Math.min(0.5, dragPitch + floor.panDeltaY * 0.6));
          }
        } else if (isAdsRef.current || isFiring) {
          // Only scan for target lock when player deliberately aims or shoots (never constant forced aiming!)
          setLockInfo(scanner.scoreCrosshairTarget(videoRef.current, calibratedRgbRef.current));
        }
      } else if (!isCamLive) {
        occluderMeshes.forEach((o) => {
          o.visible = false;
        });
      }

      floorRing.rotation.z = now * 0.0006;

      // Rockets & Explosions
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.life -= dt;
        const step = r.vel.clone().multiplyScalar(dt);
        raycaster.set(r.mesh.position, step.clone().normalize());
        const hits = raycaster.intersectObjects(
          [...shootableNpcMeshes, ...(isCamLive ? [] : vrShootableObstacles)],
          false
        );
        if (hits.length > 0 && hits[0].distance <= step.length() + 0.35) {
          spawnExplosion(hits[0].point, r.radius, r.dmg);
          scene.remove(r.mesh);
          rockets.splice(i, 1);
          continue;
        }
        r.mesh.position.add(step);
        if (r.life <= 0 || r.mesh.position.y <= currentFloorY + 0.1) {
          spawnExplosion(r.mesh.position.clone(), r.radius, r.dmg);
          scene.remove(r.mesh);
          rockets.splice(i, 1);
        }
      }

      for (let i = explosions.length - 1; i >= 0; i--) {
        const ex = explosions[i];
        ex.age += dt;
        const t = ex.age / 0.42;
        ex.mesh.scale.setScalar(0.6 + t * 5.0);
        (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
        ex.light.intensity = Math.max(0, 14 * (1 - t));
        if (t >= 1) {
          scene.remove(ex.mesh, ex.light);
          (ex.mesh.material as THREE.Material).dispose();
          explosions.splice(i, 1);
        }
      }

      // Roaming AR/VR Soldiers + Projected HP Bars & Offscreen Indicators
      const projectedList: ProjectedEnemyHud[] = [];
      const vw = container.clientWidth;
      const vh = container.clientHeight;
      const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);

      if (subModeRef.current === 'solo_cover' && roundStartedRef.current) {
        for (const npc of soloNpcs) {
          if (!npc.alive) continue;
          npc.built.root.visible = true;
          npc.pos.y = currentFloorY;
          npc.waypoint.y = currentFloorY;
          npc.stateTimer -= dt;

          if (npc.state === 'patrol') {
            const toGoal = npc.waypoint.clone().sub(npc.pos);
            toGoal.y = 0;
            if (toGoal.length() < 0.28) {
              const sProj = npc.pos.clone().project(camera);
              const sNx = sProj.x * 0.5 + 0.5;
              const nearRealObs = isCamLive && latestObstacles.some((o) => Math.abs(o.nx - sNx) < 0.14);
              const nearVrObs =
                !isCamLive &&
                VR_COVER_BOXES.some(
                  (b) => Math.hypot(npc.pos.x - b.x, npc.pos.z - b.z) < 1.9
                );
              if ((nearRealObs || nearVrObs) && Math.random() < 0.6) {
                npc.state = 'cover';
                npc.stateTimer = 1.3 + Math.random() * 0.9;
              } else {
                npc.state = 'telegraph';
                npc.stateTimer = 0.85;
              }
            } else {
              toGoal.normalize();
              npc.pos.addScaledVector(toGoal, npc.speed * dt);
              npc.walkPhase += dt * 9.5;
              const swing = Math.sin(npc.walkPhase) * 0.45;
              npc.built.leftLeg.rotation.x = swing;
              npc.built.rightLeg.rotation.x = -swing;
              npc.built.leftArm.rotation.x = -swing * 0.35;
              npc.built.bodyPivot.position.y = THREE.MathUtils.lerp(
                npc.built.bodyPivot.position.y,
                Math.abs(Math.sin(npc.walkPhase)) * 0.035,
                dt * 10
              );
              npc.built.root.lookAt(npc.pos.x + toGoal.x, npc.pos.y, npc.pos.z + toGoal.z);
            }
          } else if (npc.state === 'cover') {
            npc.built.bodyPivot.position.y = THREE.MathUtils.lerp(npc.built.bodyPivot.position.y, -0.46, dt * 9);
            npc.built.leftLeg.rotation.x = THREE.MathUtils.lerp(npc.built.leftLeg.rotation.x, -0.5, dt * 8);
            npc.built.rightLeg.rotation.x = THREE.MathUtils.lerp(npc.built.rightLeg.rotation.x, 0.5, dt * 8);
            npc.built.root.lookAt(camera.position.x, npc.pos.y, camera.position.z);
            if (npc.stateTimer <= 0) {
              npc.state = 'telegraph';
              npc.stateTimer = 0.75;
            }
          } else {
            npc.built.bodyPivot.position.y = THREE.MathUtils.lerp(npc.built.bodyPivot.position.y, 0, dt * 10);
            npc.built.leftLeg.rotation.x = THREE.MathUtils.lerp(npc.built.leftLeg.rotation.x, 0, dt * 8);
            npc.built.rightLeg.rotation.x = THREE.MathUtils.lerp(npc.built.rightLeg.rotation.x, 0, dt * 8);
            npc.built.root.lookAt(camera.position.x, npc.pos.y, camera.position.z);

            if (npc.stateTimer <= 0) {
              npc.built.muzzleFlash.visible = true;
              if (Math.random() < 0.4 && playerSoloHp > 0) {
                const dmg = 8;
                if (playerSoloArmor > 0) {
                  const abs = Math.min(playerSoloArmor, 6);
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
                  setRoundStarted(false);
                  clearSoloNpcs();
                  break;
                }
              }
              npc.state = 'patrol';
              npc.waypoint = pickArenaWaypoint(currentFloorY);
            }
          }

          if (npc.built.laserBeam) {
            npc.built.laserBeam.visible = npc.state === 'telegraph';
          }
          if (npc.state !== 'telegraph' && npc.stateTimer > 0.1) {
            npc.built.muzzleFlash.visible = false;
          }

          npc.built.root.position.copy(npc.pos);

          if (npc.hitFlash > 0) {
            npc.hitFlash -= dt;
            npc.built.hitMaterials.forEach((m) => m.emissive.setHex(0xff5555));
          } else {
            npc.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
          }

          // Project overhead HP bar or offscreen radar side indicator
          const headPos = npc.pos
            .clone()
            .add(new THREE.Vector3(0, 1.82 * npc.built.root.scale.y, 0));
          const toNpc = headPos.clone().sub(camera.position);
          const inFront = toNpc.dot(camForward) > 0.1;
          const proj = headPos.project(camera);
          const sx = (proj.x * 0.5 + 0.5) * vw;
          const sy = (-proj.y * 0.5 + 0.5) * vh;
          const onScreen = inFront && sx >= 16 && sx <= vw - 16 && sy >= 16 && sy <= vh - 16;
          projectedList.push({
            id: npc.id,
            x: sx,
            y: sy,
            hp: npc.hp,
            maxHp: npc.maxHp,
            onScreen,
            side: toNpc.dot(camRight) < 0 ? 'left' : 'right',
          });
        }
      } else {
        for (const npc of soloNpcs) {
          npc.built.root.visible = false;
        }
      }

      uiAccum += dt;
      if (uiAccum >= 0.05) {
        uiAccum = 0;
        setProjectedEnemies(projectedList);
      }

      for (let i = tracers.length - 1; i >= 0; i--) {
        tracers[i].life -= dt;
        if (tracers[i].life <= 0) {
          scene.remove(tracers[i].mesh);
          tracers.splice(i, 1);
        }
      }

      const enemyFriendNow = pvpPlayersRef.current.find((p) => p.id !== myIdRef.current && p.alive);
      ensureVrFriendAvatar(enemyFriendNow);
      if (vrFriendAvatar && vrFriendAvatar.built.root.visible) {
        if (!enemyFriendNow && practiceBotOnRef.current) {
          practiceBotAngle += dt * 0.65;
          const bx = Math.sin(practiceBotAngle) * 2.2;
          const bz = -(4.2 + Math.cos(practiceBotAngle * 1.4) * 1.1);
          vrFriendAvatar.built.root.position.set(bx, currentFloorY, bz);
          vrFriendAvatar.built.root.lookAt(camera.position.x, currentFloorY, camera.position.z);
          const sw = Math.sin(practiceBotAngle * 9) * 0.4;
          vrFriendAvatar.built.leftLeg.rotation.x = sw;
          vrFriendAvatar.built.rightLeg.rotation.x = -sw;
        }
        if (vrFriendAvatar.hitFlash > 0) {
          vrFriendAvatar.hitFlash -= dt;
          vrFriendAvatar.built.hitMaterials.forEach((m) => m.emissive.setHex(0xffffff));
        } else {
          vrFriendAvatar.built.hitMaterials.forEach((m) => m.emissive.setHex(0x000000));
        }
      }

      setDamageFlash((f) => Math.max(0, f - dt * 2.5));
      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('deviceorientation', onDeviceOrientation, true);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      mpClientRef.current?.disconnect();
      clearSoloNpcs();
      if (vrFriendAvatar) {
        scene.remove(vrFriendAvatar.built.root);
        vrFriendAvatar.built.dispose();
      }
      if (builtWeapon) builtWeapon.dispose();
      textures.dispose();
      vrGeos.forEach((g) => g.dispose());
      vrMats.forEach((m) => m.dispose());
      floorRingGeo.dispose();
      floorRingMat.dispose();
      occluderGeo.dispose();
      occluderMat.dispose();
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

  const refreshArRooms = useCallback(
    (overrideUrl?: string) => {
      const target = overrideUrl !== undefined ? overrideUrl : arServerUrl || progress.serverUrl;
      Promise.all([checkServerHealth(target, 2000), fetchPublicRooms(target)]).then(([health, list]) => {
        setArServerHealth(health);
        setPublicArRooms(list.filter((r) => r.mode === 'ar_duel'));
      });
    },
    [arServerUrl, progress.serverUrl]
  );

  const handleScanArHotspot = async () => {
    setScanningArHotspot(true);
    setPvpError(null);
    const found = await scanHotspotServers(arServerUrl || progress.serverUrl);
    setScanningArHotspot(false);
    if (found) {
      setArServerUrl(found.url);
      setArServerHealth(found);
      onUpdateProgress?.({ ...progress, serverUrl: found.url });
      refreshArRooms(found.url);
    } else {
      setPvpError('No se halló servidor local en el Hotspot (puerto 3000).');
    }
  };

  useEffect(() => {
    if (subMode === 'friend_pvp' && !pvpRoomCode) {
      refreshArRooms();
      const timer = window.setInterval(() => refreshArRooms(), 4000);
      return () => window.clearInterval(timer);
    }
  }, [subMode, pvpRoomCode, refreshArRooms]);

  const connectFriendDuel = (code: string, createNew: boolean, quickMatch = false) => {
    mpClientRef.current?.disconnect();
    setPvpStatus('connecting');
    setPvpError(null);
    setIsAds(false);

    const client = new MultiplayerClient();
    mpClientRef.current = client;

    client.onStatus((conn) => {
      if (conn) {
        setPvpStatus((prev) => (prev === 'connecting' ? 'connecting' : prev));
      } else {
        setPvpStatus((prev) => {
          if (prev === 'connecting') {
            setPvpError('No se pudo conectar al servidor. Revisa tu conexión o usa Hotspot LAN.');
            return 'error';
          }
          return prev;
        });
      }
    });

    client.onEvent((evt: ServerEvent) => {
      if (evt.type === 'joined') {
        setPvpStatus('connected');
        setPvpError(null);
        setMyId(evt.playerId);
        setPvpRoomCode(evt.room.code);
        setPvpPlayers(evt.room.players);
        setDuelFeed(`Sala RA ${evt.room.code} lista. Comparte el código o practica con el Bot RA.`);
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
              ? `¡${evt.attackerName} te eliminó! Reapareciendo...`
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
        setPvpStatus('error');
        setPvpError(evt.message);
        setDuelFeed(evt.message);
      }
    });

    client.connect(arServerUrl || progress.serverUrl, {
      mode: 'ar_duel',
      roomCode: code,
      createNew,
      quickMatch,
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

  const offscreenLeft = projectedEnemies.some((e) => !e.onScreen && e.side === 'left');
  const offscreenRight = projectedEnemies.some((e) => !e.onScreen && e.side === 'right');

  return (
    <div className="relative w-full h-full bg-[#06080c] overflow-hidden select-none">
      {/* Live Camera Video */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 w-full h-full object-cover ${
          facingMode === 'user' ? '-scale-x-100' : ''
        }`}
      />

      {/* Dynamic obstacle contrast brackets when camera is active */}
      {cameraReady &&
        subMode === 'solo_cover' &&
        obstacles.map((o) => (
          <div
            key={o.id}
            className="pointer-events-none absolute border border-emerald-400/30 rounded-sm transition-all duration-150"
            style={{
              left: `${(o.nx - o.nw / 2) * 100}%`,
              top: `${o.ny * 100}%`,
              width: `${o.nw * 100}%`,
              height: `${o.nh * 100}%`,
            }}
          />
        ))}

      {/* Three.js Canvas (AR Holographic Overlay OR Full 360° VR Tactical Arena) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full touch-none" />

      {/* Overhead Enemy HP Bars & Offscreen Directional Arrows */}
      {roundStarted &&
        subMode === 'solo_cover' &&
        projectedEnemies.map(
          (e) =>
            e.onScreen && (
              <div
                key={e.id}
                className="pointer-events-none fixed -translate-x-1/2 -translate-y-full"
                style={{ left: `${e.x}px`, top: `${e.y}px` }}
              >
                <div className="w-12 h-1.5 rounded-sm bg-black/75 border border-white/20 overflow-hidden">
                  <div
                    className="h-full bg-red-500"
                    style={{ width: `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%` }}
                  />
                </div>
              </div>
            )
        )}

      {roundStarted && subMode === 'solo_cover' && offscreenLeft && (
        <div className="pointer-events-none fixed left-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded bg-red-600/85 text-white text-[10px] font-bold">
          ◄ FLANCO IZQ
        </div>
      )}
      {roundStarted && subMode === 'solo_cover' && offscreenRight && (
        <div className="pointer-events-none fixed right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded bg-red-600/85 text-white text-[10px] font-bold">
          FLANCO DER ►
        </div>
      )}

      {damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: damageFlash * 0.82,
            background: 'radial-gradient(circle at center, transparent 45%, rgba(220,38,38,0.8) 100%)',
          }}
        />
      )}

      {/* Compact Mobile-First HUD */}
      <div className="relative z-10 h-full flex flex-col justify-between safe-area-hud sm:p-4 pointer-events-none">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="pointer-events-auto min-w-[135px] sm:min-w-[175px] rounded-lg bg-[#090b0f]/82 border border-white/15 px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-200">
                <span className="font-bold text-emerald-400">VIDA</span>
                <span className="font-mono-num font-bold">{displayHp}</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-sm overflow-hidden mb-1">
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${Math.max(0, Math.min(100, (displayHp / displayMaxHp) * 100))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-sky-300">
                <span>BLIND</span>
                <span className="font-mono-num font-bold">{displayArmor}</span>
              </div>
              <div className="h-1 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{
                    width: `${Math.max(0, Math.min(100, (displayArmor / displayMaxArmor) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              {!cameraReady ? (
                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={() => startCamera(facingMode)}
                  className="h-9 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{cameraStarting ? '...' : 'Activar Cámara'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  className="h-9 px-2.5 rounded-lg bg-[#090b0f]/85 border border-white/15 flex items-center gap-1 text-[11px] font-semibold text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">
                    {facingMode === 'environment' ? 'Trasera' : 'Frontal'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  requestGyroPermission();
                  recenterGyroActionRef.current?.();
                }}
                title="Centrar vista VR/RA"
                className="h-9 px-2.5 rounded-lg bg-[#090b0f]/85 border border-white/15 flex items-center gap-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden sm:inline">Centrar</span>
              </button>

              {cameraReady && subMode === 'solo_cover' && (
                <button
                  type="button"
                  onClick={() => toggleFloorLockActionRef.current?.()}
                  title="Fija el suelo donde estás apuntando"
                  className={`h-9 px-2.5 rounded-lg border flex items-center gap-1 text-[11px] font-bold cursor-pointer ${
                    floorLocked
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-[#090b0f]/85 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>{floorLocked ? 'Piso Fijo' : 'Fijar Piso'}</span>
                </button>
              )}

              {subMode === 'friend_pvp' && cameraReady && (
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current && scannerRef.current) {
                      const rgb = scannerRef.current.sampleCenterRgb(videoRef.current);
                      if (rgb) {
                        setCalibratedRgb(rgb);
                        setDuelFeed('Chaleco calibrado. Apunta a tu amigo y dispara.');
                      }
                    }
                  }}
                  className="h-9 px-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Calibrar</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleMute}
                className="h-9 w-9 rounded-lg bg-[#090b0f]/85 border border-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onExit}
                className="h-9 px-2.5 rounded-lg bg-[#090b0f]/85 border border-white/15 flex items-center gap-1 text-xs font-semibold text-white cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="pointer-events-auto flex items-center gap-1 bg-[#090b0f]/88 border border-white/15 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setIsAds(false);
                  setSubMode('solo_cover');
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  subMode === 'solo_cover'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cameraReady ? 'RA Entorno' : 'VR 360° Arena'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAds(false);
                  stopRoundActionRef.current?.();
                  setSubMode('friend_pvp');
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                  subMode === 'friend_pvp'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Users className="w-3 h-3" />
                <span>Duelo Amigo</span>
              </button>
            </div>

            {subMode === 'solo_cover' && (
              <div className="pointer-events-auto px-3 py-1 rounded-lg bg-[#090b0f]/85 border border-white/15 text-[11px] font-mono-num text-emerald-300">
                {roundStarted
                  ? `RONDA ${soloWave} · BAJAS ${soloKills}${floorLocked ? ' · PISO FIJO' : ''}`
                  : cameraReady
                  ? floorLocked
                    ? 'CÁMARA RA · PISO FIJO'
                    : floorInfo.detected
                    ? 'CÁMARA RA · PISO DETECTADO'
                    : 'APUNTA AL PISO O TOCA FIJAR PISO'
                  : 'ENTORNO VR 360° LISTO'}
              </div>
            )}
          </div>

          {/* Active Friend Duel Top Status Bar (never blocks center screen!) */}
          {subMode === 'friend_pvp' && pvpRoomCode && (
            <div className="pointer-events-auto max-w-md mx-auto w-full rounded-xl bg-[#090b0f]/88 border border-sky-500/45 px-3 py-2 flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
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
                <span className="text-slate-300 font-mono-num text-[11px]">
                  ({pvpPlayers.length}/4): {pvpPlayers.map((p) => p.name).join(', ') || progress.playerName}
                </span>
                <div className="flex items-center gap-1">
                  {!friendPlayer && (
                    <button
                      type="button"
                      onClick={() => setPracticeBotOn((v) => !v)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                        practiceBotOn
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                          : 'bg-slate-800 text-slate-300 border-white/15'
                      }`}
                    >
                      {practiceBotOn ? `Bot RA (${practiceHits}B)` : 'Bot OFF'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      mpClientRef.current?.disconnect();
                      setPvpRoomCode(null);
                      setPvpPlayers([]);
                      setPvpStatus('idle');
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-semibold cursor-pointer"
                  >
                    Salir Sala
                  </button>
                </div>
              </div>
              {friendPlayer ? (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px] font-semibold text-white">
                    <span>Rival: {friendPlayer.name}</span>
                    <span className="font-mono-num">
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
                          width: `${Math.max(
                            0,
                            Math.min(100, (friendPlayer.armor / friendPlayer.maxArmor) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-[10px] text-amber-300 flex items-center justify-between gap-2">
                  <span>Esperando amigo ({pvpRoomCode}) · {practiceBotOn ? 'Bot de Práctica activo' : 'Solo'}</span>
                  <span className="text-slate-300 truncate">{duelFeed}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Non-blocking Start / Room Card */}
        <div className="pointer-events-auto flex flex-col items-center gap-2 my-auto max-w-sm mx-auto w-full">
          {subMode === 'solo_cover' && !roundStarted && (
            <div className="w-full rounded-xl bg-[#090b0f]/90 border border-white/15 p-4 text-center flex flex-col gap-2.5">
              <div className="font-display text-base font-bold text-white">
                {soloHp <= 0
                  ? `Operador Abatido · ${soloKills} Bajas`
                  : cameraReady
                  ? 'Combate RA en Entorno Real'
                  : 'Combate en Entorno VR 360°'}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {cameraReady
                  ? 'Mueve el celular para explorar tu entorno. Los enemigos aparecerán en el suelo y se moverán en 360°.'
                  : cameraError ||
                    'Desliza el dedo o gira tu teléfono para mirar en 360°. Puedes activar la cámara en cualquier momento.'}
              </p>
              <button
                type="button"
                onClick={() => startRoundActionRef.current?.()}
                className="min-h-[44px] w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                <span>{soloHp <= 0 ? 'Reintentar Ronda' : 'Iniciar Combate'}</span>
              </button>
            </div>
          )}

          {subMode === 'friend_pvp' && !pvpRoomCode && (
            <div className="w-full rounded-xl bg-[#090b0f]/94 border border-sky-500/45 p-4 flex flex-col gap-2.5">
              <div className="text-xs font-bold text-sky-300 text-center">
                Duelo con Amigos en Cámara RA / VR 360°
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/90 border border-white/10 px-2.5 py-1.5 text-[10px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  {arServerHealth?.ok ? (
                    <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-red-400 shrink-0" />
                  )}
                  <span className="truncate text-slate-300 font-mono-num">
                    {arServerHealth?.ok
                      ? `${arServerHealth.lan ? 'Hotspot LAN' : 'Nube'} · ${arServerHealth.latencyMs}ms`
                      : `Sin red (${resolveHttpUrl(arServerUrl || progress.serverUrl)})`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={scanningArHotspot}
                  onClick={handleScanArHotspot}
                  className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Search className={`w-2.5 h-2.5 ${scanningArHotspot ? 'animate-spin' : ''}`} />
                  <span>{scanningArHotspot ? 'Buscando...' : 'Hotspot LAN'}</span>
                </button>
              </div>

              {pvpError && (
                <div className="rounded-lg bg-red-500/15 border border-red-500/40 px-2.5 py-1.5 text-[11px] text-red-200 text-center">
                  {pvpError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pvpStatus === 'connecting'}
                  onClick={() => connectFriendDuel('', false, true)}
                  className="min-h-[40px] rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>{pvpStatus === 'connecting' ? 'Conectando...' : 'Partida Rápida'}</span>
                </button>
                <button
                  type="button"
                  disabled={pvpStatus === 'connecting'}
                  onClick={() => connectFriendDuel('', true, false)}
                  className="min-h-[40px] rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Crear Sala RA</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={pvpRoomInput}
                  onChange={(e) => setPvpRoomInput(e.target.value.toUpperCase())}
                  placeholder="CÓDIGO DE SALA"
                  className="flex-1 h-10 px-3 rounded-lg bg-slate-900 border border-white/15 font-mono-num text-xs uppercase text-white"
                />
                <button
                  type="button"
                  disabled={pvpStatus === 'connecting' || pvpRoomInput.trim().length < 3}
                  onClick={() => connectFriendDuel(pvpRoomInput.trim().toUpperCase(), false, false)}
                  className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-xs cursor-pointer"
                >
                  Unirse
                </button>
              </div>

              {publicArRooms.length > 0 && (
                <div className="flex flex-col gap-1 pt-1 border-t border-white/10">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                    <span>SALAS RA ACTIVAS ({publicArRooms.length})</span>
                    <button
                      type="button"
                      onClick={() => refreshArRooms()}
                      className="text-sky-400 hover:underline cursor-pointer"
                    >
                      Actualizar
                    </button>
                  </div>
                  <div className="max-h-24 overflow-y-auto flex flex-col gap-1">
                    {publicArRooms.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => connectFriendDuel(r.code, false, false)}
                        className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 px-2.5 py-1.5 flex items-center justify-between text-[11px] cursor-pointer"
                      >
                        <span className="font-mono-num font-bold text-sky-300">SALA {r.code}</span>
                        <span className="text-slate-300">
                          {r.players}/{r.maxPlayers} · {r.playerNames.slice(0, 2).join(', ')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Center Crosshair: Minimal hipfire dot by default; optical lock ring ONLY when using Mira (ADS) */}
        {(roundStarted || (subMode === 'friend_pvp' && pvpRoomCode)) && (
          <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <div
                className={`w-1.5 h-1.5 rounded-full ${
                  isAds && subMode === 'friend_pvp' && lockInfo.locked
                    ? 'bg-red-500 scale-125'
                    : 'bg-amber-400 shadow-[0_0_5px_rgba(245,158,11,0.9)]'
                }`}
              />
              {isAds && (
                <div
                  className={`absolute inset-1 rounded-full border-2 ${
                    subMode === 'friend_pvp' && lockInfo.locked ? 'border-red-400/90' : 'border-sky-300/75'
                  }`}
                />
              )}
              {hitMarker !== 'none' && (
                <svg viewBox="0 0 36 36" className="absolute inset-0 w-full h-full">
                  <g
                    stroke={
                      hitMarker === 'kill'
                        ? '#ef4444'
                        : hitMarker === 'headshot'
                        ? '#f59e0b'
                        : '#ffffff'
                    }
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
        )}

        <div className="flex items-end justify-between gap-2">
          <div className="pointer-events-auto flex items-end gap-2">
            {/* Compact VR Walk Joystick (available whenever playing without live physical camera) */}
            {!cameraReady && (roundStarted || (subMode === 'friend_pvp' && pvpRoomCode)) && (
              <div
                className="relative w-20 h-20 rounded-full bg-[#0a0c10]/70 border-2 border-white/20 flex items-center justify-center touch-none shrink-0"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  stickPointerRef.current = {
                    id: e.pointerId,
                    cx: rect.left + rect.width / 2,
                    cy: rect.top + rect.height / 2,
                  };
                }}
                onPointerMove={(e) => {
                  if (stickPointerRef.current.id !== e.pointerId) return;
                  const maxR = 26;
                  const rawX = e.clientX - stickPointerRef.current.cx;
                  const rawY = e.clientY - stickPointerRef.current.cy;
                  const dist = Math.hypot(rawX, rawY) || 1;
                  const clamped = Math.min(maxR, dist);
                  const nx = (rawX / dist) * (clamped / maxR);
                  const ny = (rawY / dist) * (clamped / maxR);
                  setStickOffset({ x: nx * maxR, y: ny * maxR });
                  setMoveStickRef.current?.(nx, -ny);
                }}
                onPointerUp={(e) => {
                  if (stickPointerRef.current.id === e.pointerId) {
                    stickPointerRef.current.id = null;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    setStickOffset({ x: 0, y: 0 });
                    setMoveStickRef.current?.(0, 0);
                  }
                }}
                onPointerCancel={(e) => {
                  if (stickPointerRef.current.id === e.pointerId) {
                    stickPointerRef.current.id = null;
                    setStickOffset({ x: 0, y: 0 });
                    setMoveStickRef.current?.(0, 0);
                  }
                }}
              >
                <div
                  className="w-8 h-8 rounded-full bg-amber-500/85 border border-amber-200 pointer-events-none"
                  style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
                />
              </div>
            )}

            <div className="flex items-center gap-1">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                swapActionRef.current?.('primary');
              }}
              className={`touch-none px-2 py-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                activeSlot === 'primary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#090b0f]/85 text-slate-200 border-white/15'
              }`}
            >
              {getShortWeaponName(progress.primaryWeapon)}
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                swapActionRef.current?.('secondary');
              }}
              className={`touch-none px-2 py-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                activeSlot === 'secondary'
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#090b0f]/85 text-slate-200 border-white/15'
              }`}
            >
              {getShortWeaponName(progress.secondaryWeapon)}
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                swapActionRef.current?.('rpg');
              }}
              className={`touch-none px-2 py-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                activeSlot === 'rpg'
                  ? 'bg-red-500 text-white border-red-300'
                  : 'bg-[#090b0f]/85 text-red-300 border-red-500/35'
              }`}
            >
              RPG
            </button>
            </div>
          </div>

          <div className="pointer-events-auto flex items-end gap-2">
            <div className="rounded-lg bg-[#090b0f]/85 border border-white/15 px-2.5 py-1.5 text-right">
              <div className="text-[10px] text-slate-300 truncate max-w-[92px]">
                {
                  WEAPONS[
                    activeSlot === 'rpg'
                      ? 'rpg7'
                      : activeSlot === 'primary'
                      ? progress.primaryWeapon
                      : progress.secondaryWeapon
                  ].name
                }
              </div>
              <div className="font-mono-num text-lg font-bold text-white leading-tight">
                {isReloading ? '...' : `${ammo}/${maxAmmo}`}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  reloadActionRef.current?.();
                }}
                className="touch-none h-10 w-10 sm:w-auto sm:px-3 rounded-lg bg-[#090b0f]/85 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Recargar</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setIsAds((v) => !v);
                }}
                className={`touch-none h-10 w-10 sm:w-auto sm:px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                  isAds
                    ? 'bg-sky-500 text-slate-950 border-sky-300'
                    : 'bg-[#090b0f]/85 text-white border-white/15'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mira</span>
              </button>
            </div>

            {/* Hold-to-Fire & Drag-to-Aim Trigger */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                fireDragRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
                setFiringActionRef.current?.(true);
              }}
              onPointerMove={(e) => {
                if (fireDragRef.current.id !== e.pointerId) return;
                const dx = e.clientX - fireDragRef.current.lastX;
                const dy = e.clientY - fireDragRef.current.lastY;
                fireDragRef.current.lastX = e.clientX;
                fireDragRef.current.lastY = e.clientY;
                nudgeAimActionRef.current?.(dx, dy);
              }}
              onPointerUp={(e) => {
                if (fireDragRef.current.id === e.pointerId) {
                  fireDragRef.current.id = null;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  setFiringActionRef.current?.(false);
                }
              }}
              onPointerCancel={(e) => {
                if (fireDragRef.current.id === e.pointerId) {
                  fireDragRef.current.id = null;
                  setFiringActionRef.current?.(false);
                }
              }}
              className="w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] rounded-full bg-red-600/92 active:bg-red-500 border-2 border-red-300 shadow-[0_0_24px_rgba(239,68,68,0.45)] flex flex-col items-center justify-center text-white font-display font-bold text-[11px] cursor-pointer touch-none"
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
