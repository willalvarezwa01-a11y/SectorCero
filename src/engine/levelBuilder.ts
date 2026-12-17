import * as THREE from 'three';
import { EnvironmentTheme, MissionDef } from '../types/game';
import { DestructibleKind, DestructibleProp } from './combatFx';
import { ProceduralTextureCache } from './proceduralTextures';

export interface BarrelInstance {
  id: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  exploded: boolean;
}

export interface BuiltLevel {
  root: THREE.Group;
  shootableWorldMeshes: THREE.Object3D[];
  barrels: Map<string, BarrelInstance>;
  destructibles: Map<string, DestructibleProp>;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createSkyDome(
  topHex: string,
  midHex: string,
  horizonHex: string
): { mesh: THREE.Mesh; mat: THREE.Material; geo: THREE.BufferGeometry; tex: THREE.CanvasTexture } {
  const cvs = document.createElement('canvas');
  cvs.width = 16;
  cvs.height = 256;
  const ctx = cvs.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.45, midHex);
  grad.addColorStop(0.7, horizonHex);
  grad.addColorStop(1, horizonHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(240, 24, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, mat, geo, tex };
}

export function buildLevel3D(
  mission: MissionDef,
  scene: THREE.Scene,
  textures: ProceduralTextureCache,
  enableShadows: boolean
): BuiltLevel {
  const root = new THREE.Group();
  const shootableWorldMeshes: THREE.Object3D[] = [];
  const barrels = new Map<string, BarrelInstance>();
  const destructibles = new Map<string, DestructibleProp>();
  let propSeq = 0;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  const updaters: ((elapsed: number) => void)[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const theme: EnvironmentTheme = mission.theme;

  // Bright Sunlit Daytime Atmosphere across ALL theaters (vivid sky, crisp sunlight, warm/cool balance)
  let fogColor = 0xc6e2f7;
  let fogDensity = 0.0042;
  let skyColors: [string, string, string] = ['#1b6bc2', '#6bb8ee', '#dceeff'];
  let hemiSky = 0xb8e2ff;
  let hemiGround = 0x5c6e46;
  let hemiIntensity = 1.02;
  let keyColor = 0xfff5db;
  let keyIntensity = 2.05;
  let keyPos: [number, number, number] = [38, 62, 28];

  if (theme === 'refinery') {
    fogColor = 0xc2dff5;
    fogDensity = 0.0044;
    skyColors = ['#1a5fb4', '#63aee6', '#d6ecfc'];
    hemiSky = 0xbbe0ff;
    hemiGround = 0x4d6b3c;
    hemiIntensity = 1.0;
    keyColor = 0xfff4d6;
    keyIntensity = 2.0;
    keyPos = [-32, 64, 30];
  } else if (theme === 'desert_compound') {
    fogColor = 0xf2dfc0;
    fogDensity = 0.0038;
    skyColors = ['#1f6ec4', '#79bce8', '#f5e4c3'];
    hemiSky = 0xd6eeff;
    hemiGround = 0xb58d5c;
    hemiIntensity = 1.05;
    keyColor = 0xfff3d4;
    keyIntensity = 2.2;
    keyPos = [42, 68, 28];
  } else if (theme === 'citadel_rooftop') {
    fogColor = 0xcce6fa;
    fogDensity = 0.0036;
    skyColors = ['#1460ba', '#64b2ed', '#dff1ff'];
    hemiSky = 0xc2e6ff;
    hemiGround = 0x55687a;
    hemiIntensity = 1.02;
    keyColor = 0xfff6e0;
    keyIntensity = 2.1;
    keyPos = [-36, 60, 26];
  } else if (theme === 'night_suburb') {
    fogColor = 0xcfe8fa;
    fogDensity = 0.0042;
    skyColors = ['#1d6dc4', '#6fb9ef', '#e0f2ff'];
    hemiSky = 0xc2e4ff;
    hemiGround = 0x4a7337;
    hemiIntensity = 1.04;
    keyColor = 0xfff2cc;
    keyIntensity = 2.05;
    keyPos = [34, 58, 26];
  } else if (theme === 'alpine_bunker') {
    fogColor = 0xd8ecfa;
    fogDensity = 0.004;
    skyColors = ['#1f6bc2', '#7ac0f0', '#eaf5fc'];
    hemiSky = 0xe0f2fe;
    hemiGround = 0x718596;
    hemiIntensity = 1.08;
    keyColor = 0xffffff;
    keyIntensity = 2.1;
    keyPos = [-30, 62, 28];
  }

  scene.background = new THREE.Color(fogColor);
  scene.fog = new THREE.FogExp2(fogColor, fogDensity);

  const sky = createSkyDome(skyColors[0], skyColors[1], skyColors[2]);
  sky.mesh.scale.setScalar(1.8);
  root.add(sky.mesh);
  geometries.push(sky.geo);
  materials.push(sky.mat);
  extraTextures.push(sky.tex);

  // Visible Sun Disc
  const sunDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(18, 28)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xfff7d6, fog: false }))
  );
  sunDisc.position.set(keyPos[0] * 3.8, keyPos[1] * 2.8, -240);
  sunDisc.lookAt(0, 2, 0);
  root.add(sunDisc);

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(keyColor, keyIntensity);
  keyLight.position.set(keyPos[0], keyPos[1], keyPos[2]);
  if (enableShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 160;
    keyLight.shadow.camera.left = -55;
    keyLight.shadow.camera.right = 55;
    keyLight.shadow.camera.top = 55;
    keyLight.shadow.camera.bottom = -55;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
  rimLight.position.set(-28, 24, -65);
  root.add(rimLight);

  // Materials
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.85, metalness: 0.08 }));
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.86, metalness: 0.05 }));
  const sandstoneMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.sandstone, roughness: 0.92, metalness: 0.02 }));
  const sandbagMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.sandbag, roughness: 0.94, metalness: 0.02 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.8, metalness: 0.05 }));
  const grateMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.metalGrate, roughness: 0.48, metalness: 0.68 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.gunmetal, color: 0x64748b, roughness: 0.38, metalness: 0.8 }));
  const containerBlueMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedBlue, roughness: 0.56, metalness: 0.45 }));
  const containerRustMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedRust, roughness: 0.62, metalness: 0.42 }));
  const containerOliveMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedOlive, roughness: 0.58, metalness: 0.42 }));
  const barrelMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.hazardDrum, roughness: 0.44, metalness: 0.55 }));
  const houseStuccoMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.buildingFacade, roughness: 0.86, metalness: 0.04 }));
  const houseBrickMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.buildingBrick, roughness: 0.88, metalness: 0.05 }));
  const roofTileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c3b29, roughness: 0.85, metalness: 0.08 }));
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 0.92, metalness: 0.02 }));
  const dirtMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.dirtPath, roughness: 0.94, metalness: 0.02 }));
  const amberGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const redBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const whiteHeadlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));

  const addDestructibleBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    yBottom: number,
    z: number,
    mat: THREE.MeshStandardMaterial,
    kind: DestructibleKind,
    hp: number,
    rotY = 0,
    coverId?: string
  ) => {
    const instMat = trackMat(mat.clone());
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), instMat);
    mesh.position.set(x, yBottom + h / 2, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = true;
    const propId = `camp_prop_${++propSeq}`;
    mesh.userData = { propId };
    root.add(mesh);
    shootableWorldMeshes.push(mesh);
    destructibles.set(propId, {
      id: propId,
      kind,
      mesh,
      hp,
      maxHp: hp,
      destroyed: false,
      center: new THREE.Vector3(x, yBottom + h / 2, z),
      coverId,
      materials: [instMat],
      baseColors: [instMat.color.getHex()],
    });
    return mesh;
  };

  const addStaticBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    yBottom: number,
    z: number,
    mat: THREE.Material,
    rotY = 0,
    shootable = true
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, yBottom + h / 2, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = true;
    root.add(mesh);
    if (shootable) shootableWorldMeshes.push(mesh);
    return mesh;
  };

  // Helper: Multi-part Realistic Car / SUV ("Auto") with wheels, rims, glass, headlights & taillights
  const hazardLights: THREE.Mesh[] = [];
  const addDetailedCar = (
    cx: number,
    cz: number,
    rotY: number,
    paintHex: number,
    isSuv = false,
    blinkers = false
  ) => {
    const car = new THREE.Group();
    car.position.set(cx, 0, cz);
    car.rotation.y = rotY;

    const paintMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: paintHex,
        metalness: 0.65,
        roughness: 0.28,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
      })
    );
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.9, metalness: 0.05 }));
    const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 }));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 }));

    const bodyH = isSuv ? 0.85 : 0.68;
    const bodyLen = isSuv ? 4.4 : 4.2;
    const lowerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, bodyH, bodyLen)), paintMat);
    lowerBody.position.set(0, 0.34 + bodyH / 2, 0);
    lowerBody.castShadow = enableShadows;
    lowerBody.receiveShadow = true;

    const cabinLen = isSuv ? 2.55 : 2.0;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.68, 0.66, cabinLen)), paintMat);
    cabin.position.set(0, 0.34 + bodyH + 0.3, isSuv ? -0.35 : -0.15);
    cabin.castShadow = enableShadows;

    const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.54, 0.5, 0.1)), glassMat);
    windshield.position.set(0, 0.34 + bodyH + 0.28, (isSuv ? -0.35 : -0.15) + cabinLen / 2 + 0.02);
    windshield.rotation.x = -0.32;

    const rearGlass = windshield.clone();
    rearGlass.position.z = (isSuv ? -0.35 : -0.15) - cabinLen / 2 - 0.02;
    rearGlass.rotation.x = 0.28;

    const sideWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.44, cabinLen * 0.82)), glassMat);
    sideWin.position.set(0, 0.34 + bodyH + 0.28, isSuv ? -0.35 : -0.15);

    // Front & rear bumpers
    const bumperF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 0.24, 0.16)), tireMat);
    bumperF.position.set(0, 0.42, bodyLen / 2 + 0.04);
    const bumperR = bumperF.clone();
    bumperR.position.z = -bodyLen / 2 - 0.04;

    // Headlights & Taillights
    const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.08)), whiteHeadlightMat);
    hlL.position.set(-0.62, 0.68, bodyLen / 2 + 0.02);
    const hlR = hlL.clone();
    hlR.position.x = 0.62;

    const tlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.08)), redBeaconMat);
    tlL.position.set(-0.62, 0.7, -bodyLen / 2 - 0.02);
    const tlR = tlL.clone();
    tlR.position.x = 0.62;
    if (blinkers) hazardLights.push(tlL, tlR);

    // 4 Wheels + Metallic Rims
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16));
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 12));
    rimGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.92, 1.32],
      [0.92, 1.32],
      [-0.92, -1.32],
      [0.92, -1.32],
    ]) {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(wx, 0.36, wz);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.set(wx, 0.36, wz);
      car.add(tire, rim);
    }

    car.add(lowerBody, cabin, windshield, rearGlass, sideWin, bumperF, bumperR, hlL, hlR, tlL, tlR);
    root.add(car);
    shootableWorldMeshes.push(lowerBody, cabin);
  };

  // Helper: Detailed 3D House / Urban Building ("Casa / Edificio")
  const addHouse3D = (
    hx: number,
    hz: number,
    w: number,
    h: number,
    d: number,
    rotY: number,
    useBrick: boolean,
    pitchedRoof: boolean
  ) => {
    const house = new THREE.Group();
    house.position.set(hx, 0, hz);
    house.rotation.y = rotY;

    const wallMat = useBrick ? houseBrickMat : houseStuccoMat;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h / 2;
    body.castShadow = enableShadows;
    body.receiveShadow = true;
    house.add(body);

    // Foundation plinth + Door + Awning
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.25, 0.5, d + 0.25)), concreteMat);
    plinth.position.y = 0.25;
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 2.3, 0.16)), woodMat);
    door.position.set(0, 1.15, d / 2 + 0.04);
    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.16, 1.2)), steelMat);
    awning.position.set(0, 2.55, d / 2 + 0.55);
    awning.rotation.x = 0.15;
    house.add(plinth, door, awning);

    if (pitchedRoof) {
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.6, 4)), roofTileMat);
      roof.position.y = h + 1.3;
      roof.rotation.y = Math.PI / 4;
      house.add(roof);
    } else {
      const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.45, d + 0.3)), concreteMat);
      parapet.position.y = h + 0.22;
      const acUnit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.85, 0.9)), steelMat);
      acUnit.position.set(w * 0.2, h + 0.65, 0);
      house.add(parapet, acUnit);
    }

    root.add(house);
    shootableWorldMeshes.push(body);
  };

  // Helper: Military Armored Truck (MRAP)
  const addTacticalVehicle = (vx: number, vz: number, rotY: number, bodyColor: number) => {
    const veh = new THREE.Group();
    veh.position.set(vx, 0, vz);
    veh.rotation.y = rotY;

    const vMat = trackMat(new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.52, metalness: 0.45 }));
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9, metalness: 0.05 }));
    const winMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.85 }));

    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.25, 5.2)), vMat);
    hull.position.set(0, 1.15, 0);
    hull.castShadow = enableShadows;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.85, 2.5)), vMat);
    cabin.position.set(0, 2.15, 0.35);
    cabin.castShadow = enableShadows;
    const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.5, 0.1)), winMat);
    windshield.position.set(0, 2.15, 1.62);
    const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 0.45, 12)), steelMat);
    turret.position.set(0, 2.75, 0.35);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 16));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.15, 1.65],
      [1.15, 1.65],
      [-1.15, -1.65],
      [1.15, -1.65],
    ]) {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.position.set(wx, 0.55, wz);
      veh.add(wheel);
    }

    const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.08)), amberGlowMat);
    hlL.position.set(-0.75, 1.15, 2.62);
    const hlR = hlL.clone();
    hlR.position.x = 0.75;

    veh.add(hull, cabin, windshield, turret, hlL, hlR);
    root.add(veh);
    shootableWorldMeshes.push(hull, cabin);
  };

  // Living Sky Patrol Helicopter (flies smoothly in wide loop overhead!)
  const addPatrolHelicopter = (orbitRadius: number, altitude: number, speed: number) => {
    const heli = new THREE.Group();
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 1.4, 4.6)), steelMat);
    const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.5, 3.8)), steelMat);
    tail.position.set(0, 0.2, -3.8);
    const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.9, 1.4)), cyanGlowMat);
    cockpit.position.set(0, -0.1, 2.2);
    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 0.95, 0);
    const b1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.06, 0.3)), steelMat);
    const b2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.06, 7.2)), steelMat);
    rotorHub.add(b1, b2);
    const strobe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.25, 8, 8)), redBeaconMat);
    strobe.position.set(0, 0.7, -5.4);
    const searchLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 8, 8)), whiteHeadlightMat);
    searchLight.position.set(0, -0.75, 1.6);

    heli.add(body, tail, cockpit, rotorHub, strobe, searchLight);
    root.add(heli);

    updaters.push((t) => {
      const ang = t * speed;
      const x = Math.cos(ang) * orbitRadius;
      const z = -18 + Math.sin(ang) * orbitRadius;
      heli.position.set(x, altitude + Math.sin(t * 1.3) * 0.8, z);
      heli.rotation.y = -ang;
      heli.rotation.z = 0.14;
      rotorHub.rotation.y = t * 22;
      strobe.visible = Math.sin(t * 8) > 0;
    });
  };

  const addWatchtower3D = (wx: number, wz: number, rotY = 0) => {
    const tower = new THREE.Group();
    tower.position.set(wx, 0, wz);
    tower.rotation.y = rotY;
    for (const [lx, lz] of [
      [-1.1, -1.1],
      [1.1, -1.1],
      [-1.1, 1.1],
      [1.1, 1.1],
    ]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 6.2, 0.22)), steelMat);
      leg.position.set(lx, 3.1, lz);
      tower.add(leg);
    }
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.28, 2.8)), woodMat);
    deck.position.y = 5.4;
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.9, 2.85)), steelMat);
    rail.position.y = 6.0;
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.4, 1.3, 4)), steelMat);
    roof.position.y = 8.1;
    roof.rotation.y = Math.PI / 4;
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 8, 8)), amberGlowMat);
    beacon.position.set(0, 6.7, 1.35);
    tower.add(deck, rail, roof, beacon);
    root.add(tower);
    shootableWorldMeshes.push(deck, rail);
  };

  const addStreetLamp3D = (lx: number, lz: number, armDir: 1 | -1) => {
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0, lz);
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.13, 5.4, 8)), steelMat);
    pole.position.y = 2.7;
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.1, 0.12)), steelMat);
    arm.position.set(armDir * 0.65, 5.35, 0);
    const bulb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.24)), amberGlowMat);
    bulb.position.set(armDir * 1.25, 5.26, 0);
    lamp.add(pole, arm, bulb);
    root.add(lamp);
  };

  const addSupplyCratesCluster = (cx: number, cz: number, rotY = 0) => {
    addDestructibleBox(1.15, 0.9, 1.15, cx, 0, cz, woodMat, 'wood', 65, rotY);
    addDestructibleBox(0.9, 0.72, 0.9, cx + 0.95, 0, cz + 0.35, containerOliveMat, 'metal', 110, rotY + 0.3);
    addDestructibleBox(0.7, 0.55, 0.7, cx + 0.1, 0.9, cz - 0.05, woodMat, 'wood', 45, rotY - 0.25);
  };

  const pineTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x593e25, roughness: 0.92 }));
  const pineLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26632a, roughness: 0.85 }));
  const oakLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x418232, roughness: 0.84 }));
  const bushLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7a2c, roughness: 0.88 }));
  const rockFieldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x727a82, roughness: 0.92, metalness: 0.05 }));
  const cloudMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false }));

  const addPineTree3D = (tx: number, tz: number, scale = 1.0) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 2.8, 8)), pineTrunkMat);
    trunk.position.y = 1.4;
    tree.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.15 - i * 0.42, 3.1 - i * 0.35, 7)), pineLeafMat);
      cone.position.y = 3.2 + i * 1.45;
      cone.castShadow = enableShadows;
      tree.add(cone);
    }
    root.add(tree);
  };

  // Multi-part broadleaf Oak Tree (trunk + 4 layered foliage clusters)
  const addOakTree3D = (tx: number, tz: number, scale = 1.0) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.42, 3.0, 8)), pineTrunkMat);
    trunk.position.y = 1.5;
    trunk.castShadow = enableShadows;
    const crownMain = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(2.05, 1)), oakLeafMat);
    crownMain.position.set(0, 4.1, 0);
    crownMain.castShadow = enableShadows;
    const crownL = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.4, 1)), pineLeafMat);
    crownL.position.set(-1.15, 3.5, 0.5);
    const crownR = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.35, 1)), oakLeafMat);
    crownR.position.set(1.1, 3.6, -0.45);
    tree.add(trunk, crownMain, crownL, crownR);
    root.add(tree);
  };

  // Drifting Fluffy Clouds + Circling Birds overhead for living skies!
  const clouds: { group: THREE.Group; baseX: number; speed: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const cg = new THREE.Group();
    const baseX = -150 + i * 32;
    cg.position.set(baseX, 52 + (i % 3) * 8, -120 + (i % 4) * 55);
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(6.5 - p * 1.4, 1)), cloudMat);
      puff.position.set((p - 1) * 5.2, (p === 1 ? 1.5 : 0), (p % 2) * 1.8);
      puff.scale.set(1.6, 0.55, 1.1);
      cg.add(puff);
    }
    root.add(cg);
    clouds.push({ group: cg, baseX, speed: 1.4 + (i % 3) * 0.5 });
  }
  const birdMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide }));
  const birds: { group: THREE.Group; ang: number; rad: number; alt: number; speed: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const bg = new THREE.Group();
    const wingL = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.65, 0.22)), birdMat);
    wingL.position.x = -0.32;
    wingL.rotation.z = 0.28;
    const wingR = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.65, 0.22)), birdMat);
    wingR.position.x = 0.32;
    wingR.rotation.z = -0.28;
    bg.add(wingL, wingR);
    root.add(bg);
    birds.push({ group: bg, ang: i * 0.85, rad: 22 + (i % 4) * 9, alt: 16 + (i % 3) * 4, speed: 0.32 + (i % 2) * 0.12 });
  }
  updaters.push((t) => {
    for (const c of clouds) {
      c.group.position.x = ((c.baseX + t * c.speed + 180) % 360) - 180;
    }
    for (const b of birds) {
      const a = b.ang + t * b.speed;
      b.group.position.set(Math.cos(a) * b.rad, b.alt + Math.sin(t * 2 + b.ang) * 0.6, -15 + Math.sin(a) * b.rad);
      b.group.rotation.y = -a;
      const flap = Math.sin(t * 11 + b.ang) * 0.35;
      b.group.children[0].rotation.z = 0.25 + flap;
      b.group.children[1].rotation.z = -0.25 - flap;
    }
  });

  // Instanced lush bushes & boulders outside combat lane
  const scatterFoliageAndRocks = (
    bushPositions: [number, number][],
    rockPositions: [number, number][]
  ) => {
    const dummy = new THREE.Object3D();
    if (bushPositions.length > 0) {
      const bushGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 1));
      const bushInst = new THREE.InstancedMesh(bushGeo, bushLeafMat, bushPositions.length);
      bushPositions.forEach(([bx, bz], idx) => {
        dummy.position.set(bx, 0.55, bz);
        dummy.rotation.set(0, idx * 1.1, 0);
        const sc = 0.85 + (idx % 4) * 0.22;
        dummy.scale.set(sc * 1.25, sc * 0.85, sc * 1.15);
        dummy.updateMatrix();
        bushInst.setMatrixAt(idx, dummy.matrix);
        bushInst.setColorAt(idx, new THREE.Color().setHSL(0.28 + (idx % 5) * 0.015, 0.52, 0.32 + (idx % 3) * 0.05));
      });
      bushInst.instanceMatrix.needsUpdate = true;
      if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
      bushInst.computeBoundingSphere();
      root.add(bushInst);
    }
    if (rockPositions.length > 0) {
      const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.1, 0));
      const rockInst = new THREE.InstancedMesh(rockGeo, rockFieldMat, rockPositions.length);
      rockPositions.forEach(([rx, rz], idx) => {
        dummy.position.set(rx, 0.55, rz);
        dummy.rotation.set(idx * 0.3, idx * 0.9, 0);
        const sc = 0.75 + (idx % 4) * 0.35;
        dummy.scale.set(sc * 1.3, sc * 0.75, sc);
        dummy.updateMatrix();
        rockInst.setMatrixAt(idx, dummy.matrix);
        rockInst.setColorAt(idx, new THREE.Color().setHSL(0.08, 0.12, 0.42 + (idx % 4) * 0.06));
      });
      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      rockInst.computeBoundingSphere();
      root.add(rockInst);
    }
  };

  const policeRedLights: THREE.Mesh[] = [];
  const policeBlueLights: THREE.Mesh[] = [];
  const addPoliceCar3D = (cx: number, cz: number, rotY: number) => {
    addDetailedCar(cx, cz, rotY, 0x0f172a, false, true);
    const bar = new THREE.Group();
    bar.position.set(cx, 1.72, cz);
    bar.rotation.y = rotY;
    const redL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.22)), redBeaconMat);
    redL.position.set(-0.28, 0, -0.15);
    const blueL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.22)), cyanGlowMat);
    blueL.position.set(0.28, 0, -0.15);
    policeRedLights.push(redL);
    policeBlueLights.push(blueL);
    bar.add(redL, blueL);
    root.add(bar);
  };

  // Wide Horizon Ground Plane (440x440) + Natural Meadow Flanks + Combat Corridor
  const snowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6eff7, roughness: 0.92, metalness: 0.02 }));
  const floorMat =
    theme === 'desert_compound'
      ? sandstoneMat
      : theme === 'alpine_bunker'
      ? snowMat
      : grassMat;

  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(440, 440)), floorMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  shootableWorldMeshes.push(ground);

  const corridorMat =
    theme === 'desert_compound'
      ? dirtMat
      : theme === 'refinery'
      ? concreteMat
      : asphaltMat;
  const corridor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(26, 140)), corridorMat);
  corridor.rotation.x = -Math.PI / 2;
  corridor.position.set(0, 0.02, -16);
  corridor.receiveShadow = true;
  root.add(corridor);

  // Sidewalks bordering combat street
  if (theme === 'dockyard' || theme === 'desert_compound' || theme === 'night_suburb') {
    addStaticBox(3.5, 0.18, 130, -14.2, 0, -16, concreteMat, 0, false);
    addStaticBox(3.5, 0.18, 130, 14.2, 0, -16, concreteMat, 0, false);
  }

  // Rolling Distant Horizon Hills ringing every outdoor theater (eliminates empty void edges)
  const hillMat =
    theme === 'desert_compound'
      ? sandstoneMat
      : theme === 'alpine_bunker'
      ? snowMat
      : grassMat;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const hRad = 128 + (i % 3) * 18;
    const hill = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(28 + (i % 3) * 10, 16 + (i % 4) * 7, 7)), hillMat);
    hill.position.set(Math.cos(ang) * hRad, 6, -15 + Math.sin(ang) * hRad);
    hill.rotation.y = i * 0.6;
    root.add(hill);
  }

  // Living World Patrol Helicopter in every outdoor theater
  addPatrolHelicopter(38, theme === 'citadel_rooftop' ? 20 : 26, 0.22);

  // Theme-Specific Houses, Cars, Landmarks & Moving Props
  if (theme === 'dockyard') {
    const waterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.14, metalness: 0.68 }));
    const water = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(280, 320)), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(148, -0.3, -20);
    root.add(water);

    addStaticBox(2.2, 0.7, 135, 14.5, 0, -14, concreteMat);

    // Lush coastal oak & pine groves + bushes along the left coastal park!
    const dockBushes: [number, number][] = [];
    const dockRocks: [number, number][] = [];
    for (let i = 0; i < 18; i++) {
      const tz = 28 - i * 5.8;
      if (i % 2 === 0) addOakTree3D(-27 - (i % 3) * 4, tz, 1.0 + (i % 3) * 0.22);
      else addPineTree3D(-29 - (i % 4) * 3.5, tz, 1.05 + (i % 2) * 0.2);
      dockBushes.push([-16 - (i % 3) * 2.5, tz - 2], [-34 - (i % 2) * 4, tz]);
      dockRocks.push([-24 - (i % 4) * 3, tz + 1.5]);
    }
    scatterFoliageAndRocks(dockBushes, dockRocks);

    // Harbor Port Warehouses & Customs Houses
    addHouse3D(-19.5, 12, 8.5, 7.2, 11, Math.PI / 2, true, true);
    addHouse3D(-20.0, -6, 9.0, 8.4, 12, Math.PI / 2, false, false);
    addHouse3D(-19.5, -28, 8.5, 7.5, 11, Math.PI / 2, true, true);
    addHouse3D(-18.5, -52, 10.0, 9.0, 10, 0, false, false);

    // Parked Civilian & Port Security Cars
    addDetailedCar(-7.2, 10.5, 0.35, 0xb91c1c, false, true);
    addDetailedCar(7.4, 3.2, -0.42, 0x1d4ed8, true, false);
    addDetailedCar(-7.8, -11.5, 0.18, 0xe2e8f0, false, true);
    addDetailedCar(6.8, -28.0, -0.55, 0x334155, true, false);
    addTacticalVehicle(-8.6, -2.5, 0.32, 0x3f4d36);
    addWatchtower3D(-12.5, -34, 0.3);
    addSupplyCratesCluster(-8.5, 14.5, 0.2);
    addSupplyCratesCluster(8.5, -18.5, -0.4);
    addStreetLamp3D(-12.2, 15, 1);
    addStreetLamp3D(-12.2, -14, 1);

    // Moored Cargo Ship + Moving Harbor Patrol Boat
    const ship = new THREE.Group();
    ship.position.set(42, 0, -24);
    const shipHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, 5.5, 58)), containerRustMat);
    shipHull.position.y = 2.4;
    const shipDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.6, 0.6, 56)), steelMat);
    shipDeck.position.y = 5.3;
    const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 9.5, 10)), concreteMat);
    bridge.position.set(0, 10.2, -18);
    const bridgeWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 1.4, 0.3)), cyanGlowMat);
    bridgeWin.position.set(0, 13.4, -12.9);
    ship.add(shipHull, shipDeck, bridge, bridgeWin);
    root.add(ship);

    const patrolBoat = new THREE.Group();
    const boatHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.5, 9.5)), concreteMat);
    boatHull.position.y = 0.6;
    const boatCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.8, 3.5)), steelMat);
    boatCab.position.set(0, 2.1, -0.5);
    const boatLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.25, 8, 8)), cyanGlowMat);
    boatLight.position.set(0, 3.2, -0.5);
    patrolBoat.add(boatHull, boatCab, boatLight);
    root.add(patrolBoat);
    updaters.push((t) => {
      patrolBoat.position.set(24 + Math.sin(t * 0.3) * 3, 0, ((t * 4.5) % 90) - 55);
    });

    const containerPlacements: [number, number, number, THREE.Material, number][] = [
      [-11.5, 0, 8, containerBlueMat, 0.04],
      [-11.5, 2.7, 8, containerRustMat, -0.02],
      [10.2, 0, -7, containerOliveMat, -0.05],
      [10.2, 2.7, -7, containerBlueMat, 0.03],
      [-10.8, 0, -21, containerRustMat, 0.02],
      [10.5, 0, -34, containerBlueMat, -0.04],
      [-11.2, 0, -40, containerOliveMat, 0.05],
      [7.0, 0, -8.5, containerRustMat, 0],
      [-4.2, 0, -23.5, containerBlueMat, 0],
      [6.0, 0, -43.5, containerOliveMat, 0],
    ];
    for (const [cx, cy, cz, mat, ry] of containerPlacements) {
      addStaticBox(3.0, 2.7, 7.6, cx, cy, cz, mat, ry);
    }

    const beacons: THREE.Mesh[] = [];
    for (const cz of [-10, -42, -75]) {
      const crane = new THREE.Group();
      const leg1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 23, 1.2)), containerRustMat);
      leg1.position.set(17, 11.5, cz);
      const leg2 = leg1.clone();
      leg2.position.set(17, 11.5, cz - 8);
      const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28, 1.5, 1.8)), containerRustMat);
      boom.position.set(11, 23, cz - 4);
      const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.35, 8, 8)), redBeaconMat);
      beacon.position.set(17, 24.1, cz - 4);
      beacons.push(beacon);
      crane.add(leg1, leg2, boom, beacon);
      root.add(crane);
    }
    updaters.push((t) => {
      const on = Math.sin(t * 4) > 0;
      beacons.forEach((b) => (b.visible = on));
    });
  } else if (theme === 'refinery') {
    // Daytime Valley Refinery surrounded by lush pine/oak forest, houses & utility trucks
    const refBushes: [number, number][] = [];
    const refRocks: [number, number][] = [];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tz = 28 - i * 4.8;
      if (i % 3 === 0) addOakTree3D(side * (24 + (i % 4) * 3), tz, 1.1);
      else addPineTree3D(side * (25 + (i % 3) * 4), tz, 1.05 + (i % 2) * 0.25);
      refBushes.push([side * (16 + (i % 3) * 2), tz]);
      refRocks.push([side * (21 + (i % 4) * 2.5), tz - 2]);
    }
    scatterFoliageAndRocks(refBushes, refRocks);

    addHouse3D(-18.5, 12, 8, 7.0, 10, Math.PI / 2, true, false);
    addHouse3D(18.5, -18, 8.5, 7.6, 11, -Math.PI / 2, false, false);
    addDetailedCar(-6.5, 11, 0.28, 0xf59e0b, true, true);
    addDetailedCar(7.2, -9, -0.35, 0xe2e8f0, false, true);
    addTacticalVehicle(-7.2, -27, 0.24, 0x334155);
    addWatchtower3D(-15, -36, 0.35);
    addWatchtower3D(15, 6, -0.35);

    const tankPositions: [number, number, number, number][] = [
      [-13, 6.8, 4, 3.6],
      [13, 8.2, -5, 4.2],
      [-13, 7.6, -22, 3.8],
      [13, 9.2, -34, 4.5],
      [0, 11.0, -56, 6.2],
    ];
    for (const [tx, th, tz, tr] of tankPositions) {
      const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(tr, tr, th, 22)), steelMat);
      tank.position.set(tx, th / 2, tz);
      tank.castShadow = enableShadows;
      tank.receiveShadow = true;
      root.add(tank);
      shootableWorldMeshes.push(tank);

      const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(tr + 0.05, tr + 0.05, 0.45, 22)), barrelMat);
      band.position.set(tx, th * 0.72, tz);
      const neonRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(tr + 0.06, 0.05, 8, 28)), cyanGlowMat);
      neonRing.rotation.x = Math.PI / 2;
      neonRing.position.set(tx, th * 0.94, tz);
      root.add(band, neonRing);
    }

    addStaticBox(4.2, 3.1, 4.2, 6.5, 0, -0.5, steelMat);
    addStaticBox(4.2, 3.2, 4.2, -7.0, 0, -19.5, steelMat);
    addStaticBox(4.2, 3.2, 4.2, 6.0, 0, -20.5, steelMat);
    addStaticBox(4.8, 3.2, 4.2, 0, 0, -41.5, steelMat);
  } else if (theme === 'desert_compound') {
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa66f46, roughness: 0.94, metalness: 0.02 }));
    const palmTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.9, metalness: 0.02 }));
    const palmLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b6e2e, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide }));
    const flagMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.85, side: THREE.DoubleSide }));

    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 34 - i * 5.2;
      const h = 8 + (i % 4) * 4.2;
      const cliff = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(6.2 + (i % 3) * 1.8, 1)), rockMat);
      cliff.position.set(side * (28 + (i % 4) * 4.5), h * 0.36, z);
      cliff.scale.set(1.4, h / 5.2, 1.5);
      cliff.rotation.y = i * 0.7;
      root.add(cliff);
    }

    const desBushes: [number, number][] = [];
    const desRocks: [number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rz = 26 - i * 4.2;
      desBushes.push([side * (15 + (i % 4) * 2.5), rz]);
      desRocks.push([side * (20 + (i % 5) * 3), rz - 1.5]);
    }
    scatterFoliageAndRocks(desBushes, desRocks);

    // Desert Town Houses ("Casas de Adobe/Estuco") flanking the road
    addHouse3D(-17.5, 15, 7.5, 6.0, 9.0, Math.PI / 2, false, false);
    addHouse3D(17.5, 12, 8.0, 6.4, 9.5, -Math.PI / 2, false, true);
    addHouse3D(-18.0, -4, 8.5, 6.8, 10.0, Math.PI / 2, true, false);
    addHouse3D(17.8, -18, 7.8, 6.2, 9.5, -Math.PI / 2, false, false);
    addHouse3D(-17.5, -34, 8.2, 6.5, 10.0, Math.PI / 2, false, true);
    addHouse3D(17.5, -38, 8.2, 7.0, 10.0, -Math.PI / 2, true, false);
    addHouse3D(-28.0, -20, 9.0, 7.4, 10.5, Math.PI / 2, false, true);
    addHouse3D(28.0, -4, 9.2, 7.0, 10.0, -Math.PI / 2, true, false);

    // Parked Pickups, Sedans & Armored MRAPs
    addDetailedCar(-7.5, 14.5, 0.25, 0xd97706, true, true);
    addDetailedCar(7.2, 2.5, -0.32, 0xe5e7eb, false, false);
    addTacticalVehicle(7.8, -1.5, -0.45, 0xb89566);
    addDetailedCar(-7.2, -21.0, 0.4, 0x991b1b, true, true);
    addTacticalVehicle(6.5, -34.0, -0.25, 0x8f7a58);

    // Lush Oasis Date Palms + Oak Trees
    for (const [px, pz] of [
      [-14.8, 22],
      [14.8, 20],
      [-14.8, -13],
      [14.8, -26],
      [-14.8, -44],
      [14.8, -46],
      [-23.5, 4],
      [23.5, -30],
    ]) {
      const palm = new THREE.Group();
      palm.position.set(px, 0, pz);
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.32, 6.5, 8)), palmTrunkMat);
      trunk.position.y = 3.25;
      trunk.rotation.z = px < 0 ? -0.08 : 0.08;
      palm.add(trunk);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.95, 3.3, 4)), palmLeafMat);
        frond.position.set(px < 0 ? 0.25 : -0.25, 6.4, 0);
        frond.rotation.z = Math.PI / 2.6;
        frond.rotation.y = (f / 6) * Math.PI * 2;
        palm.add(frond);
      }
      root.add(palm);
    }

    const flags: THREE.Mesh[] = [];
    for (const [fx, fz] of [
      [-11.5, -26],
      [11.5, -26],
    ]) {
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 6.5, 8)), steelMat);
      pole.position.set(fx, 3.25, fz);
      const flag = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 1.0)), flagMat);
      flag.position.set(fx + 0.9, 5.9, fz);
      flags.push(flag);
      root.add(pole, flag);
    }
    updaters.push((t) => {
      flags.forEach((f, idx) => {
        f.rotation.y = Math.sin(t * 4.5 + idx) * 0.24;
      });
    });

    addStaticBox(3.4, 2.8, 3.4, 0.5, 0, 2.6, sandstoneMat);
    addStaticBox(3.8, 3.0, 3.8, -6.5, 0, -14.5, sandstoneMat);
    addStaticBox(3.8, 3.0, 3.8, 7.0, 0, -14.5, sandstoneMat);
    addStaticBox(3.8, 3.0, 3.8, -6.5, 0, -30.5, sandstoneMat);
    addStaticBox(3.8, 3.0, 3.8, -5.5, 0, -47.5, sandstoneMat);
    addStaticBox(3.8, 3.0, 3.8, 5.5, 0, -47.5, sandstoneMat);
    addStaticBox(26, 6.5, 2.0, 0, 0, -54, sandstoneMat);
  } else if (theme === 'citadel_rooftop') {
    // Sunlit Daytime Rooftop Terrace & City Parks below
    const glassBuildingMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.skyscraperWindows,
        roughness: 0.2,
        metalness: 0.72,
      })
    );

    const skylineCoords: [number, number, number, number, number][] = [
      [-34, -14, -10, 14, 62],
      [36, -16, 5, 15, 68],
      [-32, -20, -45, 14, 56],
      [34, -10, -38, 13, 72],
      [0, -22, -84, 26, 60],
      [-30, -16, 22, 12, 52],
      [32, -18, -64, 16, 65],
      [-52, -12, -24, 16, 58],
      [52, -14, -18, 16, 64],
    ];
    for (const [sx, sy, sz, sw, sh] of skylineCoords) {
      const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, sh, sw)), glassBuildingMat);
      tower.position.set(sx, sy, sz);
      root.add(tower);
    }

    // Rooftop Garden Planters, Trees & Bushes + Green City Park below
    const roofBushes: [number, number][] = [];
    for (const [tx, tz] of [
      [-12.2, 8],
      [12.2, 4],
      [-12.2, -10],
      [12.2, -26],
      [-12.2, -40],
      [12.2, -40],
    ]) {
      addStaticBox(2.0, 0.75, 2.0, tx, 0, tz, concreteMat, 0, false);
      addOakTree3D(tx, tz, 0.75);
      roofBushes.push([tx, tz + 1.5], [tx, tz - 1.5]);
    }
    scatterFoliageAndRocks(roofBushes, []);

    // Executive Penthouse Structures + Security SUVs
    addHouse3D(-18, 10, 7.5, 5.5, 10, Math.PI / 2, false, false);
    addHouse3D(18, -16, 7.5, 6.2, 11, -Math.PI / 2, false, false);
    addDetailedCar(7.5, 11.5, -0.45, 0x0f172a, true, true);
    addDetailedCar(-7.2, -19.5, 0.35, 0x1e293b, true, false);

    addStaticBox(1.0, 1.35, 92, -13.5, 0, -14, concreteMat);
    addStaticBox(1.0, 1.35, 92, 13.5, 0, -14, concreteMat);
    addStaticBox(28, 2.2, 1.5, 0, 0, -56, concreteMat);

    const stripL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.14, 88)), cyanGlowMat);
    stripL.position.set(-12.9, 1.15, -14);
    const stripR = stripL.clone();
    stripR.position.x = 12.9;
    root.add(stripL, stripR);

    const heliRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 4.7, 36)), amberGlowMat);
    heliRing.rotation.x = -Math.PI / 2;
    heliRing.position.set(0, 0.04, 12);
    const hLeft = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.55, 3.2)), amberGlowMat);
    hLeft.rotation.x = -Math.PI / 2;
    hLeft.position.set(-1.1, 0.045, 12);
    const hRight = hLeft.clone();
    hRight.position.x = 1.1;
    const hCross = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.4, 0.55)), amberGlowMat);
    hCross.rotation.x = -Math.PI / 2;
    hCross.position.set(0, 0.045, 12);
    root.add(heliRing, hLeft, hRight, hCross);

    const heli = new THREE.Group();
    heli.position.set(-8.5, 0, -2.5);
    heli.rotation.y = 0.65;
    const heliBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.6, 4.8)), steelMat);
    heliBody.position.y = 1.25;
    const heliTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.55, 4.2)), steelMat);
    heliTail.position.set(0, 1.45, -4.1);
    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 2.25, 0);
    const blade1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.05, 0.28)), steelMat);
    const blade2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.05, 7.2)), steelMat);
    rotorHub.add(blade1, blade2);
    heli.add(heliBody, heliTail, rotorHub);
    root.add(heli);
    updaters.push((t) => {
      rotorHub.rotation.y = t * 1.4;
    });

    addStaticBox(3.5, 2.8, 3.5, -4.0, 0, 1.5, steelMat);
    addStaticBox(3.5, 2.9, 3.5, 6.8, 0, -13.5, steelMat);
    addStaticBox(3.5, 2.9, 3.5, -6.5, 0, -16.5, steelMat);
    addStaticBox(4.0, 3.0, 3.5, 0, 0, -32.5, steelMat);
    addStaticBox(3.6, 3.0, 3.6, -6.0, 0, -49.5, steelMat);
    addStaticBox(3.6, 3.0, 3.6, 6.0, 0, -49.5, steelMat);
  } else if (theme === 'night_suburb') {
    // Sunny Suburban Avenue with Green Lawns, Lush Oak & Pine Trees, Bushes & Neighborhood Houses
    const subBushes: [number, number][] = [];
    const subRocks: [number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tz = 26 - i * 4.4;
      if (i % 2 === 0) addOakTree3D(side * (14.8 + (i % 3) * 3.8), tz, 1.0 + (i % 3) * 0.2);
      else addPineTree3D(side * (24.5 + (i % 3) * 3.5), tz, 1.05 + (i % 2) * 0.22);
      subBushes.push([side * (13.4 + (i % 2) * 1.5), tz + 1.4], [side * (25 + (i % 3) * 3), tz - 1.2]);
      subRocks.push([side * (28 + (i % 4) * 3), tz]);
    }
    scatterFoliageAndRocks(subBushes, subRocks);

    addHouse3D(-19.5, 16, 9.0, 7.0, 11.5, Math.PI / 2, true, true);
    addHouse3D(19.5, 14, 8.8, 6.6, 11.0, -Math.PI / 2, false, true);
    addHouse3D(-19.8, -2, 9.2, 8.0, 12.0, Math.PI / 2, false, false);
    addHouse3D(19.8, -4, 9.0, 7.2, 11.5, -Math.PI / 2, true, true);
    addHouse3D(-19.5, -22, 8.8, 7.4, 11.0, Math.PI / 2, true, false);
    addHouse3D(19.5, -24, 9.4, 8.2, 12.0, -Math.PI / 2, false, true);
    addHouse3D(-19.0, -44, 9.5, 7.8, 12.0, Math.PI / 2, true, true);
    addHouse3D(19.0, -45, 9.5, 8.4, 12.0, -Math.PI / 2, false, false);
    // Second row neighborhood houses for deep town skyline
    addHouse3D(-34.0, 4, 9.0, 7.2, 11.0, Math.PI / 2, false, true);
    addHouse3D(34.0, -14, 9.0, 7.5, 11.0, -Math.PI / 2, true, true);

    for (const lz of [18, 2, -14, -30, -46]) {
      addStreetLamp3D(-12.2, lz, 1);
      addStreetLamp3D(12.2, lz, -1);
    }

    addPoliceCar3D(-7.4, 14, 0.32);
    addDetailedCar(7.6, 11, -0.25, 0x2563eb, false, true);
    addDetailedCar(-7.2, -6, 0.4, 0xe2e8f0, true, false);
    addPoliceCar3D(7.2, -16, -0.35);
    addDetailedCar(-7.8, -32, 0.18, 0xdc2626, false, true);
    addTacticalVehicle(7.8, -38, -0.3, 0x1e293b);

    addSupplyCratesCluster(-8.5, 4, 0.25);
    addSupplyCratesCluster(8.4, -24, -0.3);
    addStaticBox(4.4, 1.3, 1.2, 0, 0, -2, sandbagMat, 0, true);
    addStaticBox(3.8, 2.9, 3.8, -5.8, 0, -18.5, houseBrickMat, 0, true);
    addStaticBox(3.8, 2.9, 3.8, 6.2, 0, -19.5, concreteMat, 0, true);
    addStaticBox(4.2, 3.1, 4.0, 0, 0, -49, concreteMat, 0, true);
    addWatchtower3D(13.2, -48, -0.6);
  } else {
    // Bright Alpine Valley with Snow-Capped Mountains, Dense Pine Forest & Log Outposts
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.06 }));
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 34 - i * 5.2;
      const h = 10 + (i % 4) * 5.0;
      const peak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(10.5, h * 1.8, 6)), rockMat);
      peak.position.set(side * (30 + (i % 4) * 5), h * 0.72, z);
      peak.rotation.y = i * 0.9;
      root.add(peak);
    }

    const alpBushes: [number, number][] = [];
    const alpRocks: [number, number][] = [];
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tz = 30 - i * 3.1;
      addPineTree3D(side * (14.2 + (i % 5) * 3.2), tz, 0.95 + (i % 3) * 0.24);
      alpBushes.push([side * (16 + (i % 4) * 2.5), tz + 1.2]);
      alpRocks.push([side * (20 + (i % 4) * 3), tz - 1.0]);
    }
    scatterFoliageAndRocks(alpBushes, alpRocks);

    addHouse3D(-17.8, 12, 8.0, 6.2, 10.0, Math.PI / 2, false, true);
    addHouse3D(17.8, -14, 8.2, 6.5, 10.5, -Math.PI / 2, true, true);
    addHouse3D(-24.5, -30, 8.5, 6.8, 10.0, Math.PI / 2, false, true);
    addWatchtower3D(-12.5, -18, 0.4);
    addWatchtower3D(12.5, -38, -0.4);

    addTacticalVehicle(-7.5, 11, 0.28, 0x334155);
    addDetailedCar(7.4, 2.5, -0.35, 0xe2e8f0, true, true);
    addTacticalVehicle(7.2, -21, -0.28, 0x3f4d36);
    addDetailedCar(-7.2, -33, 0.3, 0x475569, true, true);

    addStaticBox(28, 8.2, 4.5, 0, 0, -56, concreteMat, 0, true);
    addStaticBox(9.5, 4.2, 5.2, 0, 0, -54.5, steelMat, 0, true);
    addSupplyCratesCluster(-8.4, 3, 0.15);
    addSupplyCratesCluster(8.2, -9, -0.2);
    addStaticBox(3.8, 2.9, 3.8, -6.2, 0, -14.5, concreteMat, 0, true);
    addStaticBox(3.8, 2.9, 3.8, 6.2, 0, -14.5, concreteMat, 0, true);
    addStaticBox(4.0, 3.0, 4.0, 0, 0, -32.5, steelMat, 0, true);
  }

  // Blinking hazard lights & police cruisers
  if (hazardLights.length > 0 || policeRedLights.length > 0) {
    updaters.push((t) => {
      const blink = Math.sin(t * 6.5) > 0;
      hazardLights.forEach((l) => {
        l.visible = blink;
      });
      const alt = Math.sin(t * 14) > 0;
      policeRedLights.forEach((l) => (l.visible = alt));
      policeBlueLights.forEach((l) => (l.visible = !alt));
    });
  }

  // Player Tactical Cover Barriers + Enemy Cover Props + Explosive Barrels
  for (const sector of mission.sectors) {
    const [cx, cy, cz] = sector.coverPos;
    const playerCoverMat = theme === 'desert_compound' ? sandbagMat : concreteMat;
    addStaticBox(3.5, 1.12, 0.58, cx, cy, cz, playerCoverMat, 0, true);
    addStaticBox(3.52, 0.08, 0.6, cx, cy + 1.12, cz, steelMat, 0, false);
    addStaticBox(0.65, 0.52, 0.45, cx - 2.1, cy, cz + 0.1, woodMat, 0.2, false);

    for (const enemy of sector.enemies) {
      if (enemy.coverHeight && enemy.coverHeight > 0.2) {
        const [ex, ey, ez] = enemy.position;
        const isSand = theme === 'desert_compound';
        const isSteel = theme === 'refinery';
        const propMat = isSand ? sandbagMat : isSteel ? steelMat : woodMat;
        const kind: DestructibleKind = isSand ? 'sandbag' : isSteel ? 'metal' : 'wood';
        const hp = isSand ? 95 : isSteel ? 140 : 72;
        addDestructibleBox(1.6, enemy.coverHeight, 1.05, ex, ey, ez + 0.85, propMat, kind, hp, 0, enemy.id);
      }
    }

    // Extra destructible tactical crates & glass guard booths in each sector
    const glassBoothMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.58,
      })
    );
    addDestructibleBox(1.3, 1.0, 0.9, cx + 3.2, cy, cz - 4.5, woodMat, 'wood', 60, 0.25);
    addDestructibleBox(1.1, 1.2, 0.25, cx - 3.6, cy + 0.8, cz - 5.2, glassBoothMat, 'glass', 25, -0.2);

    for (const barrelDef of sector.barrels) {
      const bGroup = new THREE.Group();
      const [bx, by, bz] = barrelDef.position;
      bGroup.position.set(bx, by, bz);

      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 1.18, 18)), barrelMat);
      body.position.y = 0.59;
      body.castShadow = enableShadows;
      body.receiveShadow = true;
      body.userData = { barrelId: barrelDef.id };

      const rimTop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.032, 8, 20)), steelMat);
      rimTop.rotation.x = Math.PI / 2;
      rimTop.position.y = 1.17;
      rimTop.userData = { barrelId: barrelDef.id };

      bGroup.add(body, rimTop);
      root.add(bGroup);
      shootableWorldMeshes.push(body);

      barrels.set(barrelDef.id, {
        id: barrelDef.id,
        mesh: bGroup,
        position: new THREE.Vector3(bx, by + 0.6, bz),
        exploded: false,
      });
    }
  }

  return {
    root,
    shootableWorldMeshes,
    barrels,
    destructibles,
    update: (elapsed: number) => {
      for (const fn of updaters) fn(elapsed);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
    },
  };
}

