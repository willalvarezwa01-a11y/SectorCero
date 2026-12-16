export interface ARFloorEstimate {
  detected: boolean;
  /** Normalized screen Y where the playable floor plane sits (0=top, 1=bottom) */
  floorHorizonNy: number;
  /** Estimated floor depth & vertical offset in Three.js world space */
  floorWorldY: number;
  /** Visual optical-flow pan delta in normalized screen coords (-0.2..0.2) */
  panDeltaX: number;
  panDeltaY: number;
  confidence: number;
}

export interface ARObstacleFeature {
  id: string;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  depthEst: number;
}

export interface TargetSampleRgb {
  r: number;
  g: number;
  b: number;
}

export interface CrosshairLockResult {
  confidence: number;
  locked: boolean;
  isHeadshot: boolean;
  motionScore: number;
  edgeDensity: number;
  colorMatch: number;
}

const SCAN_W = 96;
const SCAN_H = 54;

export class ARCameraScanner {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private prevLuma: Float32Array | null = null;
  private smoothedFloorNy = 0.68;
  private smoothedWorldY = -1.42;
  private prevObstacles: ARObstacleFeature[] = [];

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCAN_W;
    this.canvas.height = SCAN_H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  private captureFrame(video: HTMLVideoElement): Uint8ClampedArray | null {
    if (!this.ctx || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    this.ctx.drawImage(video, 0, 0, SCAN_W, SCAN_H);
    return this.ctx.getImageData(0, 0, SCAN_W, SCAN_H).data;
  }

  private computeLuma(data: Uint8ClampedArray): Float32Array {
    const luma = new Float32Array(SCAN_W * SCAN_H);
    for (let i = 0; i < SCAN_W * SCAN_H; i++) {
      const idx = i * 4;
      luma[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }
    return luma;
  }

  /**
   * Estimates horizontal/vertical camera pan via optical flow, segments the real-world floor
   * bottom-up from the foreground ground patch, projects floorWorldY using camera pitch & FOV,
   * and locates high-contrast obstacles resting above the floor plane.
   */
  public analyzeEnvironment(
    video: HTMLVideoElement,
    cameraPitchRad = 0,
    fovDeg = 74
  ): {
    floor: ARFloorEstimate;
    obstacles: ARObstacleFeature[];
  } {
    const data = this.captureFrame(video);
    if (!data) {
      return {
        floor: {
          detected: false,
          floorHorizonNy: 0.68,
          floorWorldY: -1.42,
          panDeltaX: 0,
          panDeltaY: 0,
          confidence: 0,
        },
        obstacles: [],
      };
    }

    const luma = this.computeLuma(data);

    // 1. Estimate optical-flow camera pan (dx, dy in pixels)
    let bestDx = 0;
    let bestDy = 0;
    if (this.prevLuma) {
      let bestSad = Infinity;
      for (let dy = -4; dy <= 4; dy += 2) {
        for (let dx = -6; dx <= 6; dx += 2) {
          let sad = 0;
          let samples = 0;
          for (let y = 10; y < SCAN_H - 10; y += 4) {
            for (let x = 14; x < SCAN_W - 14; x += 5) {
              const cVal = luma[y * SCAN_W + x];
              const pVal = this.prevLuma[(y + dy) * SCAN_W + (x + dx)];
              sad += Math.abs(cVal - pVal);
              samples++;
            }
          }
          const avgSad = sad / Math.max(1, samples);
          if (avgSad < bestSad) {
            bestSad = avgSad;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
      if (bestSad > 26) {
        bestDx = 0;
        bestDy = 0;
      }
    }

    // 2. Sample foreground floor patch at bottom-center (y: 78%..92%, x: 24%..76%)
    let baseR = 0;
    let baseG = 0;
    let baseB = 0;
    let baseEdge = 0;
    let baseSamples = 0;
    const xStart = Math.floor(SCAN_W * 0.24);
    const xEnd = Math.floor(SCAN_W * 0.76);
    const fgYStart = Math.floor(SCAN_H * 0.78);
    const fgYEnd = Math.floor(SCAN_H * 0.92);

    for (let y = fgYStart; y <= fgYEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const i = y * SCAN_W + x;
        const p = i * 4;
        baseR += data[p];
        baseG += data[p + 1];
        baseB += data[p + 2];
        baseEdge += Math.abs(luma[i] - luma[i - 1]) + Math.abs(luma[i] - luma[(y - 1) * SCAN_W + x]);
        baseSamples++;
      }
    }
    baseR /= Math.max(1, baseSamples);
    baseG /= Math.max(1, baseSamples);
    baseB /= Math.max(1, baseSamples);
    baseEdge /= Math.max(1, baseSamples);

    // Compute camera brightness/color variance check (reject pitch-black / blocked lens)
    const floorLuma = 0.299 * baseR + 0.587 * baseG + 0.114 * baseB;
    const maxEdgeTol = Math.max(24, baseEdge * 2.4 + 14);

    // Walk upward from bottom foreground to locate where the continuous walkable floor ends
    const minRow = Math.floor(SCAN_H * 0.36);
    const maxRow = Math.floor(SCAN_H * 0.88);
    let horizonRow = maxRow;
    let streakBreaks = 0;
    let totalFloorRows = 0;

    for (let y = maxRow; y >= minRow; y--) {
      let matchingPx = 0;
      let checkedPx = 0;
      for (let x = Math.floor(SCAN_W * 0.18); x <= Math.floor(SCAN_W * 0.82); x += 2) {
        const i = y * SCAN_W + x;
        const p = i * 4;
        const dr = data[p] - baseR;
        const dg = data[p + 1] - baseG;
        const db = data[p + 2] - baseB;
        const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);
        const edge = Math.abs(luma[i] - luma[i - 1]) + Math.abs(luma[i] - luma[(y - 1) * SCAN_W + x]);
        if (colorDist < 54 && edge < maxEdgeTol) {
          matchingPx++;
        }
        checkedPx++;
      }
      const floorRatio = matchingPx / Math.max(1, checkedPx);
      if (floorRatio >= 0.45) {
        horizonRow = y;
        totalFloorRows++;
        streakBreaks = 0;
      } else {
        streakBreaks++;
        if (streakBreaks >= 3) {
          break;
        }
      }
    }

    const rawHorizonNy = Math.max(0.42, Math.min(0.86, horizonRow / SCAN_H));
    this.smoothedFloorNy = this.smoothedFloorNy * 0.85 + rawHorizonNy * 0.15;

    const floorSpan = Math.max(0, 0.9 - this.smoothedFloorNy);
    const confidence =
      floorLuma < 8
        ? 0.1
        : Math.min(1, Math.max(0.18, (totalFloorRows / (maxRow - minRow)) * 1.45));
    const detected = confidence >= 0.32 && floorSpan >= 0.05;

    // 3. Perspective-exact 3D floor height so soldier boots sit on the real floor
    // Anchor at the playable mid-floor point (not the far wall horizon!)
    const combatFloorNy = Math.min(0.87, this.smoothedFloorNy + Math.max(0.12, floorSpan * 0.46));
    const ndcY = 1 - 2 * combatFloorNy;
    const halfTan = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
    const rayCamAngle = Math.atan(ndcY * halfTan);
    const worldRayAngle = Math.max(-1.05, Math.min(-0.18, cameraPitchRad + rayCamAngle));
    const combatDepth = 3.8;
    const rawWorldY = Math.max(-1.85, Math.min(-0.92, combatDepth * Math.tan(worldRayAngle)));
    this.smoothedWorldY = this.smoothedWorldY * 0.86 + rawWorldY * 0.14;

    // 4. Find genuine high-contrast obstacles situated above/near the floor horizon
    const gridCols = 8;
    const gridRows = 4;
    const cellW = Math.floor(SCAN_W / gridCols);
    const yStartObs = Math.floor(SCAN_H * 0.22);
    const yEndObs = Math.max(yStartObs + 8, Math.floor(SCAN_H * Math.min(0.82, this.smoothedFloorNy + 0.06)));
    const cellH = Math.max(2, Math.floor((yEndObs - yStartObs) / gridRows));

    const candidates: { col: number; row: number; score: number }[] = [];
    for (let gr = 0; gr < gridRows; gr++) {
      for (let gc = 0; gc < gridCols; gc++) {
        let cellEnergy = 0;
        let count = 0;
        const x0 = gc * cellW + 1;
        const y0 = yStartObs + gr * cellH + 1;
        for (let y = y0; y < Math.min(SCAN_H - 2, y0 + cellH); y++) {
          for (let x = x0; x < Math.min(SCAN_W - 2, x0 + cellW); x++) {
            const i = y * SCAN_W + x;
            cellEnergy += Math.abs(luma[i] - luma[i - 1]) + Math.abs(luma[i] - luma[(y - 1) * SCAN_W + x]);
            count++;
          }
        }
        const avg = cellEnergy / Math.max(1, count);
        if (avg > Math.max(22, baseEdge * 1.7 + 10)) {
          candidates.push({ col: gc, row: gr, score: avg });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const obstacles: ARObstacleFeature[] = [];
    for (const c of candidates) {
      if (obstacles.length >= 3) break;
      const nx = (c.col + 0.5) / gridCols;
      const ny = (yStartObs + c.row * cellH) / SCAN_H;
      const tooClose = obstacles.some((o) => Math.abs(o.nx - nx) < 0.22);
      if (tooClose) continue;
      obstacles.push({
        id: `obs_${c.col}_${c.row}`,
        nx,
        ny,
        nw: 0.16,
        nh: Math.max(0.14, Math.min(0.3, this.smoothedFloorNy - ny + 0.08)),
        depthEst: Math.max(3.0, Math.min(5.8, 6.2 - ny * 3.6)),
      });
    }

    this.prevObstacles = obstacles.length > 0 ? obstacles : this.prevObstacles.slice(0, 2);
    this.prevLuma = luma;

    return {
      floor: {
        detected,
        floorHorizonNy: this.smoothedFloorNy,
        floorWorldY: this.smoothedWorldY,
        panDeltaX: bestDx / SCAN_W,
        panDeltaY: bestDy / SCAN_H,
        confidence,
      },
      obstacles,
    };
  }

  public sampleCenterRgb(video: HTMLVideoElement): TargetSampleRgb | null {
    const data = this.captureFrame(video);
    if (!data) return null;
    const cx = Math.floor(SCAN_W / 2);
    const cy = Math.floor(SCAN_H / 2);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const idx = ((cy + dy) * SCAN_W + (cx + dx)) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
    }
    return {
      r: Math.round(r / count),
      g: Math.round(g / count),
      b: Math.round(b / count),
    };
  }

  public scoreCrosshairTarget(
    video: HTMLVideoElement,
    calibratedRgb: TargetSampleRgb | null
  ): CrosshairLockResult {
    const data = this.captureFrame(video);
    if (!data) {
      return {
        confidence: 0,
        locked: false,
        isHeadshot: false,
        motionScore: 0,
        edgeDensity: 0,
        colorMatch: 0,
      };
    }

    const luma = this.computeLuma(data);
    const cx = Math.floor(SCAN_W / 2);
    const cy = Math.floor(SCAN_H / 2);
    let edgeSum = 0;
    let motionSum = 0;
    let colorScoreSum = 0;
    let centerSamples = 0;
    let upperHeadEdges = 0;

    for (let dy = -8; dy <= 8; dy++) {
      for (let dx = -7; dx <= 7; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const i = y * SCAN_W + x;
        const gx = Math.abs(luma[i] - luma[i - 1]);
        const gy = Math.abs(luma[i] - luma[(y - 1) * SCAN_W + x]);
        edgeSum += gx + gy;
        if (dy < -2) upperHeadEdges += gx + gy;

        if (this.prevLuma) {
          motionSum += Math.abs(luma[i] - this.prevLuma[i]);
        }
        if (calibratedRgb) {
          const pIdx = i * 4;
          const dr = data[pIdx] - calibratedRgb.r;
          const dg = data[pIdx + 1] - calibratedRgb.g;
          const db = data[pIdx + 2] - calibratedRgb.b;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          colorScoreSum += Math.max(0, 1 - dist / 135);
        }
        centerSamples++;
      }
    }

    this.prevLuma = luma;

    const edgeDensity = Math.min(1, edgeSum / (centerSamples * 24));
    const motionScore = Math.min(1, motionSum / (centerSamples * 14));
    const colorMatch = calibratedRgb ? colorScoreSum / centerSamples : 0.45;

    const confidence = Math.min(
      1,
      calibratedRgb
        ? colorMatch * 0.54 + edgeDensity * 0.26 + motionScore * 0.2 + 0.12
        : edgeDensity * 0.55 + motionScore * 0.3 + 0.2
    );

    return {
      confidence,
      locked: confidence >= 0.38,
      isHeadshot: upperHeadEdges > edgeSum * 0.42 && Math.random() < 0.45,
      motionScore,
      edgeDensity,
      colorMatch,
    };
  }
}
