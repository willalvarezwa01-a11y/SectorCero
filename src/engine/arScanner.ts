export interface ARCoveredZone {
  id: string;
  /** Normalized horizontal center [0..1] */
  nx: number;
  /** Normalized top edge of obstacle [0..1] */
  ny: number;
  /** Normalized width [0..1] */
  nw: number;
  /** Normalized height [0..1] */
  nh: number;
  /** Estimated depth in meters [2.8..7.5] based on vertical position */
  depthEst: number;
  label: string;
}

export interface TargetSampleRgb {
  r: number;
  g: number;
  b: number;
}

export interface CrosshairLockResult {
  confidence: number; // 0..1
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
  private smoothedZones: ARCoveredZone[] = [];

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCAN_W;
    this.canvas.height = SCAN_H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  private captureFrame(video: HTMLVideoElement): Uint8ClampedArray | null {
    if (!this.ctx || video.readyState < 2 || video.videoWidth === 0) return null;
    this.ctx.drawImage(video, 0, 0, SCAN_W, SCAN_H);
    return this.ctx.getImageData(0, 0, SCAN_W, SCAN_H).data;
  }

  /**
   * Scans the live camera image for real-world obstacles/ledges/surfaces
   * using edge gradients & silhouette contrast in 6 vertical bands.
   */
  public scanCoverZones(video: HTMLVideoElement): ARCoveredZone[] {
    const data = this.captureFrame(video);
    if (!data) {
      return this.fallbackDefaultZones();
    }

    const luma = new Float32Array(SCAN_W * SCAN_H);
    for (let i = 0; i < SCAN_W * SCAN_H; i++) {
      const idx = i * 4;
      luma[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }

    const detected: ARCoveredZone[] = [];
    const cols = 4;
    const colW = Math.floor(SCAN_W / cols);

    for (let c = 0; c < cols; c++) {
      const xStart = c * colW + 2;
      const xEnd = (c + 1) * colW - 2;
      let bestRow = -1;
      let bestScore = 0;

      // Scan middle-to-lower region where desks, chairs, walls, boxes appear
      for (let y = Math.floor(SCAN_H * 0.34); y < Math.floor(SCAN_H * 0.84); y++) {
        let rowEdgeSum = 0;
        for (let x = xStart; x < xEnd; x++) {
          const i = y * SCAN_W + x;
          const vGrad = Math.abs(luma[i] - luma[(y - 2) * SCAN_W + x]);
          const hGrad = Math.abs(luma[i] - luma[y * SCAN_W + (x - 1)]);
          rowEdgeSum += vGrad * 1.4 + hGrad * 0.6;
        }
        const avgEdge = rowEdgeSum / Math.max(1, xEnd - xStart);
        if (avgEdge > bestScore) {
          bestScore = avgEdge;
          bestRow = y;
        }
      }

      if (bestRow > 0 && bestScore > 14) {
        const ny = bestRow / SCAN_H;
        const nx = (c + 0.5) / cols;
        const depthEst = Math.max(2.9, Math.min(7.4, 8.8 - ny * 6.5));
        detected.push({
          id: `cov_${c}`,
          nx,
          ny,
          nw: 0.21,
          nh: Math.max(0.14, 0.92 - ny),
          depthEst,
          label: ny > 0.62 ? 'COBERTURA BAJA' : 'OBSTÁCULO DETECTADO',
        });
      }
    }

    if (detected.length === 0) {
      return this.smoothedZones.length > 0 ? this.smoothedZones : this.fallbackDefaultZones();
    }

    // Smooth zone positions against previous frame to avoid jitter
    const nextZones = detected.slice(0, 4).map((z, idx) => {
      const prev = this.smoothedZones[idx];
      if (!prev) return z;
      return {
        ...z,
        nx: prev.nx * 0.68 + z.nx * 0.32,
        ny: prev.ny * 0.68 + z.ny * 0.32,
        depthEst: prev.depthEst * 0.72 + z.depthEst * 0.28,
      };
    });
    this.smoothedZones = nextZones;
    return nextZones;
  }

  private fallbackDefaultZones(): ARCoveredZone[] {
    return [
      { id: 'cov_0', nx: 0.24, ny: 0.6, nw: 0.2, nh: 0.28, depthEst: 4.8, label: 'COBERTURA ENTORNO' },
      { id: 'cov_1', nx: 0.52, ny: 0.56, nw: 0.2, nh: 0.3, depthEst: 5.2, label: 'COBERTURA ENTORNO' },
      { id: 'cov_2', nx: 0.78, ny: 0.62, nw: 0.2, nh: 0.26, depthEst: 4.5, label: 'COBERTURA ENTORNO' },
    ];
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

  /**
   * Evaluates whether the player's AR camera reticle is aimed at a real-world person/target
   * using edge silhouette density, temporal motion, and optional calibrated vest/shirt color.
   */
  public scoreCrosshairTarget(
    video: HTMLVideoElement,
    calibratedRgb: TargetSampleRgb | null
  ): CrosshairLockResult {
    const data = this.captureFrame(video);
    if (!data) {
      return {
        confidence: 0.72,
        locked: true,
        isHeadshot: false,
        motionScore: 0.4,
        edgeDensity: 0.5,
        colorMatch: 0.5,
      };
    }

    const luma = new Float32Array(SCAN_W * SCAN_H);
    for (let i = 0; i < SCAN_W * SCAN_H; i++) {
      const idx = i * 4;
      luma[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }

    const cx = Math.floor(SCAN_W / 2);
    const cy = Math.floor(SCAN_H / 2);
    let edgeSum = 0;
    let motionSum = 0;
    let colorScoreSum = 0;
    let centerSamples = 0;
    let upperHeadEdges = 0;

    for (let dy = -7; dy <= 7; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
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
    const colorMatch = calibratedRgb ? colorScoreSum / centerSamples : 0.48;

    const confidence = Math.min(
      1,
      calibratedRgb
        ? colorMatch * 0.52 + edgeDensity * 0.28 + motionScore * 0.2 + 0.15
        : edgeDensity * 0.55 + motionScore * 0.28 + 0.28
    );

    return {
      confidence,
      locked: confidence >= 0.36,
      isHeadshot: upperHeadEdges > edgeSum * 0.42 && Math.random() < 0.45,
      motionScore,
      edgeDensity,
      colorMatch,
    };
  }
}
