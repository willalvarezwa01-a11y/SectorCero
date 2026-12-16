import * as THREE from 'three';
import { EnemyRole, EnvironmentTheme } from '../types/game';
import { ProceduralTextureCache } from './proceduralTextures';

export interface BuiltEnemy {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  laserBeam?: THREE.Mesh;
  bossRotor?: THREE.Group;
  hitMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function buildEnemy3D(
  enemyId: string,
  role: EnemyRole,
  textures: ProceduralTextureCache,
  theme: EnvironmentTheme = 'dockyard'
): BuiltEnemy {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const headGroup = new THREE.Group();
  const torsoGroup = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const hitMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.MeshStandardMaterial>(m: T): T => {
    materials.push(m);
    hitMaterials.push(m);
    return m;
  };

  const isBossTitan = role === 'boss_titan';
  const isBossJuggernaut = role === 'boss_juggernaut';
  const isBoss = isBossTitan || isBossJuggernaut;
  const isHeavy = role === 'heavy' || role === 'commander' || isBoss;
  const isCommander = role === 'commander' || isBoss;
  const isSniper = role === 'sniper';
  const scaleFactor = isBossTitan
    ? 1.48
    : isBossJuggernaut
    ? 1.36
    : role === 'commander'
    ? 1.2
    : role === 'heavy'
    ? 1.13
    : 1.0;

  // Authentic military camouflage uniform per mission theater
  const camoTex =
    theme === 'desert_compound'
      ? textures.soldierDesert
      : theme === 'citadel_rooftop' || theme === 'refinery' || theme === 'night_suburb' || theme === 'alpine_bunker'
      ? textures.soldierUrban
      : textures.soldierWoodland;

  const uniformMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: camoTex,
      color: isBossTitan ? 0x6b21a8 : isBossJuggernaut ? 0x7f1d1d : isCommander ? 0xb48a78 : 0xffffff,
      roughness: 0.85,
      metalness: isBoss ? 0.25 : 0.04,
    })
  );

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tacticalMolle,
      color: isBossTitan ? 0x1e293b : isBossJuggernaut ? 0x292524 : role === 'commander' ? 0xd97706 : isHeavy ? 0x4b5563 : 0x5c6352,
      roughness: isBoss ? 0.35 : 0.5,
      metalness: isBoss ? 0.78 : isCommander ? 0.65 : 0.35,
    })
  );

  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: camoTex,
      color: isBossTitan ? 0xdc2626 : isBossJuggernaut ? 0xb91c1c : role === 'commander' ? 0xf59e0b : isHeavy ? 0x3b4452 : 0xdbe3d4,
      roughness: 0.38,
      metalness: isBoss ? 0.65 : 0.32,
    })
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc69072,
      roughness: 0.65,
      metalness: 0.02,
    })
  );

  const maskMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d2126,
      roughness: 0.9,
      metalness: 0.05,
    })
  );

  const visorMat = new THREE.MeshStandardMaterial({
    color: isBoss ? 0xff2222 : isSniper ? 0xef4444 : isCommander ? 0xfde047 : isHeavy ? 0xf97316 : 0x38bdf8,
    emissive: isBoss ? 0xdc2626 : isSniper ? 0x991b1b : isCommander ? 0xb45309 : isHeavy ? 0xc2410c : 0x0369a1,
    emissiveIntensity: isBoss ? 1.4 : 0.85,
    roughness: 0.14,
    metalness: 0.85,
  });
  materials.push(visorMat);

  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2119, // Tactical coyote/brown combat boots
      roughness: 0.88,
      metalness: 0.08,
    })
  );

  const grenadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x365314,
      roughness: 0.45,
      metalness: 0.45,
    })
  );

  const gunMat = new THREE.MeshStandardMaterial({
    map: textures.gunmetal,
    color: 0x383e48,
    metalness: 0.88,
    roughness: 0.25,
  });
  materials.push(gunMat);

  const accentGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.85,
    roughness: 0.25,
  });
  materials.push(accentGoldMat);

  // Contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  materials.push(shadowMat);
  const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.25, 1.25)), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  // Articulated Soldier Legs (pivoted at hip y = 0.86 so they can swing during sprints!)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.14, 0.86, 0);

    const thigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.078, 0.37, 12)), uniformMat);
    thigh.position.set(0, -0.18, 0);
    thigh.castShadow = true;

    const thighPouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.16, 0.11)), armorMat);
    thighPouch.position.set(side * 0.088, -0.2, 0.01);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.12, 0.12)), armorMat);
    kneePad.position.set(0, -0.37, 0.035);

    const shin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.074, 0.064, 0.34, 12)), uniformMat);
    shin.position.set(0, -0.55, 0);
    shin.castShadow = true;

    const bootUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.135, 0.14, 0.22)), bootMat);
    bootUpper.position.set(0, -0.76, 0.02);
    bootUpper.castShadow = true;

    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.035, 0.26)), maskMat);
    sole.position.set(0, -0.84, 0.03);

    leg.add(thigh, thighPouch, kneePad, shin, bootUpper, sole);
    leg.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { enemyId, hitbox: 'body' };
      }
    });
    return leg;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso, Plate Carrier, Grenades, Radio & Backpack
  torsoGroup.position.set(0, 1.14, 0);

  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.16, 0.23)), uniformMat);
  pelvis.position.set(0, -0.24, 0);
  const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.41, 0.065, 0.25)), maskMat);
  belt.position.set(0, -0.18, 0);
  const beltBuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.055, 0.03)), accentGoldMat);
  beltBuckle.position.set(0, -0.18, 0.13);
  torsoGroup.add(pelvis, belt, beltBuckle);

  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.46, 0.25)), uniformMat);
  chest.castShadow = true;
  torsoGroup.add(chest);

  const vest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(isHeavy ? 0.5 : 0.45, 0.39, isHeavy ? 0.32 : 0.28)),
    armorMat
  );
  vest.position.set(0, 0.03, 0.01);
  vest.castShadow = true;
  torsoGroup.add(vest);

  // Field Backpack with sleeping roll
  const backpack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.4, 0.16)), armorMat);
  backpack.position.set(0, 0.04, -0.2);
  const bedroll = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 10)), uniformMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.25, -0.2);
  torsoGroup.add(backpack, bedroll);

  // Shoulder Radio + Antenna + Frag Grenades on Chest
  const radio = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.12, 0.045)), maskMat);
  radio.position.set(-0.19, 0.14, 0.14);
  const antenna = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.008, 0.28, 6)), maskMat);
  antenna.position.set(-0.21, 0.32, 0.14);
  const grenade = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.045, 10, 10)), grenadeMat);
  grenade.position.set(0.17, 0.12, 0.16);
  torsoGroup.add(radio, antenna, grenade);

  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.13, 0.055)), uniformMat);
    pouch.position.set(i * 0.115, -0.045, 0.155);
    torsoGroup.add(pouch);
  }
  const flagPatch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.05, 0.02)), isCommander ? accentGoldMat : visorMat);
  flagPatch.position.set(0, 0.12, 0.155);
  torsoGroup.add(flagPatch);

  if (isHeavy) {
    const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19, 0.22, 0.11, 14)), armorMat);
    collar.position.set(0, 0.26, 0);
    const pauldronL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.19, 0.23)), armorMat);
    pauldronL.position.set(0.28, 0.19, 0);
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = -0.28;
    torsoGroup.add(collar, pauldronL, pauldronR);
  }

  if (isBoss) {
    const coreRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 14)), maskMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(0, 0.05, 0.175);
    const coreGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 10, 10)), visorMat);
    coreGlow.position.set(0, 0.05, 0.19);
    const podL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.24)), armorMat);
    podL.position.set(0.29, 0.34, -0.04);
    const podR = podL.clone();
    podR.position.x = -0.29;
    const podTipsL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.1, 0.03)), visorMat);
    podTipsL.position.set(0.29, 0.34, 0.09);
    const podTipsR = podTipsL.clone();
    podTipsR.position.x = -0.29;
    torsoGroup.add(coreRing, coreGlow, podL, podR, podTipsL, podTipsR);
  }

  torsoGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.userData = { enemyId, hitbox: 'body' };
    }
  });
  bodyPivot.add(torsoGroup);

  // Soldier Head: Human Skin Face, Lower Tactical Gaiter, Camo Combat Helmet, Goggles & Headset
  headGroup.position.set(0, 1.56, 0);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.08, 0.11, 12)), skinMat);
  neck.position.set(0, -0.1, 0);
  headGroup.add(neck);

  const faceHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.126, 16, 14)), skinMat);
  faceHead.castShadow = true;
  headGroup.add(faceHead);

  // Tactical lower-face gaiter / mask so upper face & brow look like a real soldier
  const gaiter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.128, 0.118, 0.11, 14)), maskMat);
  gaiter.position.set(0, -0.048, 0.008);
  headGroup.add(gaiter);

  const helmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.15, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    helmetMat
  );
  helmet.position.set(0, 0.025, 0);
  helmet.castShadow = true;
  headGroup.add(helmet);

  // Side Comms Ear-cups + Mic Boom
  const earL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12)), maskMat);
  earL.rotation.z = Math.PI / 2;
  earL.position.set(0.135, -0.005, 0);
  const earR = earL.clone();
  earR.position.x = -0.135;
  const micBoom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.015, 0.12)), maskMat);
  micBoom.position.set(0.11, -0.04, 0.07);
  headGroup.add(earL, earR, micBoom);

  // Tactical Ballistic Goggles
  const goggleFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.205, 0.066, 0.088)), maskMat);
  goggleFrame.position.set(0, 0.022, 0.098);
  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.186, 0.048, 0.092)), visorMat);
  visor.position.set(0, 0.022, 0.102);
  headGroup.add(goggleFrame, visor);

  if (isSniper || isCommander) {
    const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.045, 0.03)), armorMat);
    shroud.position.set(0, 0.098, 0.135);
    const tubeL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.075, 10)), maskMat);
    tubeL.rotation.x = Math.PI / 2;
    tubeL.position.set(-0.038, 0.074, 0.165);
    const tubeR = tubeL.clone();
    tubeR.position.x = 0.038;
    headGroup.add(shroud, tubeL, tubeR);
  }

  if (isHeavy) {
    const mandible = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.21, 0.09, 0.14)), armorMat);
    mandible.position.set(0, -0.055, 0.075);
    headGroup.add(mandible);
  }

  const headHitbox = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.19, 10, 10)),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  headGroup.add(headHitbox);

  headGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.userData = { enemyId, hitbox: 'head' };
    }
  });
  bodyPivot.add(headGroup);

  // Articulated Arms + Detailed Soldier Rifle + Enemy Muzzle Flash
  rightArm.position.set(-0.27, 1.32, 0.02);
  const rUpper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.055, 0.28, 12)), uniformMat);
  rUpper.rotation.x = Math.PI / 3;
  rUpper.position.set(0, -0.06, 0.1);
  const rElbow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.1, 0.1)), armorMat);
  rElbow.position.set(0.02, -0.14, 0.19);
  const rFore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.045, 0.25, 12)), uniformMat);
  rFore.rotation.set(Math.PI / 2.2, 0, -0.35);
  rFore.position.set(0.06, -0.12, 0.26);
  const rGlove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.075, 0.085)), maskMat);
  rGlove.position.set(0.09, -0.11, 0.36);
  rightArm.add(rUpper, rElbow, rFore, rGlove);

  leftArm.position.set(0.27, 1.32, 0.02);
  const lUpper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.055, 0.28, 12)), uniformMat);
  lUpper.rotation.x = Math.PI / 3;
  lUpper.position.set(0, -0.06, 0.1);
  const lElbow = rElbow.clone();
  lElbow.position.set(-0.02, -0.14, 0.19);
  const lFore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.045, 0.25, 12)), uniformMat);
  lFore.rotation.set(Math.PI / 2.2, 0, 0.45);
  lFore.position.set(-0.1, -0.12, 0.28);
  const lGlove = rGlove.clone();
  lGlove.position.set(-0.14, -0.1, 0.41);
  leftArm.add(lUpper, lElbow, lFore, lGlove);

  let bossRotor: THREE.Group | undefined;
  if (isBoss) {
    const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.13, 0.42)), armorMat);
    housing.position.set(0.08, -0.14, 0.32);
    const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.18, 12)), maskMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0.08, -0.24, 0.36);

    bossRotor = new THREE.Group();
    bossRotor.position.set(0.08, -0.14, 0.72);
    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2;
      const miniBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.48, 8)), gunMat);
      miniBarrel.rotation.x = Math.PI / 2;
      miniBarrel.position.set(Math.cos(ang) * 0.032, Math.sin(ang) * 0.032, 0);
      bossRotor.add(miniBarrel);
    }
    const clampRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 12)), maskMat);
    clampRing.rotation.x = Math.PI / 2;
    clampRing.position.set(0, 0, 0.16);
    bossRotor.add(clampRing);

    muzzlePoint.position.set(0.08, -0.14, 1.0);
    rightArm.add(housing, drum, bossRotor, muzzlePoint);
  } else {
    const gunReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.075, 0.44)), gunMat);
    gunReceiver.position.set(0.1, -0.1, 0.34);
    const gunStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.095, 0.18)), maskMat);
    gunStock.position.set(0.1, -0.11, 0.08);
    const gunOptic = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, isSniper ? 0.18 : 0.08, 12)), gunMat);
    gunOptic.rotation.x = Math.PI / 2;
    gunOptic.position.set(0.1, -0.04, 0.32);
    const gunBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, isSniper ? 0.42 : 0.28, 12)), gunMat);
    gunBarrel.rotation.x = Math.PI / 2;
    gunBarrel.position.set(0.1, -0.09, isSniper ? 0.72 : 0.64);
    const gunMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.14, 0.056)), maskMat);
    gunMag.rotation.x = -0.18;
    gunMag.position.set(0.1, -0.19, 0.41);
    muzzlePoint.position.set(0.1, -0.09, isSniper ? 0.94 : 0.79);
    rightArm.add(gunReceiver, gunStock, gunOptic, gunBarrel, gunMag, muzzlePoint);
  }

  // Enemy Muzzle Flash Star
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9 });
  materials.push(flashMat);
  const muzzleFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(isBoss ? 0.19 : 0.12, 0)), flashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  rightArm.add(muzzleFlash);

  let laserBeam: THREE.Mesh | undefined;
  if (isSniper || isBoss) {
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0xff2222,
      transparent: true,
      opacity: isBoss ? 0.7 : 0.55,
    });
    materials.push(laserMat);
    laserBeam = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(isBoss ? 0.013 : 0.008, isBoss ? 0.013 : 0.008, 30, 6)),
      laserMat
    );
    laserBeam.rotation.x = Math.PI / 2;
    laserBeam.position.set(muzzlePoint.position.x, muzzlePoint.position.y, muzzlePoint.position.z + 15);
    laserBeam.visible = false;
    rightArm.add(laserBeam);
  }

  rightArm.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && c !== muzzleFlash && c !== laserBeam) {
      c.userData = { enemyId, hitbox: 'body' };
    }
  });
  leftArm.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.userData = { enemyId, hitbox: 'body' };
    }
  });

  bodyPivot.add(rightArm, leftArm);
  bodyPivot.scale.setScalar(scaleFactor);
  root.add(bodyPivot);

  return {
    root,
    bodyPivot,
    headGroup,
    torsoGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    muzzlePoint,
    muzzleFlash,
    laserBeam,
    bossRotor,
    hitMaterials,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
