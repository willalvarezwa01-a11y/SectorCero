import * as THREE from 'three';
import { BuiltEnemy } from './enemyBuilder';
import { BuiltWeapon } from './weaponBuilder';

export type DeathStyle = 'backward' | 'forward' | 'headshot_spin' | 'explosion';

export type DestructibleKind =
  | 'wood'
  | 'concrete'
  | 'sandbag'
  | 'metal'
  | 'glass'
  | 'vehicle';

export interface DestructibleColliderBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DestructibleProp {
  id: string;
  kind: DestructibleKind;
  mesh: THREE.Object3D;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  center: THREE.Vector3;
  explosive?: boolean;
  explosionRadius?: number;
  explosionDamage?: number;
  colliderIndex?: number;
  coverId?: string;
  materials: THREE.MeshStandardMaterial[];
  baseColors: number[];
}

/**
 * Animates an articulated soldier rig through a multi-limb collapse onto the ground.
 * Call continuously while corpse lingers; clamps cleanly at progress = 1.
 */
export function animateEnemyDeath(
  rig: BuiltEnemy,
  progress: number,
  style: DeathStyle,
  dirX = 0,
  dirZ = 0
): void {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  const easeOut = 1 - Math.pow(1 - t, 3);
  const settleBounce = t > 0.7 ? Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.065 : 0;

  // Reset sub-poses cleanly before applying death articulation
  rig.torsoGroup.rotation.set(0, 0, 0);
  rig.leftLeg.position.set(-0.14, 0.86, 0);
  rig.rightLeg.position.set(0.14, 0.86, 0);

  if (style === 'forward') {
    rig.bodyPivot.rotation.set(easeOut * (Math.PI * 0.49), 0, easeOut * 0.14);
    rig.bodyPivot.position.set(
      dirX * easeOut * 0.35,
      Math.max(0.14, 0.16 * easeOut + settleBounce),
      dirZ * easeOut * 0.35 + easeOut * 0.25
    );
    rig.headGroup.rotation.set(easeOut * 0.52, 0, easeOut * 0.22);
    rig.leftLeg.rotation.set(-easeOut * 0.28, 0, -easeOut * 0.12);
    rig.rightLeg.rotation.set(-easeOut * 0.48, 0, easeOut * 0.16);
    rig.leftArm.rotation.set(easeOut * 1.15, 0, easeOut * 0.55);
    rig.rightArm.rotation.set(easeOut * 0.92, 0, -easeOut * 0.45);
  } else if (style === 'headshot_spin') {
    rig.bodyPivot.rotation.set(-easeOut * (Math.PI * 0.48), easeOut * 1.65, -easeOut * 0.18);
    rig.bodyPivot.position.set(
      dirX * easeOut * 0.42,
      Math.max(0.15, 0.16 * easeOut + settleBounce),
      dirZ * easeOut * 0.42 - easeOut * 0.22
    );
    rig.headGroup.rotation.set(-easeOut * 0.95, 0, easeOut * 0.62);
    rig.leftLeg.rotation.set(easeOut * 0.48, 0, -easeOut * 0.22);
    rig.rightLeg.rotation.set(easeOut * 0.24, 0, easeOut * 0.28);
    rig.leftArm.rotation.set(-easeOut * 0.85, 0, easeOut * 1.28);
    rig.rightArm.rotation.set(-easeOut * 0.68, 0, -easeOut * 1.18);
  } else if (style === 'explosion') {
    const flightArc = Math.sin(Math.min(1, t * 1.18) * Math.PI) * 1.25;
    rig.bodyPivot.rotation.set(-easeOut * (Math.PI * 0.51), easeOut * 0.85, easeOut * 0.32);
    rig.bodyPivot.position.set(
      dirX * easeOut * 1.35,
      0.16 + flightArc + settleBounce,
      dirZ * easeOut * 1.35
    );
    rig.headGroup.rotation.set(-easeOut * 0.72, 0, -easeOut * 0.4);
    rig.leftLeg.rotation.set(easeOut * 0.68, 0, -easeOut * 0.38);
    rig.rightLeg.rotation.set(easeOut * 0.35, 0, easeOut * 0.42);
    rig.leftArm.rotation.set(-easeOut * 1.2, 0, easeOut * 1.35);
    rig.rightArm.rotation.set(-easeOut * 1.1, 0, -easeOut * 1.35);
  } else {
    // Classic tactical backward drop
    rig.bodyPivot.rotation.set(-easeOut * (Math.PI * 0.48), easeOut * 0.2, easeOut * 0.08);
    rig.bodyPivot.position.set(
      dirX * easeOut * 0.4,
      Math.max(0.15, 0.16 * easeOut + settleBounce),
      dirZ * easeOut * 0.4 - easeOut * 0.24
    );
    rig.headGroup.rotation.set(-easeOut * 0.78, 0, -easeOut * 0.2);
    rig.leftLeg.rotation.set(easeOut * 0.58, 0, -easeOut * 0.15);
    rig.rightLeg.rotation.set(easeOut * 0.32, 0, easeOut * 0.18);
    rig.leftArm.rotation.set(-easeOut * 0.88, 0, easeOut * 0.96);
    rig.rightArm.rotation.set(-easeOut * 0.74, 0, -easeOut * 0.9);
  }
}

