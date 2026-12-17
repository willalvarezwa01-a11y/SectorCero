import * as THREE from 'three';
import { WeaponCustomization, WeaponId } from '../types/game';
import { ProceduralTextureCache } from './proceduralTextures';

export interface BuiltWeapon {
  root: THREE.Group;
  boltGroup: THREE.Group;
  magGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  opticCenterLocal: THREE.Vector3;
  dispose: () => void;
}

function createBeveledExtrude(
  points: [number, number][],
  depth: number,
  bevel = 0.004
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function buildWeapon3D(
  weaponId: WeaponId,
  config: WeaponCustomization,
  textures: ProceduralTextureCache,
  includeArms = true
): BuiltWeapon {
  const root = new THREE.Group();
  const boltGroup = new THREE.Group();
  const magGroup = new THREE.Group();
  const leftArmGroup = new THREE.Group();
  const rightArmGroup = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const camoTex = textures.camoTextures[config.camo];
  const isGold = config.camo === 'gold_prestige';

  const receiverMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: camoTex,
      color: isGold ? 0xffdf80 : 0xffffff,
      metalness: isGold ? 0.94 : 0.78,
      roughness: isGold ? 0.2 : 0.3,
      clearcoat: isGold ? 0.45 : 0.15,
      clearcoatRoughness: 0.35,
    })
  );

  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.gunmetal,
      color: 0xaab4c2,
      metalness: 0.9,
      roughness: 0.25,
    })
  );

  const polymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stippleGrip,
      color: 0x3b4048,
      metalness: 0.06,
      roughness: 0.82,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16191e,
      metalness: 0.04,
      roughness: 0.92,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.98,
      roughness: 0.12,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      metalness: 0.92,
      roughness: 0.2,
    })
  );

  const opticGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      metalness: 0.12,
      roughness: 0.04,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1.0,
    })
  );

  const reticleGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: config.optic === 'acog_2x' ? 0x22c55e : 0xef4444,
    })
  );

  const tritiumMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  const laserEmitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));

  let railY = 0.065;
  let opticZ = 0.02;
  let barrelZ = -0.35;
  let barrelY = 0.032;
  let handguardZ = -0.18;

  // Helper to add realistic trigger + guard + selector + ejection port
  const addTriggerAssembly = (x: number, y: number, z: number) => {
    const guardBottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.005, 0.052)), polymerMat);
    guardBottom.position.set(x, y - 0.022, z);
    const guardFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.024, 0.006)), polymerMat);
    guardFront.position.set(x, y - 0.01, z - 0.024);
    guardFront.rotation.x = -0.25;
    const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.008)), chromeMat);
    trigger.position.set(x, y - 0.006, z + 0.005);
    trigger.rotation.x = 0.32;
    root.add(guardBottom, guardFront, trigger);
  };

  // Helper to add tactical PEQ-15 laser box + flashlight on rails
  const addTacticalAccessories = (railTopY: number, zPos: number, sideOffset: number) => {
    // PEQ-15 Laser Module
    const peqBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.02, 0.068)), polymerMat);
    peqBody.position.set(0.012, railTopY + 0.012, zPos);
    const peqLens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.008, 10)), laserEmitMat);
    peqLens.rotation.x = Math.PI / 2;
    peqLens.position.set(0.02, railTopY + 0.012, zPos - 0.035);
    root.add(peqBody, peqLens);

    // Tactical Weapon Light on right rail
    const lightBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.011, 0.085, 14)), darkSteelMat);
    lightBody.rotation.x = Math.PI / 2;
    lightBody.position.set(sideOffset, railTopY - 0.026, zPos - 0.02);
    const lightGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.01, 12)), opticGlassMat);
    lightGlass.position.set(sideOffset, railTopY - 0.026, zPos - 0.064);
    root.add(lightBody, lightGlass);
  };

  if (weaponId === 'glock19') {
    railY = 0.052;
    opticZ = 0.04;
    barrelZ = -0.175;
    barrelY = 0.03;
    handguardZ = -0.06;

    // Polymer Frame with under-barrel Picatinny rail
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.026, 0.215)), polymerMat);
    frame.position.set(0, 0.004, -0.02);
    root.add(frame);

    // Underbarrel tactical flashlight
    const x300 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.024, 0.075)), darkSteelMat);
    x300.position.set(0, -0.016, -0.095);
    const x300Bezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 14)), chromeMat);
    x300Bezel.rotation.x = Math.PI / 2;
    x300Bezel.position.set(0, -0.016, -0.135);
    root.add(x300, x300Bezel);

    // Ergonomic Stippled Grip
    const gripGeo = trackGeo(
      createBeveledExtrude(
        [
          [-0.022, 0.0],
          [0.024, 0.0],
          [0.039, -0.125],
          [-0.008, -0.125],
        ],
        0.029,
        0.003
      )
    );
    gripGeo.rotateY(Math.PI / 2);
    const grip = new THREE.Mesh(gripGeo, polymerMat);
    grip.position.set(0, -0.058, 0.068);
    root.add(grip);

    addTriggerAssembly(0, -0.012, 0.005);

    // Reciprocating Machined Slide with serrations & ejection port
    const slide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.037, 0.036, 0.228)), receiverMat);
    slide.position.set(0, 0.032, -0.022);
    boltGroup.add(slide);

    for (let sz = 0.04; sz <= 0.075; sz += 0.009) {
      const serration = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.039, 0.022, 0.004)), darkSteelMat);
      serration.position.set(0, 0.032, sz);
      boltGroup.add(serration);
    }

    // Visible brass barrel hood in ejection port
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.038)), brassMat);
    hood.position.set(0.007, 0.045, -0.035);
    boltGroup.add(hood);

    // Tritium 3-dot Night Sights
    const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.009, 0.009)), darkSteelMat);
    frontPost.position.set(0, 0.054, -0.126);
    const frontDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0018, 8, 8)), tritiumMat);
    frontDot.position.set(0, 0.055, -0.121);
    const rearLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.009, 0.01)), darkSteelMat);
    rearLeft.position.set(-0.009, 0.054, 0.08);
    const rearRight = rearLeft.clone();
    rearRight.position.x = 0.009;
    boltGroup.add(frontPost, frontDot, rearLeft, rearRight);

    // Barrel
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.07, 16)), chromeMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.148);
    root.add(barrel);

    // Magazine with baseplate
    const magLen = config.magazine === 'extended' ? 0.165 : 0.115;
    const magMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, magLen, 0.036)), darkSteelMat);
    magMesh.rotation.x = 0.24;
    magMesh.position.set(0, -0.065 - (config.magazine === 'extended' ? 0.02 : 0), 0.072);
    const basePlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.014, 0.044)), polymerMat);
    basePlate.rotation.x = 0.24;
    basePlate.position.set(0, -0.12 - (config.magazine === 'extended' ? 0.042 : 0), 0.086);
    magGroup.add(magMesh, basePlate);
  } else if (weaponId === 'mp5a3') {
    railY = 0.08;
    opticZ = 0.02;
    barrelZ = -0.35;
    barrelY = 0.034;
    handguardZ = -0.18;

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.055, 0.34)), receiverMat);
    upper.position.set(0, 0.038, -0.01);
    root.add(upper);

    // Top Picatinny Claw Mount
    for (let z = 0.09; z >= -0.09; z -= 0.025) {
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.01, 0.013)), darkSteelMat);
      rail.position.set(0, 0.07, z);
      root.add(rail);
    }

    const cockingTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 16)), darkSteelMat);
    cockingTube.rotation.x = Math.PI / 2;
    cockingTube.position.set(0, 0.056, -0.2);
    const cockingHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.03, 10)), polymerMat);
    cockingHandle.rotation.z = Math.PI / 2.6;
    cockingHandle.position.set(-0.022, 0.062, -0.27);
    root.add(cockingTube, cockingHandle);

    // Ribbed Tropical/Tactical Handguard + Flashlight
    const hg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.031, 0.21, 14)), polymerMat);
    hg.rotation.x = Math.PI / 2;
    hg.position.set(0, 0.022, -0.2);
    root.add(hg);
    addTacticalAccessories(0.058, -0.21, 0.035);

    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.034, 0.18)), polymerMat);
    lower.position.set(0, -0.002, 0.05);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.033, 0.115, 0.042)), polymerMat);
    grip.rotation.x = 0.26;
    grip.position.set(0, -0.064, 0.105);
    const selector = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.012, 0.018)), laserEmitMat);
    selector.position.set(0, 0.006, 0.088);
    root.add(lower, grip, selector);
    addTriggerAssembly(0, -0.016, 0.045);

    // Retractable A3 Stock rails + buttpad
    const stockRailL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.014, 0.21)), darkSteelMat);
    stockRailL.position.set(-0.025, 0.03, 0.22);
    const stockRailR = stockRailL.clone();
    stockRailR.position.x = 0.025;
    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.115, 0.032)), rubberMat);
    buttPad.position.set(0, 0.01, 0.325);
    root.add(stockRailL, stockRailR, buttPad);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.13, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.31);
    root.add(barrel);

    // Ejection port & Bolt
    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.018, 0.058)), chromeMat);
    bolt.position.set(0.024, 0.04, -0.02);
    boltGroup.add(bolt);

    // Iconic Curved 9mm Magazine
    const magSegments = config.magazine === 'extended' ? 4 : 3;
    for (let i = 0; i < magSegments; i++) {
      const seg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.055, 0.036)), darkSteelMat);
      seg.position.set(0, -0.04 - i * 0.048, -0.03 - i * 0.008);
      seg.rotation.x = -0.12 - i * 0.08;
      magGroup.add(seg);
    }

    const frontHood = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 16, 1, true)), darkSteelMat);
    frontHood.rotation.x = Math.PI / 2;
    frontHood.position.set(0, 0.076, -0.295);
    const frontPin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.01, 0.004)), tritiumMat);
    frontPin.position.set(0, 0.072, -0.295);
    root.add(frontHood, frontPin);
  } else if (weaponId === 'm4a1') {
    railY = 0.082;
    opticZ = 0.02;
    barrelZ = -0.5;
    barrelY = 0.042;
    handguardZ = -0.24;

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.048, 0.25)), receiverMat);
    upper.position.set(0, 0.046, 0.01);
    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.044, 0.22)), receiverMat);
    lower.position.set(0, 0.005, 0.02);
    const brassDeflector = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.022, 0.026)), receiverMat);
    brassDeflector.position.set(0.031, 0.046, 0.052);
    const chargingHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.01, 0.018)), darkSteelMat);
    chargingHandle.position.set(0, 0.064, 0.135);
    root.add(upper, lower, brassDeflector, chargingHandle);

    // Quad-Rail Handguard with M-LOK / RIS covers & angled foregrip
    const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.058, 0.27)), darkSteelMat);
    handguard.position.set(0, 0.044, -0.245);
    const foregrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.014, 0.088, 12)), polymerMat);
    foregrip.rotation.x = 0.18;
    foregrip.position.set(0, -0.022, -0.23);
    root.add(handguard, foregrip);

    for (let z = 0.11; z >= -0.36; z -= 0.026) {
      const tooth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.009, 0.013)), darkSteelMat);
      tooth.position.set(0, 0.075, z);
      root.add(tooth);
    }

    addTacticalAccessories(0.078, -0.31, 0.038);
    addTriggerAssembly(0, -0.014, 0.052);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.033, 0.118, 0.045)), polymerMat);
    grip.rotation.x = 0.28;
    grip.position.set(0, -0.058, 0.102);
    const bufferTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 16)), darkSteelMat);
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.04, 0.24);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.12, 0.175)), polymerMat);
    stock.position.set(0, 0.012, 0.29);
    root.add(grip, bufferTube, stock);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.25, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.415);
    const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.056, 0.038)), darkSteelMat);
    gasBlock.position.set(0, 0.064, -0.39);
    const frontDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0022, 8, 8)), tritiumMat);
    frontDot.position.set(0, 0.092, -0.39);
    root.add(barrel, gasBlock, frontDot);

    // Chrome Bolt Carrier Group
    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.065)), chromeMat);
    bolt.position.set(0.024, 0.046, 0.0);
    boltGroup.add(bolt);

    // Windowed Tactical Magazine showing brass 5.56 rounds
    const magLen = config.magazine === 'extended' ? 0.21 : 0.15;
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.029, magLen, 0.066)), darkSteelMat);
    mag.rotation.x = -0.14;
    mag.position.set(0, -0.065 - (config.magazine === 'extended' ? 0.03 : 0), -0.045);
    const magWindow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.031, 0.045, 0.022)), brassMat);
    magWindow.rotation.x = -0.14;
    magWindow.position.set(0, -0.065, -0.045);
    magGroup.add(mag, magWindow);
  } else if (weaponId === 'benelli_m4') {
    railY = 0.076;
    opticZ = 0.02;
    barrelZ = -0.56;
    barrelY = 0.044;
    handguardZ = -0.22;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.065, 0.275)), receiverMat);
    receiver.position.set(0, 0.034, 0.0);
    root.add(receiver);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0155, 0.0165, 0.48, 18)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.34);
    const magTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 16)), darkSteelMat);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, 0.014, -0.32);
    const barrelClamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.052, 0.024)), darkSteelMat);
    barrelClamp.position.set(0, 0.029, -0.49);
    root.add(barrel, magTube, barrelClamp);

    const forend = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.05, 0.22)), polymerMat);
    forend.position.set(0, 0.022, -0.22);
    root.add(forend);
    addTacticalAccessories(0.06, -0.36, 0.036);
    addTriggerAssembly(0, -0.008, 0.055);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.112, 0.045)), rubberMat);
    grip.rotation.x = 0.3;
    grip.position.set(0, -0.042, 0.14);
    const stockBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.25, 14)), polymerMat);
    stockBar.rotation.x = Math.PI / 2;
    stockBar.position.set(0, 0.028, 0.26);
    const butt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.128, 0.045)), rubberMat);
    butt.position.set(0, 0.002, 0.37);
    root.add(grip, stockBar, butt);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.024, 0.068)), chromeMat);
    bolt.position.set(0.025, 0.04, -0.01);
    boltGroup.add(bolt);

    const shellCount = config.magazine === 'extended' ? 6 : 4;
    const shellRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.18 }));
    for (let i = 0; i < shellCount; i++) {
      const shell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.046, 10)), shellRed);
      shell.position.set(-0.034, 0.036, -0.07 + i * 0.024);
      const brassRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10)), brassMat);
      brassRim.position.set(-0.034, 0.012, -0.07 + i * 0.024);
      magGroup.add(shell, brassRim);
    }
  } else if (weaponId === 'kriss_vector') {
    railY = 0.088;
    opticZ = 0.01;
    barrelZ = -0.29;
    barrelY = 0.034;
    handguardZ = -0.14;

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.052, 0.31)), receiverMat);
    upper.position.set(0, 0.052, -0.02);
    const vHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.105, 0.12)), polymerMat);
    vHousing.rotation.x = -0.34;
    vHousing.position.set(0, -0.012, -0.1);
    const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.042, 0.14)), darkSteelMat);
    shroud.position.set(0, 0.04, -0.2);
    root.add(upper, vHousing, shroud);

    for (let z = 0.1; z >= -0.16; z -= 0.024) {
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.009, 0.012)), darkSteelMat);
      rail.position.set(0, 0.081, z);
      root.add(rail);
    }

    addTacticalAccessories(0.076, -0.15, 0.034);
    addTriggerAssembly(0, -0.01, 0.038);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.11, 0.042)), polymerMat);
    grip.rotation.x = 0.25;
    grip.position.set(0, -0.056, 0.095);
    const stockBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.02, 0.21)), darkSteelMat);
    stockBar.position.set(0, 0.044, 0.21);
    const butt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.11, 0.026)), rubberMat);
    butt.position.set(0, 0.014, 0.315);
    root.add(grip, stockBar, butt);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 14)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.25);
    root.add(barrel);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.018, 0.05)), chromeMat);
    bolt.position.set(0.025, 0.052, -0.02);
    boltGroup.add(bolt);

    const magLen = config.magazine === 'extended' ? 0.22 : 0.155;
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.025, magLen, 0.04)), darkSteelMat);
    mag.rotation.x = -0.34;
    mag.position.set(0, -0.08 - (config.magazine === 'extended' ? 0.028 : 0), -0.125);
    magGroup.add(mag);
  } else if (weaponId === 'ak47') {
    railY = 0.084;
    opticZ = 0.02;
    barrelZ = -0.54;
    barrelY = 0.04;
    handguardZ = -0.23;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.056, 0.27)), receiverMat);
    receiver.position.set(0, 0.034, 0.01);
    const dustCover = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.023, 0.023, 0.24, 12, 1, false, 0, Math.PI)),
      darkSteelMat
    );
    dustCover.rotation.z = Math.PI / 2;
    dustCover.rotation.y = Math.PI / 2;
    dustCover.position.set(0, 0.058, 0.02);
    const railMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.22)), darkSteelMat);
    railMount.position.set(0, 0.078, 0.01);
    root.add(receiver, dustCover, railMount);

    const hgMat =
      config.camo === 'black'
        ? trackMat(new THREE.MeshStandardMaterial({ map: textures.woodCrate, color: 0x7c4a2d, roughness: 0.72 }))
        : polymerMat;
    const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.048, 0.23)), hgMat);
    handguard.position.set(0, 0.03, -0.23);
    const gasTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.22, 12)), darkSteelMat);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.062, -0.22);
    root.add(handguard, gasTube);

    addTacticalAccessories(0.072, -0.24, 0.036);
    addTriggerAssembly(0, -0.01, 0.05);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.033, 0.115, 0.043)), polymerMat);
    grip.rotation.x = 0.28;
    grip.position.set(0, -0.058, 0.105);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.11, 0.24)), hgMat);
    stock.rotation.x = 0.06;
    stock.position.set(0, 0.012, 0.26);
    root.add(grip, stock);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.34, 14)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.4);
    const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.038, 0.022)), darkSteelMat);
    frontSight.position.set(0, 0.064, -0.49);
    root.add(barrel, frontSight);

    const boltCarrier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.02, 0.07)), chromeMat);
    boltCarrier.position.set(0.026, 0.044, -0.01);
    const boltKnob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.026, 8)), chromeMat);
    boltKnob.rotation.z = Math.PI / 2;
    boltKnob.position.set(0.038, 0.044, -0.02);
    boltGroup.add(boltCarrier, boltKnob);

    const magSegs = config.magazine === 'extended' ? 5 : 4;
    for (let i = 0; i < magSegs; i++) {
      const seg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.055, 0.062)), darkSteelMat);
      seg.position.set(0, -0.042 - i * 0.046, -0.055 - i * 0.012);
      seg.rotation.x = -0.15 - i * 0.09;
      magGroup.add(seg);
    }
  } else if (weaponId === 'm24_sws') {
    railY = 0.088;
    opticZ = 0.02;
    barrelZ = -0.68;
    barrelY = 0.048;
    handguardZ = -0.26;

    const stockChassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.058, 0.56)), receiverMat);
    stockChassis.position.set(0, 0.024, -0.02);
    const buttStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.118, 0.25)), receiverMat);
    buttStock.position.set(0, 0.014, 0.28);
    const cheekPiece = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.028, 0.14)), rubberMat);
    cheekPiece.position.set(0, 0.075, 0.25);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.11, 0.046)), polymerMat);
    grip.rotation.x = 0.28;
    grip.position.set(0, -0.052, 0.12);
    root.add(stockChassis, buttStock, cheekPiece, grip);

    const actionBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 16)), darkSteelMat);
    actionBody.rotation.x = Math.PI / 2;
    actionBody.position.set(0, 0.05, -0.02);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.017, 0.56, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.41);
    const picRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.18)), darkSteelMat);
    picRail.position.set(0, 0.076, 0.01);
    root.add(actionBody, barrel, picRail);

    const bipodBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.024, 0.05)), darkSteelMat);
    bipodBase.position.set(0, -0.008, -0.32);
    const legL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.19, 8)), darkSteelMat);
    legL.rotation.x = Math.PI / 2;
    legL.position.set(-0.028, -0.014, -0.4);
    const legR = legL.clone();
    legR.position.x = 0.028;
    root.add(bipodBase, legL, legR);

    addTriggerAssembly(0, -0.01, 0.06);

    const boltBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.09, 12)), chromeMat);
    boltBody.rotation.x = Math.PI / 2;
    boltBody.position.set(0.015, 0.05, 0.02);
    const boltHandle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.01, 10, 10)), chromeMat);
    boltHandle.position.set(0.036, 0.042, 0.04);
    boltGroup.add(boltBody, boltHandle);

    const magLen = config.magazine === 'extended' ? 0.13 : 0.08;
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, magLen, 0.072)), darkSteelMat);
    mag.position.set(0, -0.035 - (config.magazine === 'extended' ? 0.02 : 0), -0.02);
    magGroup.add(mag);
  } else if (weaponId === 'm249_saw') {
    railY = 0.1;
    opticZ = 0.02;
    barrelZ = -0.6;
    barrelY = 0.046;
    handguardZ = -0.25;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.074, 0.078, 0.38)), receiverMat);
    receiver.position.set(0, 0.048, -0.03);
    const feedCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.022, 0.22)), darkSteelMat);
    feedCover.position.set(0, 0.092, 0.01);
    const shroud = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.029, 0.032, 0.28, 12)), polymerMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.046, -0.31);
    const carryHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.022, 0.12)), darkSteelMat);
    carryHandle.position.set(0.032, 0.105, -0.2);
    root.add(receiver, feedCover, shroud, carryHandle);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.016, 0.36, 14)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.44);
    const gasTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 10)), darkSteelMat);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.018, -0.34);
    root.add(barrel, gasTube);

    addTacticalAccessories(0.09, -0.28, 0.046);
    addTriggerAssembly(0, -0.008, 0.06);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.118, 0.048)), polymerMat);
    grip.rotation.x = 0.24;
    grip.position.set(0, -0.056, 0.11);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.122, 0.24)), polymerMat);
    stock.position.set(0, 0.026, 0.27);
    root.add(grip, stock);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.024, 0.072)), chromeMat);
    bolt.position.set(0.038, 0.056, -0.02);
    boltGroup.add(bolt);

    const boxScale = config.magazine === 'extended' ? 1.2 : 1.0;
    const boxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f4d36, roughness: 0.72, metalness: 0.15 }));
    const ammoBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.088 * boxScale, 0.125 * boxScale, 0.12)), boxMat);
    ammoBox.position.set(-0.01, -0.068, -0.04);
    magGroup.add(ammoBox);
    for (let i = 0; i < 4; i++) {
      const round = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.042, 8)), brassMat);
      round.rotation.x = Math.PI / 2;
      round.position.set(-0.042, 0.01 + i * 0.014, -0.04);
      magGroup.add(round);
    }
  } else if (weaponId === 'rpg7') {
    railY = 0.11;
    opticZ = -0.05;
    barrelZ = -0.68;
    barrelY = 0.052;
    handguardZ = -0.18;

    const tubeMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: camoTex,
        color: config.camo === 'black' ? 0x3f4d36 : 0xffffff,
        roughness: 0.56,
        metalness: 0.55,
      })
    );
    const bakeliteMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.woodCrate,
        color: 0x7c3e26,
        roughness: 0.68,
        metalness: 0.08,
      })
    );

    const mainTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.72, 18)), tubeMat);
    mainTube.rotation.x = Math.PI / 2;
    mainTube.position.set(0, barrelY, -0.12);
    const heatShield = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.28, 16)), bakeliteMat);
    heatShield.rotation.x = Math.PI / 2;
    heatShield.position.set(0, barrelY, 0.04);
    const rearCone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.056, 0.14, 16)), darkSteelMat);
    rearCone.rotation.x = Math.PI / 2;
    rearCone.position.set(0, barrelY, 0.31);
    const frontCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.046, 0.04, 0.04, 16)), darkSteelMat);
    frontCollar.rotation.x = Math.PI / 2;
    frontCollar.position.set(0, barrelY, -0.49);
    root.add(mainTube, heatShield, rearCone, frontCollar);

    const gripF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.11, 0.044)), bakeliteMat);
    gripF.rotation.x = 0.2;
    gripF.position.set(0, -0.028, -0.16);
    const gripR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.1, 0.04)), polymerMat);
    gripR.rotation.x = 0.22;
    gripR.position.set(0, -0.025, 0.04);
    const opticMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.03, 0.12)), darkSteelMat);
    opticMount.position.set(0, 0.095, -0.05);
    root.add(gripF, gripR, opticMount);

    // PG-7V Anti-Tank Rocket Warhead loaded in front!
    const warheadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4d5d44, roughness: 0.48, metalness: 0.45 }));
    const rocketStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 12)), darkSteelMat);
    rocketStem.rotation.x = Math.PI / 2;
    rocketStem.position.set(0, barrelY, -0.56);
    const warheadBody = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.055, 0.18, 16)), warheadMat);
    warheadBody.rotation.x = -Math.PI / 2;
    warheadBody.position.set(0, barrelY, -0.68);
    const tipBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.025, 12)), brassMat);
    tipBand.rotation.x = Math.PI / 2;
    tipBand.position.set(0, barrelY, -0.77);
    magGroup.add(rocketStem, warheadBody, tipBand);
  } else if (weaponId === 'scar_h') {
    // FN SCAR-H 7.62
    railY = 0.092;
    opticZ = 0.01;
    barrelZ = -0.55;
    barrelY = 0.046;
    handguardZ = -0.25;

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.064, 0.49)), receiverMat);
    upper.position.set(0, 0.05, -0.095);
    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.044, 0.24)), polymerMat);
    lower.position.set(0, 0.005, 0.02);
    const chargingHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.042, 10)), darkSteelMat);
    chargingHandle.rotation.z = Math.PI / 2;
    chargingHandle.position.set(-0.038, 0.06, -0.14);
    root.add(upper, lower, chargingHandle);

    for (let z = 0.13; z >= -0.32; z -= 0.028) {
      const tooth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.009, 0.014)), darkSteelMat);
      tooth.position.set(0, 0.086, z);
      root.add(tooth);
    }

    const angledGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.028, 0.11)), polymerMat);
    angledGrip.position.set(0, 0.008, -0.24);
    root.add(angledGrip);
    addTacticalAccessories(0.086, -0.29, 0.04);
    addTriggerAssembly(0, -0.014, 0.052);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.015, 0.28, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.435);
    const gasReg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.042, 0.038)), darkSteelMat);
    gasReg.position.set(0, 0.064, -0.38);
    root.add(barrel, gasReg);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.118, 0.245)), receiverMat);
    stock.position.set(0, 0.028, 0.26);
    const cheekRiser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.028, 0.155)), polymerMat);
    cheekRiser.position.set(0, 0.084, 0.23);
    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.122, 0.024)), rubberMat);
    buttPad.position.set(0, 0.028, 0.385);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.118, 0.046)), polymerMat);
    grip.rotation.x = 0.25;
    grip.position.set(0, -0.058, 0.105);
    root.add(stock, cheekRiser, buttPad, grip);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.022, 0.062)), chromeMat);
    bolt.position.set(0.031, 0.052, -0.05);
    boltGroup.add(bolt);

    const magLen = config.magazine === 'extended' ? 0.215 : 0.15;
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, magLen, 0.072)), darkSteelMat);
    mag.position.set(0, -0.068 - (config.magazine === 'extended' ? 0.03 : 0), -0.05);
    magGroup.add(mag);
  } else if (weaponId === 'p90') {
    railY = 0.105;
    opticZ = -0.06;
    barrelZ = -0.25;
    barrelY = 0.044;
    handguardZ = -0.11;

    const bullpup = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.095, 0.36)), receiverMat);
    bullpup.position.set(0, 0.028, 0.01);
    const thumbHoleGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.088, 0.048)), polymerMat);
    thumbHoleGrip.rotation.x = 0.24;
    thumbHoleGrip.position.set(0, -0.024, -0.02);
    const buttPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.115, 0.04)), rubberMat);
    buttPlate.position.set(0, 0.022, 0.21);
    const upperBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.032, 0.18)), darkSteelMat);
    upperBridge.position.set(0, 0.086, -0.07);
    root.add(bullpup, thumbHoleGrip, buttPlate, upperBridge);

    addTacticalAccessories(0.086, -0.13, 0.038);
    addTriggerAssembly(0, -0.02, -0.04);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.11, 14)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.21);
    root.add(barrel);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.016, 0.045)), chromeMat);
    bolt.position.set(-0.028, 0.06, -0.02);
    boltGroup.add(bolt);

    const magTopMat = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      roughness: 0.25,
      metalness: 0.15,
      transparent: true,
      opacity: 0.65,
    }));
    const topMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.022, config.magazine === 'extended' ? 0.29 : 0.24)), magTopMat);
    topMag.position.set(0, 0.075, 0.05);
    magGroup.add(topMag);
  } else if (weaponId === 'fn_fal') {
    railY = 0.084;
    opticZ = 0.02;
    barrelZ = -0.62;
    barrelY = 0.042;
    handguardZ = -0.24;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.058, 0.28)), receiverMat);
    receiver.position.set(0, 0.036, 0.0);
    const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.052, 0.27)), polymerMat);
    handguard.position.set(0, 0.034, -0.25);
    const carryHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.018, 0.095)), polymerMat);
    carryHandle.position.set(0.028, 0.075, -0.08);
    root.add(receiver, handguard, carryHandle);

    addTacticalAccessories(0.074, -0.32, 0.036);
    addTriggerAssembly(0, -0.012, 0.056);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.116, 0.045)), polymerMat);
    grip.rotation.x = 0.26;
    grip.position.set(0, -0.056, 0.11);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.112, 0.25)), receiverMat);
    stock.position.set(0, 0.015, 0.26);
    root.add(grip, stock);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0115, 0.013, 0.36, 14)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.46);
    const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.036, 0.022)), darkSteelMat);
    frontPost.position.set(0, 0.068, -0.42);
    root.add(barrel, frontPost);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.065)), chromeMat);
    bolt.position.set(0.025, 0.044, -0.02);
    boltGroup.add(bolt);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, config.magazine === 'extended' ? 0.2 : 0.14, 0.074)), darkSteelMat);
    mag.position.set(0, -0.062 - (config.magazine === 'extended' ? 0.028 : 0), -0.045);
    magGroup.add(mag);
  } else if (weaponId === 'spas12') {
    railY = 0.088;
    opticZ = 0.01;
    barrelZ = -0.58;
    barrelY = 0.046;
    handguardZ = -0.23;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.066, 0.28)), receiverMat);
    receiver.position.set(0, 0.034, 0.0);
    const heatShield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.32)), darkSteelMat);
    heatShield.position.set(0, 0.052, -0.28);
    const magTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 14)), darkSteelMat);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, 0.014, -0.32);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0155, 0.0165, 0.48, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.34);
    const foldingStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.016, 0.29)), darkSteelMat);
    foldingStock.position.set(0, 0.078, -0.01);
    const forend = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.048, 0.2)), polymerMat);
    forend.position.set(0, 0.018, -0.22);
    root.add(receiver, heatShield, magTube, barrel, foldingStock, forend);

    addTriggerAssembly(0, -0.01, 0.055);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.114, 0.046)), polymerMat);
    grip.rotation.x = 0.28;
    grip.position.set(0, -0.048, 0.125);
    root.add(grip);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.022, 0.065)), chromeMat);
    bolt.position.set(0.026, 0.04, -0.01);
    boltGroup.add(bolt);

    const shellCount = config.magazine === 'extended' ? 6 : 4;
    const shellBlue = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.18 }));
    for (let i = 0; i < shellCount; i++) {
      const shell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.046, 10)), shellBlue);
      shell.position.set(-0.034, 0.036, -0.07 + i * 0.024);
      magGroup.add(shell);
    }
  } else if (weaponId === 'vss_vintorez') {
    railY = 0.088;
    opticZ = 0.02;
    barrelZ = -0.62;
    barrelY = 0.044;
    handguardZ = -0.22;

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.054, 0.25)), receiverMat);
    receiver.position.set(0, 0.036, 0.01);
    const integralSupp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.48, 20)), darkSteelMat);
    integralSupp.rotation.x = Math.PI / 2;
    integralSupp.position.set(0, barrelY, -0.35);
    const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.042, 0.16)), polymerMat);
    handguard.position.set(0, 0.024, -0.18);
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodCrate, color: 0x7c4a2d, roughness: 0.68 }));
    const skeletonStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.11, 0.26)), woodMat);
    skeletonStock.position.set(0, 0.01, 0.24);
    const thumbGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.11, 0.048)), woodMat);
    thumbGrip.rotation.x = 0.26;
    thumbGrip.position.set(0, -0.045, 0.11);
    root.add(receiver, integralSupp, handguard, skeletonStock, thumbGrip);
    addTriggerAssembly(0, -0.012, 0.055);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.018, 0.06)), chromeMat);
    bolt.position.set(0.024, 0.042, 0.0);
    boltGroup.add(bolt);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, config.magazine === 'extended' ? 0.19 : 0.13, 0.058)), darkSteelMat);
    mag.rotation.x = -0.15;
    mag.position.set(0, -0.055 - (config.magazine === 'extended' ? 0.025 : 0), -0.05);
    magGroup.add(mag);
  } else if (weaponId === 'barrett_m82') {
    railY = 0.104;
    opticZ = 0.01;
    barrelZ = -0.78;
    barrelY = 0.052;
    handguardZ = -0.28;

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.072, 0.44)), receiverMat);
    upper.position.set(0, 0.052, -0.04);
    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.05, 0.32)), darkSteelMat);
    lower.position.set(0, 0.008, 0.03);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.021, 0.56, 16)), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, barrelY, -0.49);
    const tankBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.036, 0.085)), chromeMat);
    tankBrake.position.set(0, barrelY, -0.76);
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.014, 0.34)), darkSteelMat);
    rail.position.set(0, 0.094, -0.06);
    const monopod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.13, 0.25)), receiverMat);
    monopod.position.set(0, 0.026, 0.29);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.118, 0.048)), polymerMat);
    grip.rotation.x = 0.26;
    grip.position.set(0, -0.052, 0.11);
    root.add(upper, lower, barrel, tankBrake, rail, monopod, grip);
    addTriggerAssembly(0, -0.01, 0.055);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.024, 0.075)), chromeMat);
    bolt.position.set(0.036, 0.056, -0.02);
    boltGroup.add(bolt);

    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, config.magazine === 'extended' ? 0.19 : 0.13, 0.11)), darkSteelMat);
    mag.position.set(0, -0.065 - (config.magazine === 'extended' ? 0.025 : 0), -0.06);
    magGroup.add(mag);
  }
  root.add(boltGroup);
  root.add(magGroup);

  // Muzzle Attachment
  if (weaponId === 'rpg7') {
    muzzlePoint.position.set(0, barrelY, -0.78);
  } else if (config.muzzle === 'suppressor') {
    const supLen = weaponId === 'glock19' ? 0.145 : 0.185;
    const supRad = weaponId === 'benelli_m4' ? 0.025 : 0.022;
    const sup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(supRad, supRad, supLen, 22)), darkSteelMat);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, barrelY, barrelZ - supLen * 0.45);
    const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(supRad + 0.003, supRad + 0.003, 0.024, 20)), receiverMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, barrelY, barrelZ - 0.012);
    root.add(sup, collar);
    muzzlePoint.position.set(0, barrelY, barrelZ - supLen * 0.96);
  } else if (config.muzzle === 'compensator') {
    const comp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.032, 0.068)), chromeMat);
    comp.position.set(0, barrelY, barrelZ - 0.026);
    const port1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.014, 0.012)), rubberMat);
    port1.position.set(0, barrelY + 0.008, barrelZ - 0.018);
    const port2 = port1.clone();
    port2.position.z = barrelZ - 0.038;
    root.add(comp, port1, port2);
    muzzlePoint.position.set(0, barrelY, barrelZ - 0.062);
  } else {
    const flashHider = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.012, 0.048, 12)), darkSteelMat);
    flashHider.rotation.x = Math.PI / 2;
    flashHider.position.set(0, barrelY, barrelZ - 0.012);
    root.add(flashHider);
    muzzlePoint.position.set(0, barrelY, barrelZ - 0.038);
  }
  root.add(muzzlePoint);

  // Optic Attachment & sightline center
  let opticCenterLocal = new THREE.Vector3(0, railY + 0.022, opticZ);

  if (config.optic === 'red_dot') {
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.015, 0.052)), darkSteelMat);
    base.position.set(0, railY + 0.005, opticZ);
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0195, 0.0042, 12, 26)), darkSteelMat);
    ring.position.set(0, railY + 0.031, opticZ);
    const glass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0175, 22)), opticGlassMat);
    glass.position.set(0, railY + 0.031, opticZ);
    const dot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0018, 8, 8)), reticleGlowMat);
    dot.position.set(0, railY + 0.031, opticZ);
    root.add(base, ring, glass, dot);
    opticCenterLocal = new THREE.Vector3(0, railY + 0.031, opticZ);
  } else if (config.optic === 'holo') {
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.044, 0.074)), darkSteelMat);
    hood.position.set(0, railY + 0.025, opticZ);
    const innerFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.031, 0.078)), opticGlassMat);
    innerFrame.position.set(0, railY + 0.029, opticZ);
    const dot = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.004, 0.0056, 18)), reticleGlowMat);
    dot.position.set(0, railY + 0.029, opticZ);
    root.add(hood, innerFrame, dot);
    opticCenterLocal = new THREE.Vector3(0, railY + 0.029, opticZ);
  } else if (config.optic === 'acog_2x') {
    const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.021, 0.023, 0.135, 20)), darkSteelMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, railY + 0.033, opticZ);
    const mount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.02, 0.072)), darkSteelMat);
    mount.position.set(0, railY + 0.01, opticZ);
    const lensFront = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0195, 22)), opticGlassMat);
    lensFront.position.set(0, railY + 0.033, opticZ - 0.068);
    const lensBack = lensFront.clone();
    lensBack.position.set(0, railY + 0.033, opticZ + 0.068);
    const fiber = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.074, 10)), reticleGlowMat);
    fiber.rotation.x = Math.PI / 2;
    fiber.position.set(0, railY + 0.056, opticZ - 0.01);
    root.add(body, mount, lensFront, lensBack, fiber);
    opticCenterLocal = new THREE.Vector3(0, railY + 0.033, opticZ);
  } else {
    opticCenterLocal = new THREE.Vector3(0, railY + 0.014, opticZ);
  }

  // Detailed First-Person Tactical Arms, Knuckle Gloves & Sleeves
  if (includeArms) {
    const sleeveMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.tacticalMolle,
        color: 0x3b444f,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    const gloveMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.carbonFiber,
        color: 0x1e232b,
        roughness: 0.72,
        metalness: 0.15,
      })
    );
    const knuckleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x111419,
        roughness: 0.38,
        metalness: 0.45,
      })
    );
    const skinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9896c,
        roughness: 0.66,
        metalness: 0.02,
      })
    );

    // Right trigger hand, knuckle armor & tactical watch on wrist
    const rHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.064, 0.082)), gloveMat);
    rHand.position.set(0.01, -0.052, 0.1);
    const rKnuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.018, 0.026)), knuckleMat);
    rKnuckle.position.set(0.01, -0.03, 0.075);
    const rWrist = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.07, 14)), skinMat);
    rWrist.rotation.x = Math.PI / 2.2;
    rWrist.position.set(0.045, -0.085, 0.17);
    const rForearm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.043, 0.054, 0.29, 14)), sleeveMat);
    rForearm.rotation.set(Math.PI / 2.3, 0, -0.25);
    rForearm.position.set(0.11, -0.14, 0.31);
    rightArmGroup.add(rHand, rKnuckle, rWrist, rForearm);

    // Left support hand & forearm + tactical wrist watch
    const lHandZ = weaponId === 'glock19' ? 0.07 : handguardZ;
    const lHandX = weaponId === 'glock19' ? -0.028 : -0.012;
    const lHandY = weaponId === 'glock19' ? -0.058 : 0.012;
    const lHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.054, 0.086)), gloveMat);
    lHand.position.set(lHandX, lHandY, lHandZ);
    const lKnuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.048, 0.04)), knuckleMat);
    lKnuckle.position.set(lHandX - 0.02, lHandY, lHandZ);
    const watchFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.012, 0.028)), knuckleMat);
    watchFace.position.set(lHandX - 0.05, lHandY - 0.032, lHandZ + 0.09);
    const lForearm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.041, 0.052, 0.34, 14)), sleeveMat);
    lForearm.rotation.set(Math.PI / 2.5, 0, 0.48);
    lForearm.position.set(-0.16, -0.13, lHandZ + 0.22);
    leftArmGroup.add(lHand, lKnuckle, watchFace, lForearm);
  }
  root.add(rightArmGroup, leftArmGroup);

  return {
    root,
    boltGroup,
    magGroup,
    leftArmGroup,
    rightArmGroup,
    muzzlePoint,
    opticCenterLocal,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
