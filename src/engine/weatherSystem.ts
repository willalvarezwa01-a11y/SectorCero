import * as THREE from 'three';
import { WeatherType } from '../types/game';
import { audioSynth } from './audioSynth';

export interface WeatherAtmosphereController {
  getTimeOfDayHours: () => number;
  setTimeOfDayHours: (hours: number) => void;
  getWeather: () => WeatherType;
  setWeather: (weather: WeatherType) => void;
  cycleWeather: () => WeatherType;
  cycleTimePreset: () => number;
  getTimeLabel: () => string;
  getLightningFlash: () => number;
  update: (dt: number, camPos: THREE.Vector3) => void;
  dispose: () => void;
}

const WEATHER_SEQUENCE: WeatherType[] = ['clear', 'rain', 'fog', 'sandstorm'];

export function createWeatherAndDayNightSystem(
  scene: THREE.Scene,
  lights: {
    hemi: THREE.HemisphereLight;
    sun: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    headlamp?: THREE.PointLight;
  }
): WeatherAtmosphereController {
  let timeOfDayHours = 10.5; // Starts in bright morning daylight
  let currentWeather: WeatherType = 'clear';
  let weatherAutoTimer = 0;
  let thunderCooldown = 5.5;
  let lightningFlash = 0;
  let rainSoundAcc = 0;

  // Celestial Sun + Moon + Starfield
  const sunDiscGeo = new THREE.SphereGeometry(14, 14, 14);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);

  const moonDiscGeo = new THREE.SphereGeometry(9, 12, 12);
  const moonDiscMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, fog: false });
  const moonDisc = new THREE.Mesh(moonDiscGeo, moonDiscMat);
  scene.add(sunDisc, moonDisc);

  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.44;
    const r = 420;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 2.1, transparent: true, opacity: 0, fog: false });
  const starField = new THREE.Points(starGeo, starMat);
  scene.add(starField);

  // Pooled GPU Weather Particle Cloud (Raindrops & Sandstorm Dust)
  const particleCount = 420;
  const pPos = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 44;
    pPos[i * 3 + 1] = Math.random() * 22;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xbae6fd,
    size: 0.22,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const particleCloud = new THREE.Points(pGeo, pMat);
  particleCloud.frustumCulled = false;
  scene.add(particleCloud);

  // Reusable colors (zero per-frame allocations)
  const colDaySky = new THREE.Color(0x63a6db);
  const colSunsetSky = new THREE.Color(0xd97745);
  const colNightSky = new THREE.Color(0x0b1224);
  const colRainSky = new THREE.Color(0x475569);
  const colFogSky = new THREE.Color(0x94a3b8);
  const colSandSky = new THREE.Color(0xc29356);
  const workingSky = new THREE.Color();
  const workingFog = new THREE.Color();
  const workingSun = new THREE.Color();

  const applyWeatherVisuals = () => {
    if (currentWeather === 'rain') {
      pMat.color.setHex(0xbae6fd);
      pMat.size = 0.24;
      pMat.opacity = 0.62;
    } else if (currentWeather === 'sandstorm') {
      pMat.color.setHex(0xeab377);
      pMat.size = 0.34;
      pMat.opacity = 0.55;
    } else {
      pMat.opacity = 0;
    }
  };
  applyWeatherVisuals();

  const getTimeLabel = () => {
    const h = ((timeOfDayHours % 24) + 24) % 24;
    if (h >= 5.5 && h < 8.5) return 'Amanecer';
    if (h >= 8.5 && h < 17) return 'Día';
    if (h >= 17 && h < 20) return 'Atardecer';
    return 'Noche';
  };

  return {
    getTimeOfDayHours: () => timeOfDayHours,
    setTimeOfDayHours: (hours: number) => {
      timeOfDayHours = ((hours % 24) + 24) % 24;
    },
    getWeather: () => currentWeather,
    setWeather: (weather: WeatherType) => {
      currentWeather = weather;
      weatherAutoTimer = 0;
      applyWeatherVisuals();
    },
    cycleWeather: () => {
      const idx = (WEATHER_SEQUENCE.indexOf(currentWeather) + 1) % WEATHER_SEQUENCE.length;
      currentWeather = WEATHER_SEQUENCE[idx];
      weatherAutoTimer = 0;
      applyWeatherVisuals();
      return currentWeather;
    },
    cycleTimePreset: () => {
      const h = ((timeOfDayHours % 24) + 24) % 24;
      if (h < 10) timeOfDayHours = 12.5;
      else if (h < 16.5) timeOfDayHours = 18.2;
      else if (h < 20) timeOfDayHours = 23.0;
      else timeOfDayHours = 6.8;
      return timeOfDayHours;
    },
    getTimeLabel,
    getLightningFlash: () => lightningFlash,
    update: (dt: number, camPos: THREE.Vector3) => {
      // Smooth ~110s full 24h cycle (0.215 hours / sec)
      timeOfDayHours = (timeOfDayHours + dt * 0.215) % 24;

      // Auto cycle weather every 52s for living battlefield
      weatherAutoTimer += dt;
      if (weatherAutoTimer > 52) {
        weatherAutoTimer = 0;
        const idx = (WEATHER_SEQUENCE.indexOf(currentWeather) + 1) % WEATHER_SEQUENCE.length;
        currentWeather = WEATHER_SEQUENCE[idx];
        applyWeatherVisuals();
      }

      // Compute Sun Elevation Angle (-PI..PI; noon = +PI/2)
      const dayAngle = ((timeOfDayHours - 6) / 24) * Math.PI * 2;
      const sunElev = Math.sin(dayAngle);
      const sunCos = Math.cos(dayAngle);
      const orbitR = 310;
      sunDisc.position.set(sunCos * orbitR, sunElev * orbitR, -120);
      moonDisc.position.set(-sunCos * orbitR, -sunElev * orbitR, 120);
      sunDisc.visible = sunElev > -0.18 && currentWeather !== 'fog';
      moonDisc.visible = sunElev < 0.12 && currentWeather !== 'fog';

      // Star visibility
      const nightFactor = THREE.MathUtils.clamp((-sunElev + 0.05) * 1.45, 0, 1);
      starMat.opacity = currentWeather === 'clear' ? nightFactor * 0.85 : nightFactor * 0.25;
      starField.position.set(camPos.x, 0, camPos.z);

      // Sky & Lighting Interpolation
      const duskFactor = THREE.MathUtils.clamp(1 - Math.abs(sunElev) * 3.8, 0, 1);
      const dayFactor = THREE.MathUtils.clamp(sunElev * 1.5, 0, 1);
      workingSky.copy(colNightSky).lerp(colDaySky, dayFactor).lerp(colSunsetSky, duskFactor * 0.65);

      let fogNear = 85;
      let fogFar = 340;
      let sunIntensity = 0.2 + dayFactor * 2.15;
      let hemiIntensity = 0.42 + dayFactor * 0.72;

      if (currentWeather === 'rain') {
        workingSky.lerp(colRainSky, 0.58);
        fogNear = 45;
        fogFar = 235;
        sunIntensity *= 0.48;
        hemiIntensity *= 0.78;
      } else if (currentWeather === 'fog') {
        workingSky.lerp(colFogSky, 0.78);
        fogNear = 18;
        fogFar = 135;
        sunIntensity *= 0.42;
      } else if (currentWeather === 'sandstorm') {
        workingSky.lerp(colSandSky, 0.68);
        fogNear = 24;
        fogFar = 158;
        sunIntensity *= 0.65;
      }

      // Lightning flash during rainstorms
      if (lightningFlash > 0) {
        lightningFlash = Math.max(0, lightningFlash - dt * 3.2);
      }
      if (currentWeather === 'rain') {
        thunderCooldown -= dt;
        if (thunderCooldown <= 0) {
          thunderCooldown = 9 + Math.random() * 11;
          lightningFlash = 1.0;
          audioSynth.playThunder();
        }
        rainSoundAcc += dt;
        if (rainSoundAcc >= 0.32) {
          rainSoundAcc = 0;
          audioSynth.playRainTick();
        }
      }

      workingFog.copy(workingSky);
      if (lightningFlash > 0.05) {
        workingSky.offsetHSL(0, -0.2, lightningFlash * 0.45);
        sunIntensity += lightningFlash * 2.8;
      }

      if (scene.background instanceof THREE.Color) {
        scene.background.copy(workingSky);
      } else {
        scene.background = workingSky.clone();
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(workingFog);
        scene.fog.near = fogNear;
        scene.fog.far = fogFar;
      }

      // Directional sun/moon shadow light tracking near player
      if (sunElev > -0.05) {
        lights.sun.position.set(camPos.x + sunCos * 72, Math.max(18, sunElev * 96), camPos.z - 42);
        workingSun.setHex(0xfff1d6).lerp(colSunsetSky, duskFactor * 0.5);
        lights.sun.color.copy(workingSun);
      } else {
        lights.sun.position.set(camPos.x - sunCos * 65, 58, camPos.z + 42);
        lights.sun.color.setHex(0x93c5fd);
      }
      lights.sun.target.position.set(camPos.x, 0, camPos.z);
      lights.sun.target.updateMatrixWorld();
      lights.sun.intensity = sunIntensity;
      lights.hemi.intensity = hemiIntensity;
      lights.fill.intensity = 0.25 + dayFactor * 0.45;

      // Player night headlamp boost when dark
      if (lights.headlamp) {
        lights.headlamp.intensity = nightFactor > 0.3 ? 1.8 * nightFactor : 0;
      }

      // Weather Particle Motion around Camera (zero allocs)
      if (currentWeather === 'rain' || currentWeather === 'sandstorm') {
        particleCloud.visible = true;
        particleCloud.position.set(camPos.x, Math.max(0, camPos.y - 4), camPos.z);
        const attr = pGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const isRain = currentWeather === 'rain';
        const vx = isRain ? -3.2 : -18.5;
        const vy = isRain ? -29.0 : -2.6;
        const vz = isRain ? -1.4 : -6.5;

        for (let i = 0; i < particleCount; i++) {
          const ix = i * 3;
          arr[ix] += vx * dt;
          arr[ix + 1] += vy * dt;
          arr[ix + 2] += vz * dt;
          if (arr[ix + 1] < 0) arr[ix + 1] += 22;
          if (arr[ix] < -22) arr[ix] += 44;
          if (arr[ix + 2] < -22) arr[ix + 2] += 44;
        }
        attr.needsUpdate = true;
      } else {
        particleCloud.visible = false;
      }
    },
    dispose: () => {
      scene.remove(sunDisc, moonDisc, starField, particleCloud);
      sunDiscGeo.dispose();
      sunDiscMat.dispose();
      moonDiscGeo.dispose();
      moonDiscMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      pGeo.dispose();
      pMat.dispose();
    },
  };
}