/**
 * Resets a BuiltEnemy rig back to clean combat standing pose (useful for respawning bots/players).
 */
export function resetEnemyRigPose(rig: BuiltEnemy): void {
  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.torsoGroup.position.set(0, 1.14, 0);
  rig.torsoGroup.rotation.set(0, 0, 0);
  rig.headGroup.position.set(0, 1.56, 0);
  rig.headGroup.rotation.set(0, 0, 0);
  rig.leftLeg.position.set(-0.14, 0.86, 0);
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.rightLeg.position.set(0.14, 0.86, 0);
  rig.rightLeg.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0, 0, 0);
  rig.rightArm.rotation.set(0, 0, 0);
}

export interface ViewmodelMotionParams {
  isPistol: boolean;
  adsAmount: number;
  isMoving: boolean;
  isSprinting: boolean;
  isSliding: boolean;
  isCovering?: boolean;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  inspectProgress?: number; // 0..1 (0 = inactive)
  gunKickZ: number;
  boltKick: number;
  recoilPitch: number;
  coverAmount?: number;
  elapsed: number;
  swayScale?: number;
}

/**
 * Applies Call of Duty Mobile-style multi-stage reload, tactical sprint cant,
 * weapon inspection rotation, ADS alignment, and recoil kick to a BuiltWeapon viewmodel.
 */
