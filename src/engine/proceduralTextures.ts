import * as THREE from 'three';
import { CamoId } from '../types/game';

function configureColorTexture(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1, anisotropy = 4): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function addNoise(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number, scale = 2) {
  for (let y = 0; y < h; y += scale) {
    for (let x = 0; x < w; x += scale) {
      const v = Math.floor(Math.random() * 255);
      ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
      ctx.fillRect(x, y, scale, scale);
    }
  }
}

export interface ProceduralTextureCache {
  concrete: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  corrugatedBlue: THREE.CanvasTexture;
  corrugatedRust: THREE.CanvasTexture;
  corrugatedOlive: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  sandstone: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  metalGrate: THREE.CanvasTexture;
  hazardDrum: THREE.CanvasTexture;
  gunmetal: THREE.CanvasTexture;
  carbonFiber: THREE.CanvasTexture;
  stippleGrip: THREE.CanvasTexture;
  tacticalMolle: THREE.CanvasTexture;
  soldierWoodland: THREE.CanvasTexture;
  soldierDesert: THREE.CanvasTexture;
  soldierUrban: THREE.CanvasTexture;
  buildingFacade: THREE.CanvasTexture;
  buildingBrick: THREE.CanvasTexture;
  skyscraperWindows: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  dirtPath: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  camoTextures: Record<CamoId, THREE.CanvasTexture>;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy = 4): ProceduralTextureCache {
  const allTextures: THREE.Texture[] = [];
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. Concrete
  const concreteCanvas = document.createElement('canvas');
  concreteCanvas.width = 512;
  concreteCanvas.height = 512;
  const cCtx = concreteCanvas.getContext('2d')!;
  cCtx.fillStyle = '#7b828a';
  cCtx.fillRect(0, 0, 512, 512);
  addNoise(cCtx, 512, 512, 0.09, 2);
  cCtx.fillStyle = 'rgba(20, 24, 28, 0.12)';
  for (let i = 0; i < 18; i++) {
    cCtx.fillRect(Math.random() * 480, Math.random() * 480, 24 + Math.random() * 40, 8 + Math.random() * 24);
  }
  cCtx.strokeStyle = 'rgba(18, 22, 26, 0.32)';
  cCtx.lineWidth = 4;
  cCtx.strokeRect(4, 4, 504, 504);
  cCtx.beginPath();
  cCtx.moveTo(0, 256);
  cCtx.lineTo(512, 256);
  cCtx.moveTo(256, 0);
  cCtx.lineTo(256, 512);
  cCtx.stroke();
  const concrete = track(configureColorTexture(new THREE.CanvasTexture(concreteCanvas), 4, 4, aniso));

  // 2. Asphalt with road markings
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 512;
  asphaltCanvas.height = 512;
  const aCtx = asphaltCanvas.getContext('2d')!;
  aCtx.fillStyle = '#252930';
  aCtx.fillRect(0, 0, 512, 512);
  addNoise(aCtx, 512, 512, 0.16, 2);
  aCtx.fillStyle = 'rgba(234, 179, 8, 0.36)';
  aCtx.fillRect(248, 30, 16, 150);
  aCtx.fillRect(248, 280, 16, 150);
  const asphalt = track(configureColorTexture(new THREE.CanvasTexture(asphaltCanvas), 8, 12, aniso));

  // 3. Corrugated Containers
  const makeCorrugated = (baseHex: string, darkHex: string, lightHex: string, code: string) => {
    const cvs = document.createElement('canvas');
    cvs.width = 512;
    cvs.height = 512;
    const ctx = cvs.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 28) {
      ctx.fillStyle = lightHex;
      ctx.fillRect(x, 0, 9, 512);
      ctx.fillStyle = darkHex;
      ctx.fillRect(x + 15, 0, 11, 512);
    }
    addNoise(ctx, 512, 512, 0.07, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, 512, 26);
    ctx.fillRect(0, 486, 512, 26);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.7)';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(code, 46, 110);
    ctx.fillRect(46, 124, 120, 4);
    return track(configureColorTexture(new THREE.CanvasTexture(cvs), 2, 1, aniso));
  };

  const corrugatedBlue = makeCorrugated('#244a6e', '#152e47', '#356896', 'MAERSK-04');
  const corrugatedRust = makeCorrugated('#843b27', '#542114', '#a14b34', 'CARGO-77');
  const corrugatedOlive = makeCorrugated('#3e5034', '#273420', '#546b47', 'TAC-LOG');

  // 4. Wood Crate
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 512;
  woodCanvas.height = 512;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#8b6542';
  wCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    wCtx.fillStyle = y % 128 === 0 ? '#99704b' : '#7e5a39';
    wCtx.fillRect(0, y, 512, 62);
    wCtx.fillStyle = '#472e19';
    wCtx.fillRect(0, y + 61, 512, 3);
  }
  wCtx.strokeStyle = '#5a3f26';
  wCtx.lineWidth = 28;
  wCtx.strokeRect(14, 14, 484, 484);
  wCtx.beginPath();
  wCtx.moveTo(20, 20);
  wCtx.lineTo(492, 492);
  wCtx.stroke();
  addNoise(wCtx, 512, 512, 0.08, 2);
  const woodCrate = track(configureColorTexture(new THREE.CanvasTexture(woodCanvas), 1, 1, aniso));

  // 5. Sandstone
  const sandCanvas = document.createElement('canvas');
  sandCanvas.width = 512;
  sandCanvas.height = 512;
  const sCtx = sandCanvas.getContext('2d')!;
  sCtx.fillStyle = '#c89e6e';
  sCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 22) {
    sCtx.fillStyle = y % 44 === 0 ? 'rgba(155, 110, 65, 0.2)' : 'rgba(242, 206, 158, 0.14)';
    sCtx.fillRect(0, y, 512, 11);
  }
  addNoise(sCtx, 512, 512, 0.11, 2);
  const sandstone = track(configureColorTexture(new THREE.CanvasTexture(sandCanvas), 4, 4, aniso));

  // 6. Sandbag
  const bagCanvas = document.createElement('canvas');
  bagCanvas.width = 256;
  bagCanvas.height = 256;
  const bCtx = bagCanvas.getContext('2d')!;
  bCtx.fillStyle = '#a88c64';
  bCtx.fillRect(0, 0, 256, 256);
  bCtx.strokeStyle = 'rgba(65, 50, 30, 0.24)';
  bCtx.lineWidth = 2;
  for (let i = 0; i < 256; i += 8) {
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, 256);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(256, i);
    bCtx.stroke();
  }
  const sandbag = track(configureColorTexture(new THREE.CanvasTexture(bagCanvas), 2, 2, aniso));

  // 7. Metal Grate
  const grateCanvas = document.createElement('canvas');
  grateCanvas.width = 256;
  grateCanvas.height = 256;
  const gCtx = grateCanvas.getContext('2d')!;
  gCtx.fillStyle = '#1e242c';
  gCtx.fillRect(0, 0, 256, 256);
  gCtx.strokeStyle = '#475569';
  gCtx.lineWidth = 5;
  for (let i = 0; i < 256; i += 32) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 256);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(256, i);
    gCtx.stroke();
  }
  const metalGrate = track(configureColorTexture(new THREE.CanvasTexture(grateCanvas), 6, 6, aniso));

  // 8. Hazard Drum
  const drumCanvas = document.createElement('canvas');
  drumCanvas.width = 256;
  drumCanvas.height = 256;
  const dCtx = drumCanvas.getContext('2d')!;
  dCtx.fillStyle = '#dc2626';
  dCtx.fillRect(0, 0, 256, 256);
  dCtx.fillStyle = '#fbbf24';
  dCtx.fillRect(0, 96, 256, 64);
  dCtx.fillStyle = '#18181b';
  for (let x = -64; x < 320; x += 48) {
    dCtx.beginPath();
    dCtx.moveTo(x, 96);
    dCtx.lineTo(x + 24, 96);
    dCtx.lineTo(x + 48, 160);
    dCtx.lineTo(x + 24, 160);
    dCtx.closePath();
    dCtx.fill();
  }
  dCtx.fillStyle = 'rgba(0,0,0,0.35)';
  dCtx.fillRect(0, 68, 256, 8);
  dCtx.fillRect(0, 180, 256, 8);
  addNoise(dCtx, 256, 256, 0.08, 2);
  const hazardDrum = track(configureColorTexture(new THREE.CanvasTexture(drumCanvas), 1, 1, aniso));

  // 9. Gunmetal & Carbon & Stipple Grip
  const gmCanvas = document.createElement('canvas');
  gmCanvas.width = 256;
  gmCanvas.height = 256;
  const gmCtx = gmCanvas.getContext('2d')!;
  gmCtx.fillStyle = '#252a32';
  gmCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    gmCtx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    gmCtx.fillRect(0, y, 256, 1);
  }
  const gunmetal = track(configureColorTexture(new THREE.CanvasTexture(gmCanvas), 2, 2, aniso));

  const cfCanvas = document.createElement('canvas');
  cfCanvas.width = 128;
  cfCanvas.height = 128;
  const cfCtx = cfCanvas.getContext('2d')!;
  cfCtx.fillStyle = '#161a20';
  cfCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      cfCtx.fillStyle = (x + y) % 16 === 0 ? '#262c36' : '#101318';
      cfCtx.fillRect(x, y, 6, 6);
    }
  }
  const carbonFiber = track(configureColorTexture(new THREE.CanvasTexture(cfCanvas), 4, 4, aniso));

  const stCanvas = document.createElement('canvas');
  stCanvas.width = 128;
  stCanvas.height = 128;
  const stCtx = stCanvas.getContext('2d')!;
  stCtx.fillStyle = '#1d2128';
  stCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      stCtx.fillStyle = (x + y) % 8 === 0 ? '#2c323c' : '#111419';
      stCtx.fillRect(x, y, 2, 2);
    }
  }
  const stippleGrip = track(configureColorTexture(new THREE.CanvasTexture(stCanvas), 3, 3, aniso));

  // 10. Tactical MOLLE
  const molleCanvas = document.createElement('canvas');
  molleCanvas.width = 256;
  molleCanvas.height = 256;
  const mCtx = molleCanvas.getContext('2d')!;
  mCtx.fillStyle = '#313740';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 16; y < 256; y += 32) {
    mCtx.fillStyle = '#20252c';
    mCtx.fillRect(0, y, 256, 14);
    mCtx.fillStyle = '#474f5c';
    for (let x = 8; x < 256; x += 36) {
      mCtx.fillRect(x, y + 2, 2, 10);
    }
  }
  addNoise(mCtx, 256, 256, 0.06, 2);
  const tacticalMolle = track(configureColorTexture(new THREE.CanvasTexture(molleCanvas), 1, 1, aniso));

  // 11. Authentic Soldier Camouflage Uniforms (Woodland, Desert Multicam, Urban SpecOps)
  const makeSoldierCamo = (bg: string, patches: string[]) => {
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 256;
    const ctx = cvs.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = patches[i % patches.length];
      ctx.beginPath();
      const cx = Math.random() * 256;
      const cy = Math.random() * 256;
      ctx.ellipse(cx, cy, 10 + Math.random() * 24, 6 + Math.random() * 14, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    addNoise(ctx, 256, 256, 0.07, 2);
    return track(configureColorTexture(new THREE.CanvasTexture(cvs), 2, 2, aniso));
  };

  const soldierWoodland = makeSoldierCamo('#4a5a3a', ['#2f3c23', '#6b7752', '#3d2f22', '#22281c']);
  const soldierDesert = makeSoldierCamo('#b89b6e', ['#8e7049', '#d2bc93', '#6d5438', '#988869']);
  const soldierUrban = makeSoldierCamo('#3c434d', ['#232830', '#586270', '#181c22', '#4b5563']);

  // 12. House / Building Stucco & Brick Facade with Windows
  const makeBuildingWall = (wallColor: string, trimColor: string, brick: boolean) => {
    const cvs = document.createElement('canvas');
    cvs.width = 512;
    cvs.height = 512;
    const ctx = cvs.getContext('2d')!;
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, 0, 512, 512);
    if (brick) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let y = 0; y < 512; y += 20) {
        ctx.fillRect(0, y, 512, 2);
        const offset = (y / 20) % 2 === 0 ? 0 : 24;
        for (let x = offset; x < 512; x += 48) {
          ctx.fillRect(x, y, 2, 20);
        }
      }
    }
    addNoise(ctx, 512, 512, 0.07, 2);
    // Sunlit daytime reflective glass windows (2x2 grid)
    for (const wy of [80, 290]) {
      for (const wx of [75, 305]) {
        ctx.fillStyle = trimColor;
        ctx.fillRect(wx - 8, wy - 8, 146, 136);
        ctx.fillStyle = '#7db4d8';
        ctx.fillRect(wx, wy, 130, 120);
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 90, wy);
        ctx.lineTo(wx, wy + 80);
        ctx.closePath();
        ctx.fill();
        // Window mullions
        ctx.fillStyle = trimColor;
        ctx.fillRect(wx + 62, wy, 6, 120);
        ctx.fillRect(wx, wy + 57, 130, 6);
      }
    }
    return track(configureColorTexture(new THREE.CanvasTexture(cvs), 1, 1, aniso));
  };

  const buildingFacade = makeBuildingWall('#d6c6b2', '#3c3228', false);
  const buildingBrick = makeBuildingWall('#9c5945', '#282c34', true);

  // 13. Skyscraper Sunlit Curtain-Wall Windows
  const skyWinCanvas = document.createElement('canvas');
  skyWinCanvas.width = 256;
  skyWinCanvas.height = 512;
  const swCtx = skyWinCanvas.getContext('2d')!;
  swCtx.fillStyle = '#334d66';
  swCtx.fillRect(0, 0, 256, 512);
  for (let y = 12; y < 500; y += 22) {
    for (let x = 12; x < 244; x += 24) {
      const bright = Math.random() > 0.35;
      swCtx.fillStyle = bright ? '#93c5fd' : '#537ea8';
      swCtx.fillRect(x, y, 14, 12);
    }
  }
  const skyscraperWindows = track(configureColorTexture(new THREE.CanvasTexture(skyWinCanvas), 2, 3, aniso));

  // 13b. Lush Daytime Meadow Grass & Earth Path
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 512;
  grassCanvas.height = 512;
  const grCtx = grassCanvas.getContext('2d')!;
  grCtx.fillStyle = '#4d7c38';
  grCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    grCtx.fillStyle = i % 3 === 0 ? 'rgba(110, 162, 68, 0.25)' : i % 3 === 1 ? 'rgba(54, 98, 40, 0.28)' : 'rgba(136, 178, 82, 0.18)';
    grCtx.beginPath();
    grCtx.arc(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 26, 0, Math.PI * 2);
    grCtx.fill();
  }
  for (let i = 0; i < 900; i++) {
    grCtx.fillStyle = i % 2 === 0 ? '#6aa349' : '#3a622a';
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    grCtx.fillRect(gx, gy, 2, 6);
  }
  addNoise(grCtx, 512, 512, 0.05, 2);
  const grass = track(configureColorTexture(new THREE.CanvasTexture(grassCanvas), 18, 18, aniso));

  const dirtCanvas = document.createElement('canvas');
  dirtCanvas.width = 256;
  dirtCanvas.height = 256;
  const drCtx = dirtCanvas.getContext('2d')!;
  drCtx.fillStyle = '#8b7355';
  drCtx.fillRect(0, 0, 256, 256);
  addNoise(drCtx, 256, 256, 0.12, 2);
  const dirtPath = track(configureColorTexture(new THREE.CanvasTexture(dirtCanvas), 6, 6, aniso));

  // 14. Contact Shadow
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 128;
  csCanvas.height = 128;
  const csCtx = csCanvas.getContext('2d')!;
  const grad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(csCanvas));

  // 15. Weapon Camo Textures
  const makeCamoTex = (bg: string, colors: string[], style: 'matte' | 'digital' | 'brushed') => {
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 256;
    const ctx = cvs.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);
    if (style === 'digital') {
      for (let i = 0; i < 95; i++) {
        ctx.fillStyle = colors[i % colors.length];
        const w = (1 + Math.floor(Math.random() * 4)) * 12;
        const h = (1 + Math.floor(Math.random() * 3)) * 12;
        ctx.fillRect(Math.floor(Math.random() * 22) * 12, Math.floor(Math.random() * 22) * 12, w, h);
      }
    } else if (style === 'brushed') {
      for (let y = 0; y < 256; y += 2) {
        ctx.fillStyle = colors[y % colors.length];
        ctx.fillRect(0, y, 256, 1);
      }
    }
    addNoise(ctx, 256, 256, 0.05, 2);
    return track(configureColorTexture(new THREE.CanvasTexture(cvs), 2, 2, aniso));
  };

  const camoTextures: Record<CamoId, THREE.CanvasTexture> = {
    black: makeCamoTex('#1e2229', ['rgba(255,255,255,0.035)', 'rgba(0,0,0,0.07)'], 'brushed'),
    desert_tan: makeCamoTex('#b6976c', ['#9c7d53', '#cab087', '#735a3c'], 'digital'),
    olive_drab: makeCamoTex('#49573b', ['#344029', '#5d6c4d', '#252d1d'], 'digital'),
    urban_steel: makeCamoTex('#525b66', ['rgba(255,255,255,0.09)', 'rgba(15,20,28,0.14)'], 'brushed'),
    gold_prestige: makeCamoTex('#d4a63a', ['rgba(255,245,190,0.22)', 'rgba(130,90,10,0.18)'], 'brushed'),
  };

  return {
    concrete,
    asphalt,
    corrugatedBlue,
    corrugatedRust,
    corrugatedOlive,
    woodCrate,
    sandstone,
    sandbag,
    metalGrate,
    hazardDrum,
    gunmetal,
    carbonFiber,
    stippleGrip,
    tacticalMolle,
    soldierWoodland,
    soldierDesert,
    soldierUrban,
    buildingFacade,
    buildingBrick,
    skyscraperWindows,
    grass,
    dirtPath,
    contactShadow,
    camoTextures,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
