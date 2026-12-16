import * as THREE from 'three';
import { EnvironmentTheme, MissionDef } from '../types/game';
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

  let fogColor = 0xc9936a;
  let fogDensity = 0.008;
  let skyColors: [string, string, string] = ['#1b2f4f', '#835a68', '#e59f6c'];
  let hemiSky = 0xaad0f2;
  let hemiGround = 0x544132;
  let hemiIntensity = 0.78;
  let keyColor = 0xffcfa0;
  let keyIntensity = 1.75;
  let keyPos: [number, number, number] = [28, 36, 18];

  if (theme === 'refinery') {
    fogColor = 0x0b1320;
    fogDensity = 0.0125;
    skyColors = ['#04070e', '#0c1829', '#192c46'];
    hemiSky = 0x567ba8;
    hemiGround = 0x1a1e24;
    hemiIntensity = 0.65;
    keyColor = 0x93c5fd;
    keyIntensity = 1.25;
    keyPos = [-20, 38, 22];
  } else if (theme === 'desert_compound') {
    fogColor = 0xdcb889;
    fogDensity = 0.0068;
    skyColors = ['#23629e', '#84b7db', '#e6c598'];
    hemiSky = 0xc6e6ff;
    hemiGround = 0xa37b4f;
    hemiIntensity = 0.9;
    keyColor = 0xfff0d4;
    keyIntensity = 1.95;
    keyPos = [32, 46, 24];
  } else if (theme === 'citadel_rooftop') {
    fogColor = 0x182336;
    fogDensity = 0.009;
    skyColors = ['#080e1a', '#1b2b48', '#445875'];
    hemiSky = 0x86b1e6;
    hemiGround = 0x1c2536;
    hemiIntensity = 0.72;
    keyColor = 0xfdba74;
    keyIntensity = 1.45;
    keyPos = [-28, 32, 16];
  } else if (theme === 'night_suburb') {
    fogColor = 0x0b101c;
    fogDensity = 0.0115;
    skyColors = ['#03060c', '#0b1528', '#1c2b44'];
    hemiSky = 0x6488b4;
    hemiGround = 0x181c22;
    hemiIntensity = 0.62;
    keyColor = 0x93c5fd;
    keyIntensity = 1.1;
    keyPos = [22, 34, 18];
  } else if (theme === 'alpine_bunker') {
    fogColor = 0xa9bccf;
    fogDensity = 0.0085;
    skyColors = ['#345275', '#7494b5', '#cbd5e1'];
    hemiSky = 0xe2e8f0;
    hemiGround = 0x475569;
    hemiIntensity = 0.92;
    keyColor = 0xf8fafc;
    keyIntensity = 1.65;
    keyPos = [-24, 42, 22];
  }

  scene.background = new THREE.Color(fogColor);
  scene.fog = new THREE.FogExp2(fogColor, fogDensity);

  const sky = createSkyDome(skyColors[0], skyColors[1], skyColors[2]);
  root.add(sky.mesh);
  geometries.push(sky.geo);
  materials.push(sky.mat);
  extraTextures.push(sky.tex);

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(keyColor, keyIntensity);
  keyLight.position.set(keyPos[0], keyPos[1], keyPos[2]);
  if (enableShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.camera.left = -45;
    keyLight.shadow.camera.right = 45;
    keyLight.shadow.camera.top = 45;
    keyLight.shadow.camera.bottom = -45;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const rimLight = new THREE.DirectionalLight(theme === 'desert_compound' ? 0xfde68a : 0x60a5fa, 0.65);
  rimLight.position.set(-20, 18, -55);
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
  const roofTileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3024, roughness: 0.85, metalness: 0.08 }));
  const amberGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const redBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const whiteHeadlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));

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
    addStaticBox(1.15, 0.9, 1.15, cx, 0, cz, woodMat, rotY, true);
    addStaticBox(0.9, 0.72, 0.9, cx + 0.95, 0, cz + 0.35, containerOliveMat, rotY + 0.3, true);
    addStaticBox(0.7, 0.55, 0.7, cx + 0.1, 0.9, cz - 0.05, woodMat, rotY - 0.25, true);
  };

  const pineTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 }));
  const pineLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e4620, roughness: 0.85 }));
  const addPineTree3D = (tx: number, tz: number, scale = 1.0) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, tz);
    tree.scale.setScalar(scale);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 2.6, 8)), pineTrunkMat);
    trunk.position.y = 1.3;
    tree.add(trunk);
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.1 - i * 0.42, 3.0 - i * 0.35, 7)), pineLeafMat);
      cone.position.y = 3.1 + i * 1.45;
      cone.castShadow = enableShadows;
      tree.add(cone);
    }
    root.add(tree);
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

  // Extended Ground Plane
  const snowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe5ef, roughness: 0.92, metalness: 0.02 }));
  const floorMat =
    theme === 'desert_compound'
      ? sandstoneMat
      : theme === 'refinery'
      ? grateMat
      : theme === 'alpine_bunker'
      ? snowMat
      : asphaltMat;

  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(260, 260)), floorMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  shootableWorldMeshes.push(ground);

  const corridorMat = theme === 'desert_compound' ? concreteMat : asphaltMat;
  const corridor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24, 125)), corridorMat);
  corridor.rotation.x = -Math.PI / 2;
  corridor.position.set(0, 0.02, -14);
  corridor.receiveShadow = true;
  root.add(corridor);

  // Sidewalks bordering combat street
  if (theme === 'dockyard' || theme === 'desert_compound' || theme === 'night_suburb') {
    addStaticBox(3.5, 0.18, 120, -13.5, 0, -14, concreteMat, 0, false);
    addStaticBox(3.5, 0.18, 120, 13.5, 0, -14, concreteMat, 0, false);
  }

  // Living World Patrol Helicopter in every outdoor theater
  addPatrolHelicopter(34, theme === 'citadel_rooftop' ? 18 : 24, 0.22);

  // Theme-Specific Houses, Cars, Landmarks & Moving Props
  if (theme === 'dockyard') {
    const sunDisc = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(18, 32)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xffb36b, fog: false }))
    );
    sunDisc.position.set(42, 22, -165);
    sunDisc.lookAt(0, 2, 0);
    root.add(sunDisc);

    const waterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d3b54, roughness: 0.14, metalness: 0.72 }));
    const water = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(240, 240)), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(122, -0.35, -20);
    root.add(water);

    addStaticBox(2.2, 0.7, 135, 14.5, 0, -14, concreteMat);

    // Harbor Port Warehouses & Customs Houses on Left Street Side ("Casas / Almacenes")
    addHouse3D(-18.5, 12, 8.5, 7.2, 11, Math.PI / 2, true, true);
    addHouse3D(-19.0, -6, 9.0, 8.4, 12, Math.PI / 2, false, false);
    addHouse3D(-18.5, -28, 8.5, 7.5, 11, Math.PI / 2, true, true);
    addHouse3D(-17.5, -52, 10.0, 9.0, 10, 0, false, false);

    // Parked Civilian & Port Security Cars ("Autos")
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

    // Moored Cargo Ship + Moving Harbor Patrol Boat!
    const ship = new THREE.Group();
    ship.position.set(38, 0, -24);
    const shipHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, 5.5, 58)), containerRustMat);
    shipHull.position.y = 2.4;
    const shipDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.6, 0.6, 56)), steelMat);
    shipDeck.position.y = 5.3;
    const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 9.5, 10)), concreteMat);
    bridge.position.set(0, 10.2, -18);
    const bridgeWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 1.4, 0.3)), amberGlowMat);
    bridgeWin.position.set(0, 13.4, -12.9);
    ship.add(shipHull, shipDeck, bridge, bridgeWin);
    root.add(ship);

    // Moving Harbor Patrol Boat gliding in water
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

    // Containers & Cranes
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
    for (const [lx, ly, lz] of [
      [-9, 6.8, 8],
      [9, 6.8, -10],
      [-9, 6.8, -26],
      [9, 6.8, -38],
    ]) {
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.2, ly, 8)), steelMat);
      pole.position.set(lx, ly / 2, lz);
      const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.32, 0.5)), amberGlowMat);
      lamp.position.set(lx, ly, lz);
      root.add(pole, lamp);
      const pLight = new THREE.PointLight(0xfb923c, 22, 28, 1.7);
      pLight.position.set(lx * 0.85, ly - 0.5, lz);
      root.add(pLight);
    }

    // Refinery Operations Buildings ("Casas de Control / Talleres") & Response SUVs ("Autos")
    addHouse3D(-18, 12, 8, 7.0, 10, Math.PI / 2, true, false);
    addHouse3D(18, -18, 8.5, 7.6, 11, -Math.PI / 2, false, false);
    addDetailedCar(-6.5, 11, 0.28, 0xf59e0b, true, true);
    addDetailedCar(7.2, -9, -0.35, 0xe2e8f0, false, true);
    addTacticalVehicle(-7.2, -27, 0.24, 0x334155);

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

    const flames: THREE.Mesh[] = [];
    const flameLights: THREE.PointLight[] = [];
    for (const [fx, fz] of [
      [-16, -48],
      [16, -52],
    ]) {
      const stack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.8, 22, 12)), steelMat);
      stack.position.set(fx, 11, fz);
      const flame = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(1.15, 3.4, 10)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xff7b1a }))
      );
      flame.position.set(fx, 23.4, fz);
      const fLight = new THREE.PointLight(0xff6b00, 32, 35, 1.5);
      fLight.position.set(fx, 24, fz);
      flames.push(flame);
      flameLights.push(fLight);
      root.add(stack, flame, fLight);
    }
    updaters.push((t) => {
      flames.forEach((fl, idx) => {
        const s = 0.88 + Math.sin(t * 14 + idx * 2) * 0.18;
        fl.scale.set(s, 0.85 + Math.cos(t * 19 + idx) * 0.25, s);
        flameLights[idx].intensity = 28 + Math.sin(t * 17 + idx) * 10;
      });
    });

    addStaticBox(4.2, 3.1, 4.2, 6.5, 0, -0.5, steelMat);
    addStaticBox(4.2, 3.2, 4.2, -7.0, 0, -19.5, steelMat);
    addStaticBox(4.2, 3.2, 4.2, 6.0, 0, -20.5, steelMat);
    addStaticBox(4.8, 3.2, 4.2, 0, 0, -41.5, steelMat);
  } else if (theme === 'desert_compound') {
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa66f46, roughness: 0.94, metalness: 0.02 }));
    const palmTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.9, metalness: 0.02 }));
    const palmLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b6e2e, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide }));
    const flagMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.85, side: THREE.DoubleSide }));

    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 32 - i * 5.0;
      const h = 7 + (i % 4) * 3.8;
      const cliff = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(5.8 + (i % 3) * 1.5, 1)), rockMat);
      cliff.position.set(side * (24 + (i % 3) * 3), h * 0.35, z);
      cliff.scale.set(1.35, h / 5.5, 1.5);
      cliff.rotation.y = i * 0.7;
      root.add(cliff);
    }

    // Desert Town Houses ("Casas de Adobe/Estuco") flanking the road!
    addHouse3D(-16.5, 15, 7.5, 6.0, 9.0, Math.PI / 2, false, false);
    addHouse3D(16.5, 12, 8.0, 6.4, 9.5, -Math.PI / 2, false, true);
    addHouse3D(-17.0, -4, 8.5, 6.8, 10.0, Math.PI / 2, true, false);
    addHouse3D(16.8, -18, 7.8, 6.2, 9.5, -Math.PI / 2, false, false);
    addHouse3D(-16.5, -34, 8.2, 6.5, 10.0, Math.PI / 2, false, true);
    addHouse3D(16.5, -38, 8.2, 7.0, 10.0, -Math.PI / 2, true, false);

    // Parked Pickups, Sedans & Armored MRAPs ("Autos")
    addDetailedCar(-7.5, 14.5, 0.25, 0xd97706, true, true);
    addDetailedCar(7.2, 2.5, -0.32, 0xe5e7eb, false, false);
    addTacticalVehicle(7.8, -1.5, -0.45, 0xb89566);
    addDetailedCar(-7.2, -21.0, 0.4, 0x991b1b, true, true);
    addTacticalVehicle(6.5, -34.0, -0.25, 0x8f7a58);

    // Palm trees & Animated Outpost Flags
    for (const [px, pz] of [
      [-14.5, 22],
      [14.5, 20],
      [-14.5, -13],
      [14.5, -26],
      [-14.5, -44],
    ]) {
      const palm = new THREE.Group();
      palm.position.set(px, 0, pz);
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.32, 6.2, 8)), palmTrunkMat);
      trunk.position.y = 3.1;
      trunk.rotation.z = px < 0 ? -0.08 : 0.08;
      palm.add(trunk);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.9, 3.2, 4)), palmLeafMat);
        frond.position.set(px < 0 ? 0.25 : -0.25, 6.1, 0);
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
    // Citadel Rooftop
    const glassBuildingMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.skyscraperWindows,
        emissiveMap: textures.skyscraperWindows,
        emissive: 0xffffff,
        emissiveIntensity: 0.5,
        roughness: 0.2,
        metalness: 0.8,
      })
    );

    const skylineCoords: [number, number, number, number, number][] = [
      [-30, -15, -10, 12, 62],
      [32, -18, 5, 14, 68],
      [-28, -22, -45, 14, 56],
      [30, -12, -38, 12, 72],
      [0, -24, -78, 24, 58],
      [-26, -18, 22, 11, 52],
      [28, -20, -64, 15, 65],
    ];
    for (const [sx, sy, sz, sw, sh] of skylineCoords) {
      const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, sh, sw)), glassBuildingMat);
      tower.position.set(sx, sy, sz);
      root.add(tower);
    }

    // Executive Penthouse Structures ("Casas / Módulos de Azotea") + Security SUVs ("Autos")
    addHouse3D(-17, 10, 7.5, 5.5, 10, Math.PI / 2, false, false);
    addHouse3D(17, -16, 7.5, 6.2, 11, -Math.PI / 2, false, false);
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
    addHouse3D(-18.5, 16, 9.0, 7.0, 11.5, Math.PI / 2, true, true);
    addHouse3D(18.5, 14, 8.8, 6.6, 11.0, -Math.PI / 2, false, true);
    addHouse3D(-18.8, -2, 9.2, 8.0, 12.0, Math.PI / 2, false, false);
    addHouse3D(18.8, -4, 9.0, 7.2, 11.5, -Math.PI / 2, true, true);
    addHouse3D(-18.5, -22, 8.8, 7.4, 11.0, Math.PI / 2, true, false);
    addHouse3D(18.5, -24, 9.4, 8.2, 12.0, -Math.PI / 2, false, true);
    addHouse3D(-18.0, -44, 9.5, 7.8, 12.0, Math.PI / 2, true, true);
    addHouse3D(18.0, -45, 9.5, 8.4, 12.0, -Math.PI / 2, false, false);

    for (const lz of [18, 2, -14, -30, -46]) {
      addStreetLamp3D(-12.2, lz, 1);
      addStreetLamp3D(12.2, lz, -1);
      if (lz === 18 || lz === -14 || lz === -46) {
        const sLight = new THREE.PointLight(0xfbbf24, 18, 28, 1.8);
        sLight.position.set(0, 5.4, lz);
        root.add(sLight);
      }
    }

    addPoliceCar3D(-7.4, 14, 0.32);
    addDetailedCar(7.6, 11, -0.25, 0x2563eb, false, true);
    addDetailedCar(-7.2, -6, 0.4, 0xe2e8f0, true, false);
    addPoliceCar3D(7.2, -16, -0.35);
    addDetailedCar(-7.8, -32, 0.18, 0xdc2626, false, true);
    addTacticalVehicle(7.8, -38, -0.3, 0x1e293b);

    for (const [tx, tz] of [
      [-13.8, 7],
      [13.8, 4],
      [-13.8, -12],
      [13.8, -32],
    ]) {
      addPineTree3D(tx, tz, 0.95);
    }
    addSupplyCratesCluster(-8.5, 4, 0.25);
    addSupplyCratesCluster(8.4, -24, -0.3);
    addStaticBox(4.4, 1.3, 1.2, 0, 0, -2, sandbagMat, 0, true);
    addStaticBox(3.8, 2.9, 3.8, -5.8, 0, -18.5, houseBrickMat, 0, true);
    addStaticBox(3.8, 2.9, 3.8, 6.2, 0, -19.5, concreteMat, 0, true);
    addStaticBox(4.2, 3.1, 4.0, 0, 0, -49, concreteMat, 0, true);
    addWatchtower3D(13.2, -48, -0.6);
  } else {
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.08 }));
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 30 - i * 5.2;
      const h = 8 + (i % 4) * 4.2;
      const peak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(8.5, h * 1.7, 5)), rockMat);
      peak.position.set(side * (26 + (i % 3) * 4), h * 0.7, z);
      peak.rotation.y = i * 0.9;
      root.add(peak);
    }

    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      addPineTree3D(side * (14.5 + (i % 3) * 2.5), 24 - i * 4.8, 0.9 + (i % 3) * 0.22);
    }

    addHouse3D(-16.8, 12, 8.0, 6.2, 10.0, Math.PI / 2, false, false);
    addHouse3D(16.8, -14, 8.2, 6.5, 10.5, -Math.PI / 2, false, false);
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
        const propMat =
          theme === 'desert_compound'
            ? sandbagMat
            : theme === 'refinery'
            ? steelMat
            : woodMat;
        addStaticBox(1.5, enemy.coverHeight, 1.1, ex, ey, ez + 0.85, propMat, 0, true);
      }
    }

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
}