export function applyWeaponViewmodelMotion(
  weapon: BuiltWeapon,
  p: ViewmodelMotionParams
): void {
  const swayScale = p.swayScale ?? 1;
  const moveAmp = (p.isMoving ? (p.isSprinting ? 0.015 : 0.0085) : 0.0022) * (1 - p.adsAmount * 0.72) * swayScale;
  const moveFreq = p.isSprinting ? 13 : p.isMoving ? 8.5 : 2.1;
  const bobX = Math.cos(p.elapsed * moveFreq * 0.5) * moveAmp;
  const bobY = Math.abs(Math.sin(p.elapsed * moveFreq)) * moveAmp * 1.15;

  const hipX = p.isPistol ? 0.21 : 0.23;
  const hipY = p.isPistol ? -0.19 : -0.22;
  const hipZ = p.isPistol ? -0.42 : -0.46;

  const adsX = -weapon.opticCenterLocal.x;
  const adsY = -weapon.opticCenterLocal.y;
  const adsZ = p.isPistol ? -0.34 : -0.32 - Math.max(0, weapon.opticCenterLocal.z) * 0.22;

  let baseX = THREE.MathUtils.lerp(hipX, adsX, p.adsAmount) + bobX;
  let baseY = THREE.MathUtils.lerp(hipY, adsY, p.adsAmount) + bobY;
  let baseZ = THREE.MathUtils.lerp(hipZ, adsZ, p.adsAmount) + p.gunKickZ;

  let rotX = p.recoilPitch * (1 - p.adsAmount * 0.35);
  let rotY = 0;
  let rotZ = 0;

  // Tactical sprint cant & slide tilt
  if (p.isSliding) {
    baseX -= 0.04;
    baseY -= 0.05;
    rotZ += 0.34;
    rotX -= 0.08;
  } else if (p.isSprinting && !p.isReloading && p.adsAmount < 0.2) {
    baseX -= 0.055;
    baseY -= 0.04;
    baseZ += 0.02;
    rotY += 0.42;
    rotX += 0.16;
    rotZ -= 0.22;
  }

  // Cover dip
  const coverAmt = p.coverAmount ?? (p.isCovering ? 1 : 0);
  if (coverAmt > 0.01) {
    baseY -= coverAmt * 0.18;
    rotZ += coverAmt * 0.25;
  }

  // Reset sub-groups before applying reload / bolt / inspect
  let magOffsetY = 0;
  let magOffsetZ = 0;
  let magRotZ = 0;
  let leftArmX = 0;
  let leftArmY = 0;
  let leftArmZ = 0;
  let leftArmRotX = 0;
  let leftArmRotZ = 0;
  let boltSlideZ = p.boltKick * 0.048;

  // 3-Stage Reload Animation:
  // 0.00 - 0.36: Cant gun & eject mag down with support arm
  // 0.36 - 0.72: Raise fresh mag & slam into receiver with impulse bump
  // 0.72 - 1.00: Rack charging handle / slide & settle back on target
  if (p.isReloading) {
    const rp = THREE.MathUtils.clamp(p.reloadProgress, 0, 1);
    const enterEase = Math.min(1, rp / 0.14);
    const exitEase = rp > 0.88 ? (1 - rp) / 0.12 : 1;
    const envelope = Math.min(enterEase, exitEase);

    if (rp < 0.36) {
      const s1 = THREE.MathUtils.smoothstep(rp / 0.36, 0, 1);
      rotX += 0.28 * envelope;
      rotY += 0.3 * envelope;
      rotZ += 0.44 * envelope;
      baseX -= 0.04 * envelope;
      baseY -= 0.04 * envelope;

      magOffsetY = -s1 * 0.3;
      magOffsetZ = s1 * 0.04;
      magRotZ = s1 * 0.25;

      leftArmX = 0.045 * s1;
      leftArmY = -0.22 * s1;
      leftArmZ = 0.05 * s1;
      leftArmRotX = -0.35 * s1;
      leftArmRotZ = 0.28 * s1;
    } else if (rp < 0.72) {
      const s2 = THREE.MathUtils.smoothstep((rp - 0.36) / 0.36, 0, 1);
      const slamBump = Math.exp(-Math.pow((rp - 0.69) * 24, 2));

      rotX += (0.26 - s2 * 0.06) * envelope + slamBump * 0.08;
      rotY += 0.28 * envelope;
      rotZ += (0.44 - s2 * 0.12) * envelope;
      baseX -= 0.035 * envelope;
      baseY -= 0.035 * envelope - slamBump * 0.025;

      magOffsetY = -(1 - s2) * 0.3;
      magOffsetZ = (1 - s2) * 0.04;
      magRotZ = (1 - s2) * 0.25;

      leftArmX = 0.045 * (1 - s2);
      leftArmY = -0.22 * (1 - s2) + slamBump * 0.03;
      leftArmZ = 0.05 * (1 - s2);
      leftArmRotX = -0.35 * (1 - s2);
      leftArmRotZ = 0.28 * (1 - s2);
    } else {
      const s3 = (rp - 0.72) / 0.28;
      const rackCurve = Math.sin(Math.min(1, s3 * 1.15) * Math.PI);

      rotX += 0.16 * (1 - s3) - rackCurve * 0.07;
      rotY += 0.24 * (1 - s3);
      rotZ += 0.3 * (1 - s3) - rackCurve * 0.16;
      baseX -= 0.02 * (1 - s3);
      baseZ += rackCurve * 0.03;

      boltSlideZ = Math.max(boltSlideZ, rackCurve * 0.065);
      leftArmX = 0.05 * rackCurve;
      leftArmY = 0.05 * rackCurve;
      leftArmZ = 0.09 * rackCurve;
      leftArmRotX = 0.24 * rackCurve;
    }
  } else if (p.inspectProgress && p.inspectProgress > 0 && p.inspectProgress < 1 && p.adsAmount < 0.2) {
    // CoD-style tactical weapon inspect
    const ip = p.inspectProgress;
    const bell = Math.sin(ip * Math.PI);
    const tiltSide = Math.sin(ip * Math.PI * 2);
    baseX -= 0.08 * bell;
    baseY += 0.035 * bell;
    baseZ += 0.06 * bell;
    rotY += 0.65 * bell;
    rotZ += 0.38 * tiltSide;
    rotX += 0.14 * bell;
    leftArmY -= 0.08 * bell;
  }

  weapon.root.position.set(baseX, baseY, baseZ);
  weapon.root.rotation.set(rotX, rotY, rotZ);
  weapon.boltGroup.position.z = boltSlideZ;
  weapon.magGroup.position.set(0, magOffsetY, magOffsetZ);
  weapon.magGroup.rotation.z = magRotZ;
  weapon.leftArmGroup.position.set(leftArmX, leftArmY, leftArmZ);
  weapon.leftArmGroup.rotation.set(leftArmRotX, 0, leftArmRotZ);
}

