import * as THREE from 'three';
import { VehicleKind } from '../types/game';

export interface ArenaVehicle {
  id: string;
  kind: VehicleKind;
  name: string;
  root: THREE.Group;
  turretGroup?: THREE.Group;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  wheels?: THREE.Mesh[];
  position: THREE.Vector3;
  spawnPosition: THREE.Vector3;
  yaw: number;
  spawnYaw: number;
  speed: number;
  altitude: number;
  hp: number;
  maxHp: number;
  driverId: string | null;
  fireCooldown: number;
  destroyed: boolean;
  respawnTimer: number;
  radius: number;
  maxSpeed: number;
}

export interface VehicleFleet {
  vehicles: ArenaVehicle[];
  shootableMeshes: THREE.Object3D[];
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export function spawnArenaVehicles(scene: THREE.Scene, enableShadows: boolean): VehicleFleet {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const shootableMeshes: THREE.Object3D[] = [];
  const vehicles: ArenaVehicle[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const oliveArmorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5842, roughness: 0.52, metalness: 0.45 }));
  const desertArmorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa68e67, roughness: 0.56, metalness: 0.35 }));
  const darkGunmetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.38, metalness: 0.75 }));
  const treadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x171a21, roughness: 0.92, metalness: 0.12 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.52,
    })
  );
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  const rocketPodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 }));

  const buildTank = (id: string, x: number, z: number, yaw: number, useDesert: boolean) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    const armor = useDesert ? desertArmorMat : oliveArmorMat;

    // Track assemblies
    const trackL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.98, 6.2)), treadMat);
    trackL.position.set(-1.55, 0.49, 0);
    const trackR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.98, 6.2)), treadMat);
    trackR.position.set(1.55, 0.49, 0);

    // Road wheels inside tracks
    const wheels: THREE.Mesh[] = [];
    const wGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12));
    wGeo.rotateZ(Math.PI / 2);
    for (let wz = -2.2; wz <= 2.2; wz += 1.1) {
      for (const wx of [-1.7, 1.7]) {
        const w = new THREE.Mesh(wGeo, darkGunmetalMat);
        w.position.set(wx, 0.44, wz);
        root.add(w);
        wheels.push(w);
      }
    }

    // Sloped Armored Hull
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 1.05, 5.7)), armor);
    hull.position.set(0, 0.95, 0);
    hull.castShadow = enableShadows;
    hull.receiveShadow = true;
    const glacis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.65, 1.2)), armor);
    glacis.rotation.x = 0.42;
    glacis.position.set(0, 1.0, -2.55);

    // Headlights
    const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.1)), headlightMat);
    hlL.position.set(-0.95, 1.15, -2.85);
    const hlR = hlL.clone();
    hlR.position.x = 0.95;

    // Rotating Turret + 120mm Cannon
    const turretGroup = new THREE.Group();
    turretGroup.position.set(0, 1.68, 0.15);
    const turretBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.85, 3.15)), armor);
    turretBody.castShadow = enableShadows;
    const bustle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.7, 1.35)), darkGunmetalMat);
    bustle.position.set(0, 0.05, 1.55);
    const gunMantlet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.55, 0.65)), darkGunmetalMat);
    gunMantlet.position.set(0, 0.04, -1.65);
    const cannon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 4.4, 14)), darkGunmetalMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, 0.06, -3.75);
    cannon.castShadow = enableShadows;
    const evacuator = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.72, 14)), armor);
    evacuator.rotation.x = Math.PI / 2;
    evacuator.position.set(0, 0.06, -3.3);
    const cupola = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.34, 12)), darkGunmetalMat);
    cupola.position.set(0.48, 0.56, 0.25);

    turretGroup.add(turretBody, bustle, gunMantlet, cannon, evacuator, cupola);
    root.add(trackL, trackR, hull, glacis, hlL, hlR, turretGroup);
    scene.add(root);

    [hull, turretBody, trackL, trackR].forEach((m) => {
      m.userData = { vehicleId: id };
      shootableMeshes.push(m);
    });

    vehicles.push({
      id,
      kind: 'tank',
      name: 'Tanque M1A2 Abrams',
      root,
      turretGroup,
      wheels,
      position: new THREE.Vector3(x, 0, z),
      spawnPosition: new THREE.Vector3(x, 0, z),
      yaw,
      spawnYaw: yaw,
      speed: 0,
      altitude: 0,
      hp: 650,
      maxHp: 650,
      driverId: null,
      fireCooldown: 0,
      destroyed: false,
      respawnTimer: 0,
      radius: 3.1,
      maxSpeed: 15.5,
    });
  };

  const buildHeli = (id: string, x: number, z: number, yaw: number) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = yaw;

    // Skids
    const skidL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 10)), darkGunmetalMat);
    skidL.rotation.x = Math.PI / 2;
    skidL.position.set(-1.05, 0.12, 0.1);
    const skidR = skidL.clone();
    skidR.position.x = 1.05;
    for (const sz of [-1.0, 1.0]) {
      for (const sx of [-1.05, 1.05]) {
        const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.9, 8)), darkGunmetalMat);
        strut.position.set(sx * 0.85, 0.52, sz);
        strut.rotation.z = sx > 0 ? -0.32 : 0.32;
        root.add(strut);
      }
    }

    // Fuselage + Cockpit Canopy
    const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 1.45, 5.2)), darkGunmetalMat);
    fuselage.position.set(0, 1.45, 0);
    fuselage.castShadow = enableShadows;
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.95, 2.2)), glassMat);
    canopy.position.set(0, 1.58, -1.85);
    const noseTurret = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 10)), oliveArmorMat);
    noseTurret.position.set(0, 0.95, -2.6);
    const noseBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8)), darkGunmetalMat);
    noseBarrel.rotation.x = Math.PI / 2;
    noseBarrel.position.set(0, 0.85, -3.05);

    // Stub Wings & Rocket Pods
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.2, 1.1)), oliveArmorMat);
    wing.position.set(0, 1.38, -0.2);
    const podL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 1.35, 12)), rocketPodMat);
    podL.rotation.x = Math.PI / 2;
    podL.position.set(-1.9, 1.1, -0.35);
    const podR = podL.clone();
    podR.position.x = 1.9;

    // Tail Boom & Fin
    const tailBoom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.55, 4.6)), oliveArmorMat);
    tailBoom.position.set(0, 1.65, 4.5);
    const tailFin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 1.45, 0.85)), darkGunmetalMat);
    tailFin.position.set(0, 2.25, 6.45);

    // Main 4-blade Rotor + Tail Rotor
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 2.45, -0.1);
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 10)), darkGunmetalMat);
    mast.position.y = -0.18;
    const blade1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 0.05, 0.34)), treadMat);
    const blade2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.05, 9.2)), treadMat);
    mainRotor.add(mast, blade1, blade2);

    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.26, 2.35, 6.5);
    const tBlade1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 1.75, 0.16)), treadMat);
    const tBlade2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.16, 1.75)), treadMat);
    tailRotor.add(tBlade1, tBlade2);

    root.add(skidL, skidR, fuselage, canopy, noseTurret, noseBarrel, wing, podL, podR, tailBoom, tailFin, mainRotor, tailRotor);
    scene.add(root);

    [fuselage, wing, tailBoom].forEach((m) => {
      m.userData = { vehicleId: id };
      shootableMeshes.push(m);
    });

    vehicles.push({
      id,
      kind: 'heli',
      name: 'Helicóptero AH-64 Apache',
      root,
      mainRotor,
      tailRotor,
      position: new THREE.Vector3(x, 0, z),
      spawnPosition: new THREE.Vector3(x, 0, z),
      yaw,
      spawnYaw: yaw,
      speed: 0,
      altitude: 0,
      hp: 460,
      maxHp: 460,
      driverId: null,
      fireCooldown: 0,
      destroyed: false,
      respawnTimer: 0,
      radius: 3.3,
      maxSpeed: 28,
    });
  };

  const buildJeep = (id: string, x: number, z: number, yaw: number, useDesert: boolean) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    const paint = useDesert ? desertArmorMat : oliveArmorMat;

    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.92, 4.4)), paint);
    chassis.position.set(0, 0.88, 0);
    chassis.castShadow = enableShadows;
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 0.45, 1.45)), paint);
    hood.position.set(0, 1.25, -1.38);
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.02, 0.92, 1.85)), darkGunmetalMat);
    cabin.position.set(0, 1.72, 0.25);
    const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 0.65, 0.14)), glassMat);
    windshield.rotation.x = 0.25;
    windshield.position.set(0, 1.72, -0.68);
    const turretRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 14)), darkGunmetalMat);
    turretRing.position.set(0, 2.25, 0.35);

    const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.14, 0.08)), headlightMat);
    hlL.position.set(-0.75, 1.15, -2.18);
    const hlR = hlL.clone();
    hlR.position.x = 0.75;

    const wheels: THREE.Mesh[] = [];
    const wGeo = trackGeo(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 14));
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.08, -1.38],
      [1.08, -1.38],
      [-1.08, 1.38],
      [1.08, 1.38],
    ]) {
      const w = new THREE.Mesh(wGeo, treadMat);
      w.position.set(wx, 0.48, wz);
      root.add(w);
      wheels.push(w);
    }

    root.add(chassis, hood, cabin, windshield, turretRing, hlL, hlR);
    scene.add(root);

    [chassis, cabin].forEach((m) => {
      m.userData = { vehicleId: id };
      shootableMeshes.push(m);
    });

    vehicles.push({
      id,
      kind: 'jeep',
      name: 'Blindado MRAP 4x4',
      root,
      wheels,
      position: new THREE.Vector3(x, 0, z),
      spawnPosition: new THREE.Vector3(x, 0, z),
      yaw,
      spawnYaw: yaw,
      speed: 0,
      altitude: 0,
      hp: 320,
      maxHp: 320,
      driverId: null,
      fireCooldown: 0,
      destroyed: false,
      respawnTimer: 0,
      radius: 2.35,
      maxSpeed: 24,
    });
  };

  // Fleet distributed across the 440x440m tactical valley
  buildTank('veh_tank_n', -34, -84, 0.3, false);
  buildTank('veh_tank_s', 38, 88, Math.PI - 0.25, true);
  buildHeli('veh_heli_e', 112, -28, 1.4);
  buildHeli('veh_heli_w', -114, 34, -1.3);
  buildJeep('veh_jeep_c', 16, 22, 0.5, false);
  buildJeep('veh_jeep_nw', -98, -96, 0.85, true);
  buildJeep('veh_jeep_se', 102, 102, -2.2, false);

  return {
    vehicles,
    shootableMeshes,
    update: (dt: number, elapsed: number) => {
      for (const v of vehicles) {
        if (v.fireCooldown > 0) v.fireCooldown = Math.max(0, v.fireCooldown - dt);
        if (v.destroyed) {
          v.respawnTimer -= dt;
          v.root.visible = false;
          if (v.respawnTimer <= 0) {
            v.destroyed = false;
            v.hp = v.maxHp;
            v.driverId = null;
            v.speed = 0;
            v.altitude = 0;
            v.position.copy(v.spawnPosition);
            v.yaw = v.spawnYaw;
            v.root.visible = true;
          }
          continue;
        }

        v.root.position.set(v.position.x, v.position.y + v.altitude, v.position.z);
        v.root.rotation.y = v.yaw;

        if (v.kind === 'heli') {
          const active = v.driverId !== null || v.altitude > 0.15;
          const rotorSpeed = active ? 24 : 1.4;
          if (v.mainRotor) v.mainRotor.rotation.y += dt * rotorSpeed;
          if (v.tailRotor) v.tailRotor.rotation.x += dt * rotorSpeed * 1.4;
          // Gentle nose tilt proportional to forward airspeed
          const targetPitch = active ? THREE.MathUtils.clamp(-v.speed / 55, -0.28, 0.18) : 0;
          v.root.rotation.x = THREE.MathUtils.lerp(v.root.rotation.x, targetPitch, Math.min(1, dt * 6));
          if (active) {
            v.root.position.y += Math.sin(elapsed * 4.2) * 0.08;
          }
        } else if (v.wheels && Math.abs(v.speed) > 0.1) {
          const spin = v.speed * dt * 1.8;
          for (const w of v.wheels) {
            w.rotation.x -= spin;
          }
        }
      }
    },
    dispose: () => {
      for (const v of vehicles) {
        scene.remove(v.root);
      }
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
