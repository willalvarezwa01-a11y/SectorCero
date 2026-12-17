import { WeaponId } from '../types/game';

class TacticalAudioSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const len = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playGunshot(weaponId: WeaponId, suppressed: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // 1. Punchy low-end body thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = weaponId === 'scar_h' || weaponId === 'benelli_m4' ? 'sawtooth' : 'triangle';

    let startFreq = 165;
    let endFreq = 42;
    let duration = 0.14;
    let noiseVol = 0.48;
    let filterFreq = 2600;

    if (weaponId === 'glock19') {
      startFreq = 220;
      endFreq = 58;
      duration = 0.11;
      noiseVol = 0.36;
      filterFreq = 3200;
    } else if (weaponId === 'mp5a3') {
      startFreq = 195;
      endFreq = 52;
      duration = 0.095;
      noiseVol = 0.34;
      filterFreq = 2800;
    } else if (weaponId === 'kriss_vector') {
      startFreq = 240;
      endFreq = 64;
      duration = 0.08;
      noiseVol = 0.32;
      filterFreq = 3600;
    } else if (weaponId === 'm4a1') {
      startFreq = 170;
      endFreq = 45;
      duration = 0.13;
      noiseVol = 0.5;
      filterFreq = 3400;
    } else if (weaponId === 'ak47') {
      startFreq = 152;
      endFreq = 38;
      duration = 0.16;
      noiseVol = 0.58;
      filterFreq = 2500;
    } else if (weaponId === 'benelli_m4') {
      startFreq = 135;
      endFreq = 28;
      duration = 0.24;
      noiseVol = 0.72;
      filterFreq = 2100;
    } else if (weaponId === 'scar_h') {
      startFreq = 145;
      endFreq = 34;
      duration = 0.18;
      noiseVol = 0.62;
      filterFreq = 2700;
    } else if (weaponId === 'm24_sws') {
      startFreq = 115;
      endFreq = 24;
      duration = 0.3;
      noiseVol = 0.78;
      filterFreq = 2900;
    } else if (weaponId === 'm249_saw') {
      startFreq = 160;
      endFreq = 40;
      duration = 0.14;
      noiseVol = 0.54;
      filterFreq = 3100;
    } else if (weaponId === 'p90') {
      startFreq = 215;
      endFreq = 58;
      duration = 0.085;
      noiseVol = 0.35;
      filterFreq = 3700;
    } else if (weaponId === 'fn_fal') {
      startFreq = 140;
      endFreq = 32;
      duration = 0.19;
      noiseVol = 0.64;
      filterFreq = 2500;
    } else if (weaponId === 'spas12') {
      startFreq = 128;
      endFreq = 26;
      duration = 0.25;
      noiseVol = 0.76;
      filterFreq = 1950;
    } else if (weaponId === 'vss_vintorez') {
      startFreq = 185;
      endFreq = 48;
      duration = 0.095;
      noiseVol = 0.18;
      filterFreq = 980;
    } else if (weaponId === 'barrett_m82') {
      startFreq = 92;
      endFreq = 20;
      duration = 0.38;
      noiseVol = 0.88;
      filterFreq = 2300;
    } else if (weaponId === 'rpg7') {
      startFreq = 98;
      endFreq = 32;
      duration = 0.38;
      noiseVol = 0.85;
      filterFreq = 1450;
    }

    if (suppressed) {
      startFreq *= 1.15;
      duration *= 0.65;
      noiseVol *= 0.38;
      filterFreq = 1050;
    }

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.7);
    oscGain.gain.setValueAtTime(suppressed ? 0.22 : 0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);

    // 2. Crack / Gas noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = suppressed ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = suppressed ? 1.2 : 0.7;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(noiseVol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 1.15);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration * 1.2);
  }

  public playHitmarker(headshot: boolean, kill: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';

    if (headshot) {
      // Crisp metallic helmet ping
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(2240, now + 0.045);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      osc.frequency.setValueAtTime(kill ? 720 : 540, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  }

  public playHitConfirm(headshot: boolean, kill = false) {
    this.playHitmarker(headshot, kill);
  }

  public playReloadStart() {
    this.playReload();
  }

  public playReloadEnd() {
    this.playSectorClear();
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const click = (offset: number, freq: number, dur = 0.05) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, now + offset + dur);
      gain.gain.setValueAtTime(0.09, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur);
    };

    click(0.02, 520, 0.045); // Mag release
    click(0.45, 360, 0.06); // Mag insert
    click(0.85, 780, 0.05); // Bolt rack
  }

  public playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.65);
    subGain.gain.setValueAtTime(0.6, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.72);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.8);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.65, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.88);
  }

  public playPlayerHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.14);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playFootstep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    noise.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.09);
  }

  public playSectorClear() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.12, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.26);
    });
  }

  public playBossAlert() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t0 = now + i * 0.24;
      osc.frequency.setValueAtTime(190, t0);
      osc.frequency.linearRampToValueAtTime(110, t0 + 0.2);
      gain.gain.setValueAtTime(0.18, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.21);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.22);
    }
  }

  public playSkillSound() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.22);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playDestruction(kind: 'wood' | 'concrete' | 'sandbag' | 'metal' | 'glass' | 'vehicle') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = kind === 'glass' ? 'highpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      kind === 'glass'
        ? 2800
        : kind === 'wood'
        ? 680
        : kind === 'metal' || kind === 'vehicle'
        ? 1400
        : kind === 'sandbag'
        ? 310
        : 420,
      now
    );
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(kind === 'concrete' || kind === 'vehicle' ? 0.45 : 0.34, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.34);
  }

  public playGrenadeBounce() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playKillStreak() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.13, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.25);
    });
  }

  public playJumpPad() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.26);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playTankCannon() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(84, now);
    sub.frequency.exponentialRampToValueAtTime(20, now + 0.55);
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.6);

    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.45);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.68, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.52);
  }

  public playHeliRotorPulse() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(145, now);
    lp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.095);
  }

  public playVehicleEngineTick(kind: 'tank' | 'heli' | 'jeep', speedRatio: number) {
    if (kind === 'heli') {
      this.playHeliRotorPulse();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kind === 'tank' ? 'sawtooth' : 'triangle';
    const baseF = kind === 'tank' ? 42 + speedRatio * 26 : 62 + speedRatio * 54;
    osc.frequency.setValueAtTime(baseF, now);
    g.gain.setValueAtTime(kind === 'tank' ? 0.075 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playThunder() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 1.15);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.02, now);
    ng.gain.linearRampToValueAtTime(0.45, now + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.18);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    n.start(now);
    n.stop(now + 1.2);
  }

  public playRainTick() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.032, now);
    g.gain.exponentialRampToValueAtTime(0.002, now + 0.35);
    n.connect(hp);
    hp.connect(g);
    g.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.36);
  }

  public playGearEquip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [390, 585].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.14, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.14);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.15);
    });
  }

  public playAmmoPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [680, 920].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.08, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.07);
    });
  }

  public playCoverSnap() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    n.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.12);
  }

  public playEmptyClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(450, now + 0.025);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  // Procedural Tactical Soundtrack Sequencer
  private musicTimer: number | null = null;
  private musicEnabled = true;
  private musicStep = 0;

  public setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (!enabled) this.stopMusic();
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public startMusic(mode: 'menu' | 'combat' = 'combat') {
    this.stopMusic();
    if (this.muted || !this.musicEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const stepMs = mode === 'combat' ? 240 : 420;
    const bassPattern =
      mode === 'combat'
        ? [55, 55, 65.41, 55, 73.42, 55, 82.41, 65.41]
        : [55, 0, 65.41, 0, 49, 0, 61.74, 0];
    const leadPattern =
      mode === 'combat'
        ? [220, 0, 261.63, 329.63, 0, 293.66, 261.63, 196]
        : [220, 0, 0, 329.63, 0, 0, 261.63, 0];

    this.musicStep = 0;
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled) return;
      const c = this.ensureContext();
      if (!c) return;
      const now = c.currentTime;
      const idx = this.musicStep % bassPattern.length;
      const bassHz = bassPattern[idx];
      const leadHz = leadPattern[idx];

      if (bassHz > 0) {
        const osc = c.createOscillator();
        const lp = c.createBiquadFilter();
        const g = c.createGain();
        osc.type = mode === 'combat' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(bassHz, now);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(mode === 'combat' ? 260 : 180, now);
        g.gain.setValueAtTime(mode === 'combat' ? 0.055 : 0.04, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + stepMs * 0.0009);
        osc.connect(lp);
        lp.connect(g);
        g.connect(c.destination);
        osc.start(now);
        osc.stop(now + stepMs * 0.00095);
      }

      if (leadHz > 0) {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(leadHz, now);
        g.gain.setValueAtTime(mode === 'combat' ? 0.025 : 0.018, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + stepMs * 0.0012);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(now);
        osc.stop(now + stepMs * 0.0013);
      }

      if (mode === 'combat' && idx % 2 === 0 && this.noiseBuffer) {
        const n = c.createBufferSource();
        n.buffer = this.noiseBuffer;
        const hp = c.createBiquadFilter();
        hp.type = idx % 4 === 0 ? 'lowpass' : 'highpass';
        hp.frequency.setValueAtTime(idx % 4 === 0 ? 180 : 3200, now);
        const ng = c.createGain();
        ng.gain.setValueAtTime(idx % 4 === 0 ? 0.045 : 0.022, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        n.connect(hp);
        hp.connect(ng);
        ng.connect(c.destination);
        n.start(now);
        n.stop(now + 0.085);
      }

      this.musicStep += 1;
    }, stepMs);
  }

  public stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audioSynth = new TacticalAudioSynth();