interface ActiveDebris {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class DebrisSystem {
  private particles: ActiveDebris[] = [];
  private sharedGeoBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedGeoShard = new THREE.ConeGeometry(0.65, 1.3, 4);
  private mats: Record<DestructibleKind, THREE.MeshStandardMaterial> = {
    wood: new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.92 }),
    sandbag: new THREE.MeshStandardMaterial({ color: 0xa8946e, roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.8 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.78,
    }),
    vehicle: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.75 }),
  };

  spawn(scene: THREE.Scene, origin: THREE.Vector3, kind: DestructibleKind, count = 16): void {
    const mat = this.mats[kind];
    for (let i = 0; i < count; i++) {
      const useShard = kind === 'glass' || kind === 'wood';
      const mesh = new THREE.Mesh(useShard ? this.sharedGeoShard : this.sharedGeoBox, mat);
      const sx =
        kind === 'concrete'
          ? 0.12 + Math.random() * 0.22
          : kind === 'glass'
          ? 0.06 + Math.random() * 0.14
          : 0.1 + Math.random() * 0.2;
      const sy = kind === 'wood' ? 0.05 + Math.random() * 0.08 : sx;
      const sz = kind === 'wood' ? 0.22 + Math.random() * 0.28 : sx;

      mesh.scale.set(sx, sy, sz);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.9,
        Math.max(0.25, origin.y + (Math.random() - 0.2) * 0.8),
        origin.z + (Math.random() - 0.5) * 0.9
      );
      scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.6 + Math.random() * 6.5;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          3.2 + Math.random() * 6.2,
          Math.sin(angle) * speed
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        life: 0.95 + Math.random() * 0.65,
        maxLife: 1.4,
      });
    }
  }

  update(scene: THREE.Scene, dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 17.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vel.y = Math.abs(p.vel.y) * 0.35;
        p.vel.x *= 0.68;
        p.vel.z *= 0.68;
      }
      if (p.life < 0.3) {
        p.mesh.scale.multiplyScalar(0.92);
      }
    }
  }

  dispose(scene: THREE.Scene): void {
    for (const p of this.particles) {
      scene.remove(p.mesh);
    }
    this.particles = [];
    this.sharedGeoBox.dispose();
    this.sharedGeoShard.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}
