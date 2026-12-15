import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createProceduralTextures, ProceduralTextureCache } from '../engine/proceduralTextures';
import { buildWeapon3D, BuiltWeapon } from '../engine/weaponBuilder';
import { applyStudioEnvironment, createStudioRenderer, detectSoftwareWebGL, scheduleAfterDraw } from '../engine/webglSetup';
import { WeaponCustomization, WeaponId } from '../types/game';

interface ArmoryViewport3DProps {
  weaponId: WeaponId;
  config: WeaponCustomization;
}

export function ArmoryViewport3D({ weaponId, config }: ArmoryViewport3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const texturesRef = useRef<ProceduralTextureCache | null>(null);
  const currentWeaponRef = useRef<BuiltWeapon | null>(null);
  const rotStateRef = useRef({
    yaw: 0.55,
    pitch: 0.14,
    targetYaw: 0.55,
    targetPitch: 0.14,
    dragging: false,
    lastX: 0,
    lastY: 0,
    autoSpin: true,
  });

  // Mount WebGL scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1017);
    const envTex = applyStudioEnvironment(renderer, scene);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      30
    );
    camera.position.set(0, 0.14, 0.92);
    camera.lookAt(0, 0.01, 0);

    // Three-point studio lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(1.8, 2.2, 2.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-2.0, 1.2, -1.8);
    scene.add(rimLight);

    // Workbench Pedestal
    const pedGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.03, 36);
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x171b24,
      metalness: 0.7,
      roughness: 0.35,
    });
    const pedestal = new THREE.Mesh(pedGeo, pedMat);
    pedestal.position.y = -0.22;
    scene.add(pedestal);

    const ringGeo = new THREE.RingGeometry(0.39, 0.41, 48);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.203;
    scene.add(ring);

    const pivot = new THREE.Group();
    scene.add(pivot);
    pivotRef.current = pivot;

    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    texturesRef.current = textures;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const rs = rotStateRef.current;

      if (rs.autoSpin && !rs.dragging) {
        rs.targetYaw += dt * 0.38;
      }
      rs.yaw = THREE.MathUtils.damp(rs.yaw, rs.targetYaw, 8, dt);
      rs.pitch = THREE.MathUtils.damp(rs.pitch, rs.targetPitch, 8, dt);

      pivot.rotation.y = rs.yaw;
      pivot.rotation.x = rs.pitch;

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
      window.removeEventListener('resize', onResize);
      currentWeaponRef.current?.dispose();
      textures.dispose();
      pedGeo.dispose();
      pedMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D firearm whenever weaponId or customization changes
  useEffect(() => {
    const pivot = pivotRef.current;
    const textures = texturesRef.current;
    if (!pivot || !textures) return;

    if (currentWeaponRef.current) {
      pivot.remove(currentWeaponRef.current.root);
      currentWeaponRef.current.dispose();
    }

    const built = buildWeapon3D(weaponId, config, textures, false);
    // Center firearm nicely on pedestal
    const scale = weaponId === 'glock19' ? 1.55 : weaponId === 'mp5a3' ? 1.15 : 0.98;
    built.root.scale.setScalar(scale);
    built.root.position.set(0, 0.0, weaponId === 'glock19' ? 0.03 : 0.08);
    pivot.add(built.root);
    currentWeaponRef.current = built;
  }, [weaponId, config]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full cursor-grab active:cursor-grabbing touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        rotStateRef.current.dragging = true;
        rotStateRef.current.autoSpin = false;
        rotStateRef.current.lastX = e.clientX;
        rotStateRef.current.lastY = e.clientY;
      }}
      onPointerMove={(e) => {
        const rs = rotStateRef.current;
        if (!rs.dragging) return;
        const dx = e.clientX - rs.lastX;
        const dy = e.clientY - rs.lastY;
        rs.lastX = e.clientX;
        rs.lastY = e.clientY;
        rs.targetYaw += dx * 0.009;
        rs.targetPitch = THREE.MathUtils.clamp(rs.targetPitch + dy * 0.006, -0.55, 0.55);
      }}
      onPointerUp={(e) => {
        rotStateRef.current.dragging = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }}
      onPointerCancel={() => {
        rotStateRef.current.dragging = false;
      }}
    >
      <div className="pointer-events-none absolute bottom-3 left-3 text-xs text-slate-400">
        Arrastra para rotar el arma en 3D
      </div>
    </div>
  );
}