export interface ArenaCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  active?: boolean;
}

export interface ArenaJumpPad {
  id: string;
  x: number;
  z: number;
  radius: number;
  boostY: number;
}

export interface ArenaFloorSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  heightAt: (x: number, z: number) => number;
}

export interface BuiltSurvivalArena {
  root: THREE.Group;
  shootableWorldMeshes: THREE.Object3D[];
  colliders: ArenaCollider[];
  destructibles: Map<string, DestructibleProp>;
  barrels: Map<string, BarrelInstance>;
  jumpPads: ArenaJumpPad[];
  coverSpots: { x: number; z: number }[];
  getFloorHeightAt: (x: number, z: number) => number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function buildSurvivalArenaScene(
  scene: THREE.Scene,
  textures: ProceduralTextureCache,
  enableShadows: boolean
): BuiltSurvivalArena {
  const root = new THREE.Group();
  scene.add(root);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const shootableWorldMeshes: THREE.Object3D[] = [];
  const colliders: ArenaCollider[] = [];
  const destructibles = new Map<string, DestructibleProp>();
  const barrels = new Map<string, BarrelInstance>();
  const jumpPads: ArenaJumpPad[] = [];
  const floorSurfaces: ArenaFloorSurface[] = [];
  const coverSpots: { x: number; z: number }[] = [];
  const extraTextures: THREE.Texture[] = [];
  const updaters: ((elapsed: number) => void)[] = [];
  let propSeq = 0;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Bright Sunlit Daytime 220x220m Interactive Tactical Valley!
  scene.background = new THREE.Color(0xc6e2f7);
  scene.fog = new THREE.FogExp2(0xc6e2f7, 0.0019);

  const sky = createSkyDome('#1a65bf', '#69b7ed', '#dceeff');
  sky.mesh.scale.setScalar(2.35);
  root.add(sky.mesh);
  geometries.push(sky.geo);
  materials.push(sky.mat);
  extraTextures.push(sky.tex);

  // Visible Daytime Sun Disc
  const sunDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(24, 28)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false }))
  );
  sunDisc.position.set(170, 210, -280);
  sunDisc.lookAt(0, 2, 0);
  root.add(sunDisc);

  const hemi = new THREE.HemisphereLight(0xbce3ff, 0x4d7337, 1.05);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff4d6, 2.05);
  keyLight.position.set(68, 98, 52);
  if (enableShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 320;
    keyLight.shadow.camera.left = -118;
    keyLight.shadow.camera.right = 118;
    keyLight.shadow.camera.top = 118;
    keyLight.shadow.camera.bottom = -118;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
  rimLight.position.set(-68, 38, -88);
  root.add(rimLight);

  // Materials
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 0.92, metalness: 0.02 }));
  const dirtMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.dirtPath, roughness: 0.94, metalness: 0.02 }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.85, metalness: 0.08 }));
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.86, metalness: 0.05 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.gunmetal, color: 0x64748b, roughness: 0.38, metalness: 0.8 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.8, metalness: 0.05 }));
  const barrelMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.hazardDrum, roughness: 0.44, metalness: 0.55 }));
  const containerBlueMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedBlue, roughness: 0.56, metalness: 0.45 }));
  const containerRustMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedRust, roughness: 0.62, metalness: 0.42 }));
  const containerOliveMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedOlive, roughness: 0.58, metalness: 0.42 }));
  const sandbagMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.sandbag, roughness: 0.94, metalness: 0.02 }));
  const houseStuccoMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.buildingFacade, roughness: 0.86, metalness: 0.04 }));
  const houseBrickMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.buildingBrick, roughness: 0.88, metalness: 0.05 }));
  const roofTileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c3b29, roughness: 0.85, metalness: 0.08 }));
  const riverMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.65 }));
  const glassWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.56,
    })
  );
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x593e25, roughness: 0.92 }));
  const pineLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26632a, roughness: 0.85 }));
  const oakLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x418232, roughness: 0.84 }));
  const bushLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7a2c, roughness: 0.88 }));
  const rockFieldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f7780, roughness: 0.92, metalness: 0.05 }));
  const cloudMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false }));
  const amberGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const limeGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  const redBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));

  // Huge Valley Floor (520x520 lush grass meadow)
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(520, 520)), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  shootableWorldMeshes.push(ground);

  // Paved Crossroads & Dirt Patrol Trails spanning ±108m
  const roadNS = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11, 218)), asphaltMat);
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.set(0, 0.015, 0);
  roadNS.receiveShadow = true;
  const roadEW = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(218, 11)), asphaltMat);
  roadEW.rotation.x = -Math.PI / 2;
  roadEW.position.set(0, 0.02, 0);
  roadEW.receiveShadow = true;
  const plazaPad = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(21, 36)), concreteMat);
  plazaPad.rotation.x = -Math.PI / 2;
  plazaPad.position.set(0, 0.025, 0);
  plazaPad.receiveShadow = true;
  const ringTrail = new THREE.Mesh(trackGeo(new THREE.RingGeometry(62, 68, 56)), dirtMat);
  ringTrail.rotation.x = -Math.PI / 2;
  ringTrail.position.set(0, 0.012, 0);
  root.add(roadNS, roadEW, plazaPad, ringTrail);

  // Sparkling River running along West Valley (x = -38) with 4 Walkable Bridges!
  const riverBed = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.5, 224)), riverMat);
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(-38, 0.01, 0);
  root.add(riverBed);
  for (const bz of [-72, -24, 24, 72]) {
    const bridgeDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 0.16, 6.4)), woodMat);
    bridgeDeck.position.set(-38, 0.08, bz);
    bridgeDeck.receiveShadow = true;
    root.add(bridgeDeck);
    const railN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 0.65, 0.2)), steelMat);
    railN.position.set(-38, 0.45, bz - 3.1);
    const railS = railN.clone();
    railS.position.set(-38, 0.45, bz + 3.1);
    root.add(railN, railS);
  }

  const addColliderBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    registerCollider = true
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = true;
    root.add(mesh);
    shootableWorldMeshes.push(mesh);
    if (registerCollider) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        height: h,
        active: true,
      });
    }
    return mesh;
  };

  // Shootable / Destructible Box (crates, sandbags, concrete walls, glass panels) with automatic collider removal
  const addDestructibleArenaBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.MeshStandardMaterial,
    kind: DestructibleKind,
    hp: number,
    registerCoverSpot = false
  ) => {
    const instMat = trackMat(mat.clone());
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), instMat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = true;
    const propId = `arena_prop_${++propSeq}`;
    mesh.userData = { propId };
    root.add(mesh);
    shootableWorldMeshes.push(mesh);

    const colliderIndex = colliders.length;
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      height: h,
      active: true,
    });

    destructibles.set(propId, {
      id: propId,
      kind,
      mesh,
      hp,
      maxHp: hp,
      destroyed: false,
      center: new THREE.Vector3(x, y + h / 2, z),
      colliderIndex,
      materials: [instMat],
      baseColors: [instMat.color.getHex()],
    });

    if (registerCoverSpot) {
      coverSpots.push({ x: x + (x > 0 ? 1.7 : -1.7), z });
    }
    return mesh;
  };

  // Walkable Elevated Platforms + Ramps so players can fight vertically (CoD Mobile high ground!)
  const addElevatedPlatformWithRamp = (
    px: number,
    pz: number,
    pw: number,
    pd: number,
    elevY: number,
    rampSide: 'north' | 'south' | 'east' | 'west'
  ) => {
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pw, 0.45, pd)), steelMat);
    deck.position.set(px, elevY - 0.225, pz);
    deck.castShadow = enableShadows;
    deck.receiveShadow = true;
    root.add(deck);
    shootableWorldMeshes.push(deck);

    // 4 Corner Support Pillars
    for (const sx of [-pw / 2 + 0.45, pw / 2 - 0.45]) {
      for (const sz of [-pd / 2 + 0.45, pd / 2 - 0.45]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, elevY, 0.42)), steelMat);
        leg.position.set(px + sx, elevY / 2, pz + sz);
        root.add(leg);
      }
    }

    // Destructible glass / sandbag cover rails around deck
    addDestructibleArenaBox(pw * 0.55, 1.05, 0.35, px, elevY, pz - pd / 2 + 0.35, glassWallMat, 'glass', 40);
    addDestructibleArenaBox(pw * 0.55, 1.05, 0.35, px, elevY, pz + pd / 2 - 0.35, glassWallMat, 'glass', 40);

    floorSurfaces.push({
      minX: px - pw / 2,
      maxX: px + pw / 2,
      minZ: pz - pd / 2,
      maxZ: pz + pd / 2,
      heightAt: () => elevY,
    });

    // Ramp leading up cleanly
    const rampLen = 7.2;
    const rampW = 3.2;
    const rampDiag = Math.hypot(rampLen, elevY);
    const rampPitch = Math.atan2(elevY, rampLen);
    const rampMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rampW, 0.28, rampDiag)), concreteMat);
    rampMesh.receiveShadow = true;
    rampMesh.castShadow = enableShadows;

    if (rampSide === 'south') {
      rampMesh.position.set(px, elevY / 2 - 0.1, pz + pd / 2 + rampLen / 2);
      rampMesh.rotation.x = rampPitch;
      floorSurfaces.push({
        minX: px - rampW / 2,
        maxX: px + rampW / 2,
        minZ: pz + pd / 2,
        maxZ: pz + pd / 2 + rampLen,
        heightAt: (_x, z) => {
          const t = THREE.MathUtils.clamp((pz + pd / 2 + rampLen - z) / rampLen, 0, 1);
          return t * elevY;
        },
      });
    } else if (rampSide === 'north') {
      rampMesh.position.set(px, elevY / 2 - 0.1, pz - pd / 2 - rampLen / 2);
      rampMesh.rotation.x = -rampPitch;
      floorSurfaces.push({
        minX: px - rampW / 2,
        maxX: px + rampW / 2,
        minZ: pz - pd / 2 - rampLen,
        maxZ: pz - pd / 2,
        heightAt: (_x, z) => {
          const t = THREE.MathUtils.clamp((z - (pz - pd / 2 - rampLen)) / rampLen, 0, 1);
          return t * elevY;
        },
      });
    } else if (rampSide === 'east') {
      rampMesh.rotation.y = Math.PI / 2;
      rampMesh.position.set(px + pw / 2 + rampLen / 2, elevY / 2 - 0.1, pz);
      rampMesh.rotation.z = -rampPitch;
      floorSurfaces.push({
        minX: px + pw / 2,
        maxX: px + pw / 2 + rampLen,
        minZ: pz - rampW / 2,
        maxZ: pz + rampW / 2,
        heightAt: (x) => {
          const t = THREE.MathUtils.clamp((px + pw / 2 + rampLen - x) / rampLen, 0, 1);
          return t * elevY;
        },
      });
    } else {
      rampMesh.rotation.y = Math.PI / 2;
      rampMesh.position.set(px - pw / 2 - rampLen / 2, elevY / 2 - 0.1, pz);
      rampMesh.rotation.z = rampPitch;
      floorSurfaces.push({
        minX: px - pw / 2 - rampLen,
        maxX: px - pw / 2,
        minZ: pz - rampW / 2,
        maxZ: pz + rampW / 2,
        heightAt: (x) => {
          const t = THREE.MathUtils.clamp((x - (px - pw / 2 - rampLen)) / rampLen, 0, 1);
          return t * elevY;
        },
      });
    }
    root.add(rampMesh);
    coverSpots.push({ x: px, z: pz });
  };

  // Kinetic Jump Pads launching players skyward for fast CoD rotations
  const addJumpPad = (id: string, x: number, z: number, boostY = 14.5) => {
    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.75, 2.0, 0.22, 20)), steelMat);
    base.position.set(x, 0.11, z);
    const glowRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.45, 0.08, 8, 24)), limeGlowMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(x, 0.28, z);
    const innerDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.15, 20)), cyanGlowMat);
    innerDisc.rotation.x = -Math.PI / 2;
    innerDisc.position.set(x, 0.24, z);
    root.add(base, glowRing, innerDisc);
    updaters.push((t) => {
      glowRing.position.y = 0.28 + ((t * 1.4) % 0.65);
      const s = 1 + ((t * 1.4) % 0.65) * 0.25;
      glowRing.scale.setScalar(s);
    });
    jumpPads.push({ id, x, z, radius: 2.0, boostY });
  };

  // Explosive Red Fuel Barrels around the map
  const addArenaBarrel = (id: string, bx: number, bz: number) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0, bz);
    const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 1.24, 18)), barrelMat);
    body.position.y = 0.62;
    body.castShadow = enableShadows;
    body.receiveShadow = true;
    body.userData = { barrelId: id };
    const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.45, 0.035, 8, 20)), steelMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.23;
    rim.userData = { barrelId: id };
    bGroup.add(body, rim);
    root.add(bGroup);
    shootableWorldMeshes.push(body);
    barrels.set(id, {
      id,
      mesh: bGroup,
      position: new THREE.Vector3(bx, 0.62, bz),
      exploded: false,
    });
  };

  // Composite Village/Outpost House with collider
  const addArenaHouse = (
    hx: number,
    hz: number,
    w: number,
    h: number,
    d: number,
    useBrick: boolean,
    pitchedRoof: boolean
  ) => {
    const wallMat = useBrick ? houseBrickMat : houseStuccoMat;
    addColliderBox(w, h, d, hx, 0, hz, wallMat, true);
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.45, d + 0.3)), concreteMat);
    plinth.position.set(hx, 0.22, hz);
    root.add(plinth);
    if (pitchedRoof) {
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.7, 4)), roofTileMat);
      roof.position.set(hx, h + 1.35, hz);
      roof.rotation.y = Math.PI / 4;
      root.add(roof);
    } else {
      const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.45, d + 0.3)), concreteMat);
      parapet.position.set(hx, h + 0.22, hz);
      root.add(parapet);
    }
    coverSpots.push({ x: hx + (w / 2 + 2.2), z: hz }, { x: hx - (w / 2 + 2.2), z: hz });
  };

  // Destructible Military Armored Truck / Vehicle with exploding wreck state & collider removal
  const addArenaVehicle = (vx: number, vz: number, rotY: number, hex: number) => {
    const veh = new THREE.Group();
    veh.position.set(vx, 0, vz);
    veh.rotation.y = rotY;
    const vMat = trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45, metalness: 0.55 }));
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9 }));
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.3, 5.2)), vMat);
    hull.position.set(0, 1.15, 0);
    hull.castShadow = enableShadows;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.85, 2.5)), vMat);
    cabin.position.set(0, 2.15, 0.3);

    const propId = `arena_veh_${++propSeq}`;
    hull.userData = { propId };
    cabin.userData = { propId };

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 14));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.15, 1.6],
      [1.15, 1.6],
      [-1.15, -1.6],
      [1.15, -1.6],
    ]) {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.position.set(wx, 0.55, wz);
      wheel.userData = { propId };
      veh.add(wheel);
    }
    veh.add(hull, cabin);
    root.add(veh);
    shootableWorldMeshes.push(hull, cabin);

    const halfSpan = Math.abs(Math.sin(rotY)) > 0.6 ? 2.5 : 1.5;
    const halfDepth = Math.abs(Math.sin(rotY)) > 0.6 ? 1.5 : 2.5;
    const colliderIndex = colliders.length;
    colliders.push({
      minX: vx - halfSpan,
      maxX: vx + halfSpan,
      minZ: vz - halfDepth,
      maxZ: vz + halfDepth,
      height: 2.6,
      active: true,
    });
    destructibles.set(propId, {
      id: propId,
      kind: 'vehicle',
      mesh: veh,
      hp: 210,
      maxHp: 210,
      destroyed: false,
      center: new THREE.Vector3(vx, 1.25, vz),
      explosive: true,
      explosionRadius: 7.5,
      explosionDamage: 120,
      colliderIndex,
      materials: [vMat],
      baseColors: [hex],
    });
    coverSpots.push({ x: vx + (vx >= 0 ? -3.0 : 3.0), z: vz });
  };

  // Natural Perimeter Cliff Hills & Forest Ridge ringing the 220x220m Valley
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const hRad = 148 + (i % 3) * 18;
    const hill = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(34 + (i % 4) * 9, 22 + (i % 4) * 8, 7)),
      i % 2 === 0 ? grassMat : rockFieldMat
    );
    hill.position.set(Math.cos(ang) * hRad, 8, Math.sin(ang) * hRad);
    hill.rotation.y = i * 0.55;
    root.add(hill);
  }
  // Low tactical sandbag boundary markers near ±108m perimeter (destructible!)
  for (let p = -84; p <= 84; p += 42) {
    addDestructibleArenaBox(7.0, 1.15, 1.2, p, 0, -106, sandbagMat, 'sandbag', 140);
    addDestructibleArenaBox(7.0, 1.15, 1.2, p, 0, 106, sandbagMat, 'sandbag', 140);
    addDestructibleArenaBox(1.2, 1.15, 7.0, -106, 0, p, sandbagMat, 'sandbag', 140);
    addDestructibleArenaBox(1.2, 1.15, 7.0, 106, 0, p, sandbagMat, 'sandbag', 140);
  }

  // Central Helipad + Destructible Tactical Cover Ring
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.8, 5.4, 36)), amberGlowMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.035, 0);
  root.add(ring);
  addDestructibleArenaBox(4.0, 1.35, 1.1, 0, 0, 9.5, sandbagMat, 'sandbag', 120, true);
  addDestructibleArenaBox(4.0, 1.35, 1.1, 0, 0, -9.5, sandbagMat, 'sandbag', 120, true);
  addDestructibleArenaBox(1.2, 1.35, 4.2, -10.5, 0, 0, concreteMat, 'concrete', 160, true);
  addDestructibleArenaBox(1.2, 1.35, 4.2, 10.5, 0, 0, concreteMat, 'concrete', 160, true);

  // Elevated High-Ground Tactical Bunkers + Ramps!
  addElevatedPlatformWithRamp(-22, 0, 7.5, 7.5, 2.7, 'south');
  addElevatedPlatformWithRamp(26, -24, 8.0, 8.0, 2.9, 'west');
  addElevatedPlatformWithRamp(0, -68, 9.0, 7.5, 3.0, 'south');

  // 4 Kinetic Jump Pads for aerial flanks
  addJumpPad('jp_nw', -46, -46, 15.0);
  addJumpPad('jp_ne', 46, -46, 15.0);
  addJumpPad('jp_sw', -46, 46, 15.0);
  addJumpPad('jp_se', 46, 46, 15.0);

  // Rotating Radar Tower at North-East Hilltop
  const radarTower = new THREE.Group();
  radarTower.position.set(22, 0, -24);
  addColliderBox(2.6, 7.5, 2.6, 22, 0, -24, steelMat, true);
  const radarDish = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 1.4, 0.35)), cyanGlowMat);
  radarDish.position.set(0, 8.6, 0);
  radarTower.add(radarDish);
  root.add(radarTower);
  updaters.push((t) => {
    radarDish.rotation.y = t * 1.1;
  });

  // 4 Expanded Valley Sectors across ±105m: Villages, Cargo Yards, Fuel Depots & Watchtowers
  // 1) East Village
  addArenaHouse(54, -20, 9.5, 7.0, 11.5, true, true);
  addArenaHouse(62, 18, 8.8, 6.4, 10.5, false, true);
  addArenaHouse(38, 40, 9.0, 7.2, 11.0, true, false);
  addArenaHouse(36, -54, 8.6, 6.6, 10.0, false, true);
  addArenaHouse(84, -4, 9.2, 7.2, 11.0, true, true);
  // 2) West Timber & River Outpost
  addArenaHouse(-58, -18, 8.8, 6.6, 10.5, false, true);
  addArenaHouse(-56, 30, 9.2, 7.0, 11.5, true, true);
  addArenaHouse(-54, -58, 8.4, 6.2, 10.0, false, false);
  addArenaHouse(-86, 6, 9.0, 7.0, 11.0, false, true);
  // 3) North & South Compounds
  addArenaHouse(-16, -64, 9.8, 7.4, 11.5, true, false);
  addArenaHouse(18, 62, 9.4, 7.2, 11.0, false, true);
  addArenaHouse(-2, 86, 10.0, 7.6, 11.5, true, true);

  // Destructible Supply Crates & Low Concrete Walls across Midfield Lanes
  const destructibleSpots: [number, number, DestructibleKind, number, number][] = [
    [-16, 10, 'wood', 1.5, 65],
    [16, -10, 'wood', 1.5, 65],
    [-12, -28, 'wood', 1.6, 70],
    [14, 28, 'wood', 1.6, 70],
    [32, 14, 'concrete', 2.6, 145],
    [-30, -34, 'concrete', 2.6, 145],
    [48, -36, 'sandbag', 3.4, 115],
    [-52, 48, 'sandbag', 3.4, 115],
    [68, 42, 'wood', 1.8, 75],
    [-70, -42, 'wood', 1.8, 75],
    [0, -44, 'concrete', 3.6, 150],
    [0, 44, 'concrete', 3.6, 150],
    [-74, 34, 'wood', 1.8, 70],
    [74, -34, 'wood', 1.8, 70],
  ];
  for (const [dx, dz, kind, w, hp] of destructibleSpots) {
    const mat = kind === 'wood' ? woodMat : kind === 'concrete' ? concreteMat : sandbagMat;
    addDestructibleArenaBox(w, 1.28, 1.2, dx, 0, dz, mat, kind, hp, true);
  }

  // Shipping Containers across Midfield
  addColliderBox(3.0, 2.7, 7.6, -16, 0, -16, containerBlueMat);
  addColliderBox(3.0, 2.7, 7.6, 16, 0, -16, containerRustMat);
  addColliderBox(7.6, 2.7, 3.0, -16, 0, 18, containerOliveMat);
  addColliderBox(7.6, 2.7, 3.0, 16, 0, 18, containerBlueMat);
  addColliderBox(3.2, 2.8, 7.6, 40, 0, -8, containerRustMat);
  addColliderBox(7.6, 2.8, 3.2, -60, 0, 4, containerOliveMat);
  addColliderBox(3.2, 2.8, 7.6, 0, 0, -34, containerBlueMat);
  addColliderBox(3.2, 2.8, 7.6, -16, 0, 48, containerRustMat);
  addColliderBox(7.6, 2.8, 3.2, 68, 0, 62, containerOliveMat);
  addColliderBox(7.6, 2.8, 3.2, -68, 0, -64, containerBlueMat);

  // Cylindrical Fuel Silos
  for (const [fx, fz] of [
    [-26, -48],
    [28, 50],
    [66, -48],
    [-68, 66],
  ]) {
    const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.3, 3.3, 7.4, 18)), steelMat);
    tank.position.set(fx, 3.7, fz);
    tank.castShadow = enableShadows;
    root.add(tank);
    shootableWorldMeshes.push(tank);
    colliders.push({ minX: fx - 3.3, maxX: fx + 3.3, minZ: fz - 3.3, maxZ: fz + 3.3, height: 7.4, active: true });
    coverSpots.push({ x: fx + 4.4, z: fz });
  }

  // 14 Explosive Fuel Barrels near key choke points!
  const barrelCoords: [number, number][] = [
    [-8.5, -13],
    [8.5, 13],
    [-14.5, 15],
    [14.5, -15],
    [-33, 2],
    [34, -6],
    [-52, -12],
    [50, 14],
    [-22, -40],
    [22, 40],
    [-4, -62],
    [6, 58],
    [68, -22],
    [-72, 22],
  ];
  barrelCoords.forEach(([bx, bz], idx) => addArenaBarrel(`arena_barrel_${idx}`, bx, bz));

  // Destructible Vehicles parked around the 220x220 valley roads
  addArenaVehicle(-10, -24, 0.35, 0x3f4d36);
  addArenaVehicle(11, 24, -0.4, 0xb91c1c);
  addArenaVehicle(34, 10, 1.35, 0x1d4ed8);
  addArenaVehicle(-26, 34, -0.65, 0x8f7a58);
  addArenaVehicle(8, -76, 0.9, 0x334155);
  addArenaVehicle(-64, -38, 0.2, 0xd97706);
  addArenaVehicle(78, 36, -0.45, 0x0f766e);
  addArenaVehicle(-78, -74, 0.75, 0x475569);

  // 4 Outer Quadrant Watchtowers with Glass Windows
  for (const [wx, wz] of [
    [-82, -82],
    [82, -82],
    [-82, 82],
    [82, 82],
  ]) {
    addColliderBox(3.2, 7.6, 3.2, wx, 0, wz, steelMat, true);
    addDestructibleArenaBox(2.4, 1.4, 0.22, wx, 6.2, wz + 1.65, glassWallMat, 'glass', 35);
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.38, 8, 8)), amberGlowMat);
    beacon.position.set(wx, 8.2, wz);
    root.add(beacon);
  }

  // 58 Composite Oak & Pine Trees with trunk colliders across the huge valley
  const treeSpots: [number, number, boolean, number][] = [
    [-12, 8, true, 1.1],
    [13, -7, false, 1.15],
    [-20, -10, true, 1.2],
    [21, 10, false, 1.1],
    [-24, 20, false, 1.05],
    [25, -28, true, 1.25],
    [-10, -38, false, 1.15],
    [12, 36, true, 1.2],
    [-24, -56, true, 1.15],
    [24, -58, false, 1.2],
    [-26, 56, false, 1.15],
    [28, 58, true, 1.2],
    [-42, -30, true, 1.2],
    [-42, 16, false, 1.1],
    [-42, 48, true, 1.25],
    [-42, -62, false, 1.15],
    [-62, -26, true, 1.3],
    [-64, 14, false, 1.2],
    [-66, 44, true, 1.15],
    [-66, -46, false, 1.25],
    [40, -28, false, 1.2],
    [40, 22, true, 1.15],
    [42, 54, false, 1.25],
    [44, -58, true, 1.1],
    [62, -16, true, 1.25],
    [64, 28, false, 1.2],
    [66, -48, false, 1.3],
    [64, 48, true, 1.15],
    [-6, 62, true, 1.15],
    [8, -64, false, 1.25],
    [-4, -22, false, 0.95],
    [18, 28, true, 1.1],
    [-18, -28, true, 1.05],
    [34, -4, false, 1.15],
    [-28, 8, true, 1.1],
    [54, -2, true, 1.2],
    [-58, -6, false, 1.15],
    [0, 68, false, 1.25],
    [0, -68, true, 1.25],
    [-70, 0, true, 1.3],
    [70, 0, false, 1.3],
    [-52, 68, false, 1.2],
    [52, -68, true, 1.2],
    [-68, 28, false, 1.15],
    [68, -28, true, 1.15],
    [-28, 68, true, 1.2],
    [28, -68, false, 1.2],
    [-46, -2, true, 1.1],
    [46, 38, false, 1.15],
    [-16, 32, false, 1.05],
    [16, -34, true, 1.05],
    [-62, -68, false, 1.25],
    [62, 68, true, 1.25],
    [-72, -34, true, 1.2],
    [72, 34, false, 1.2],
    [-38, -72, false, 1.25],
    [38, 72, true, 1.25],
    [72, -10, true, 1.15],
  ];

  for (const [tx, tz, isOak, sc] of treeSpots) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    tree.scale.setScalar(sc);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 3.1, 8)), trunkMat);
    trunk.position.y = 1.55;
    trunk.castShadow = enableShadows;
    tree.add(trunk);
    if (isOak) {
      const cMain = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(2.15, 1)), oakLeafMat);
      cMain.position.set(0, 4.2, 0);
      cMain.castShadow = enableShadows;
      const cL = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.45, 1)), pineLeafMat);
      cL.position.set(-1.15, 3.6, 0.45);
      const cR = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.4, 1)), oakLeafMat);
      cR.position.set(1.15, 3.7, -0.45);
      tree.add(cMain, cL, cR);
    } else {
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.2 - k * 0.45, 3.1 - k * 0.35, 7)), pineLeafMat);
        cone.position.y = 3.3 + k * 1.45;
        cone.castShadow = enableShadows;
        tree.add(cone);
      }
    }
    root.add(tree);
    // Register trunk collider so players and bots navigate smoothly around trees
    colliders.push({ minX: tx - 0.55, maxX: tx + 0.55, minZ: tz - 0.55, maxZ: tz + 0.55, height: 3.2, active: true });
  }

  // Instanced Bushes (110) & Boulders (70) across the 220x220 Valley
  const dummy = new THREE.Object3D();
  const bushCount = 110;
  const bushGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 1));
  const bushInst = new THREE.InstancedMesh(bushGeo, bushLeafMat, bushCount);
  for (let i = 0; i < bushCount; i++) {
    const ang = (i / bushCount) * Math.PI * 2 + (i % 5) * 0.4;
    const rad = 16 + ((i * 23) % 86);
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    dummy.position.set(bx, 0.55, bz);
    dummy.rotation.set(0, i * 0.9, 0);
    const sc = 0.8 + (i % 4) * 0.25;
    dummy.scale.set(sc * 1.25, sc * 0.85, sc * 1.15);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    bushInst.setColorAt(i, new THREE.Color().setHSL(0.28 + (i % 5) * 0.015, 0.52, 0.33 + (i % 3) * 0.05));
  }
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  root.add(bushInst);

  const rockCount = 70;
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.15, 0));
  const rockInst = new THREE.InstancedMesh(rockGeo, rockFieldMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const ang = (i / rockCount) * Math.PI * 2 + 0.35;
    const rad = 22 + ((i * 29) % 82);
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    dummy.position.set(rx, 0.55, rz);
    dummy.rotation.set(i * 0.4, i * 1.1, 0);
    const sc = 0.75 + (i % 4) * 0.35;
    dummy.scale.set(sc * 1.3, sc * 0.75, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    rockInst.setColorAt(i, new THREE.Color().setHSL(0.08, 0.1, 0.44 + (i % 4) * 0.06));
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  // Living Sky: Fluffy Drifting Clouds, Circling Bird Flock & Patrol Helicopter
  const clouds: { group: THREE.Group; baseX: number; speed: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const cg = new THREE.Group();
    const baseX = -210 + i * 32;
    cg.position.set(baseX, 68 + (i % 3) * 9, -155 + (i % 5) * 72);
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(7.6 - p * 1.5, 1)), cloudMat);
      puff.position.set((p - 1) * 5.8, p === 1 ? 1.6 : 0, (p % 2) * 2);
      puff.scale.set(1.6, 0.55, 1.1);
      cg.add(puff);
    }
    root.add(cg);
    clouds.push({ group: cg, baseX, speed: 1.4 + (i % 3) * 0.5 });
  }

  const birdMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide }));
  const birds: { group: THREE.Group; ang: number; rad: number; alt: number; speed: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const bg = new THREE.Group();
    const wingL = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.65, 0.22)), birdMat);
    wingL.position.x = -0.32;
    const wingR = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.65, 0.22)), birdMat);
    wingR.position.x = 0.32;
    bg.add(wingL, wingR);
    root.add(bg);
    birds.push({ group: bg, ang: i * 0.55, rad: 38 + (i % 4) * 16, alt: 22 + (i % 3) * 4, speed: 0.24 + (i % 2) * 0.1 });
  }

  const heli = new THREE.Group();
  const hBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.5, 4.8)), steelMat);
  const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.5, 4.0)), steelMat);
  hTail.position.set(0, 0.2, -3.9);
  const hGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.9, 1.4)), cyanGlowMat);
  hGlass.position.set(0, -0.1, 2.2);
  const hHub = new THREE.Group();
  hHub.position.set(0, 1.0, 0);
  hHub.add(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 0.06, 0.3)), steelMat),
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.06, 7.6)), steelMat)
  );
  const hStrobe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.26, 8, 8)), redBeaconMat);
  hStrobe.position.set(0, 0.7, -5.5);
  heli.add(hBody, hTail, hGlass, hHub, hStrobe);
  root.add(heli);

  updaters.push((t) => {
    for (const c of clouds) {
      c.group.position.x = ((c.baseX + t * c.speed + 230) % 460) - 230;
    }
    for (const b of birds) {
      const a = b.ang + t * b.speed;
      b.group.position.set(Math.cos(a) * b.rad, b.alt + Math.sin(t * 2 + b.ang) * 0.7, Math.sin(a) * b.rad);
      b.group.rotation.y = -a;
      const flap = Math.sin(t * 11 + b.ang) * 0.35;
      b.group.children[0].rotation.z = 0.25 + flap;
      b.group.children[1].rotation.z = -0.25 - flap;
    }
    const ha = t * 0.16;
    heli.position.set(Math.cos(ha) * 76, 38 + Math.sin(t * 1.1) * 1.0, Math.sin(ha) * 76);
    heli.rotation.y = -ha;
    heli.rotation.z = 0.14;
    hHub.rotation.y = t * 22;
    hStrobe.visible = Math.sin(t * 8) > 0;
  });

  // Supply / RPG Station Pad near spawn (0, 0, 22)
  const pad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.8, 2.0, 0.14, 20)), cyanGlowMat);
  pad.position.set(0, 0.07, 22);
  addColliderBox(1.5, 0.95, 1.1, 0, 0.14, 24.5, woodMat, true);
  root.add(pad);

  const radarRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.4, 0.05, 8, 24)), cyanGlowMat);
  radarRing.rotation.x = Math.PI / 2;
  radarRing.position.set(0, 1.4, 24.5);
  root.add(radarRing);

  const getFloorHeightAt = (x: number, z: number): number => {
    let bestY = 0;
    for (const s of floorSurfaces) {
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        bestY = Math.max(bestY, s.heightAt(x, z));
      }
    }
    return bestY;
  };

  return {
    root,
    shootableWorldMeshes,
    colliders,
    destructibles,
    barrels,
    jumpPads,
    coverSpots,
    getFloorHeightAt,
    bounds: { minX: -110, maxX: 110, minZ: -110, maxZ: 110 },
    update: (elapsed: number) => {
      radarRing.position.y = 1.4 + Math.sin(elapsed * 2.5) * 0.16;
      radarRing.rotation.z = elapsed * 1.1;
      for (const fn of updaters) fn(elapsed);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
    },
  };
}