export interface BuiltSurvivalArena {
  root: THREE.Group;
  shootableWorldMeshes: THREE.Object3D[];
  colliders: ArenaCollider[];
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
  const extraTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  scene.background = new THREE.Color(0x162235);
  scene.fog = new THREE.FogExp2(0x162235, 0.0082);

  const sky = createSkyDome('#0a1324', '#1e3556', '#4a6484');
  root.add(sky.mesh);
  geometries.push(sky.geo);
  materials.push(sky.mat);
  extraTextures.push(sky.tex);

  const hemi = new THREE.HemisphereLight(0x8bb4e8, 0x1c212b, 0.85);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffdcb0, 1.55);
  keyLight.position.set(28, 44, 24);
  if (enableShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.camera.left = -45;
    keyLight.shadow.camera.right = 45;
    keyLight.shadow.camera.top = 45;
    keyLight.shadow.camera.bottom = -45;
    keyLight.shadow.bias = -0.0005;
  }
  root.add(keyLight);

  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.85, metalness: 0.08 }));
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.86, metalness: 0.05 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.gunmetal, color: 0x64748b, roughness: 0.38, metalness: 0.8 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.8, metalness: 0.05 }));
  const containerBlueMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedBlue, roughness: 0.56, metalness: 0.45 }));
  const containerRustMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedRust, roughness: 0.62, metalness: 0.42 }));
  const containerOliveMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugatedOlive, roughness: 0.58, metalness: 0.42 }));
  const sandbagMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.sandbag, roughness: 0.94, metalness: 0.02 }));
  const amberGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));

  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(180, 180)), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  shootableWorldMeshes.push(ground);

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
      });
    }
    return mesh;
  };

  // Perimeter Concrete Compound Walls
  addColliderBox(70, 4.2, 2.0, 0, 0, -34, concreteMat);
  addColliderBox(70, 4.2, 2.0, 0, 0, 34, concreteMat);
  addColliderBox(2.0, 4.2, 68, -34, 0, 0, concreteMat);
  addColliderBox(2.0, 4.2, 68, 34, 0, 0, concreteMat);

  // Tactical Cover Clusters, Cargo Containers & Bunkers across the Arena
  addColliderBox(3.0, 2.7, 7.6, -13, 0, -10, containerBlueMat);
  addColliderBox(3.0, 2.7, 7.6, 13, 0, -10, containerRustMat);
  addColliderBox(7.6, 2.7, 3.0, -11, 0, 12, containerOliveMat);
  addColliderBox(7.6, 2.7, 3.0, 11, 0, 12, containerBlueMat);
  addColliderBox(3.6, 1.35, 1.1, 0, 0, 5, sandbagMat);
  addColliderBox(3.6, 1.35, 1.1, 0, 0, -16, sandbagMat);
  addColliderBox(1.2, 1.35, 4.0, -7, 0, 0, sandbagMat);
  addColliderBox(1.2, 1.35, 4.0, 7, 0, 0, sandbagMat);
  addColliderBox(2.2, 1.6, 2.2, -20, 0, 0, woodMat);
  addColliderBox(2.2, 1.6, 2.2, 20, 0, 0, woodMat);
  addColliderBox(3.2, 2.6, 3.2, -22, 0, -22, steelMat);
  addColliderBox(3.2, 2.6, 3.2, 22, 0, -22, steelMat);

  // Central Elevated Helipad Marking
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 4.6, 36)), amberGlowMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.03, 0);
  root.add(ring);

  // Corner Guard Watchtowers
  for (const [wx, wz] of [
    [-29, -29],
    [29, -29],
    [-29, 29],
    [29, 29],
  ]) {
    addColliderBox(2.8, 6.2, 2.8, wx, 0, wz, steelMat, true);
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 8, 8)), amberGlowMat);
    beacon.position.set(wx, 6.6, wz);
    root.add(beacon);
  }

  // Supply / RPG Station Pad near spawn (0, 0, 18)
  const pad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.6, 1.8, 0.14, 20)), cyanGlowMat);
  pad.position.set(0, 0.07, 19);
  const crate = addColliderBox(1.4, 0.9, 1.0, 0, 0.14, 21.5, woodMat, true);
  crate.castShadow = enableShadows;
  root.add(pad);

  const radarRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.4, 0.05, 8, 24)), cyanGlowMat);
  radarRing.rotation.x = Math.PI / 2;
  radarRing.position.set(0, 1.4, 21.5);
  root.add(radarRing);

  return {
    root,
    shootableWorldMeshes,
    colliders,
    bounds: { minX: -32, maxX: 32, minZ: -32, maxZ: 32 },
    update: (elapsed: number) => {
      radarRing.position.y = 1.4 + Math.sin(elapsed * 2.5) * 0.16;
      radarRing.rotation.z = elapsed * 1.1;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
    },
  };
}
