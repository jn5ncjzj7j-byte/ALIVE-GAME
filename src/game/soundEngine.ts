import { WeatherType } from '../shared/survivalTypes';

type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

function getDayPhase(worldTime: number): DayPhase {
  const h = ((worldTime % 24) + 24) % 24;
  if (h >= 5.0 && h < 8.5) return 'dawn';
  if (h >= 8.5 && h < 17.0) return 'day';
  if (h >= 17.0 && h < 20.0) return 'dusk';
  return 'night';
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class SurvivalSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private nightChorusGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private started = false;
  private active = false;

  // Dynamic ambient randomized event timers (seconds)
  private birdCooldown = 1.8;
  private insectCooldown = 1.4;
  private rainforestCooldown = 2.6;
  private thunderCooldown = 9.0;
  private lastBedUpdate = 0;

  init(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45;
    this.masterGain.connect(this.ctx.destination);

    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = this.active ? 1.0 : 0.0;
    this.ambientBus.connect(this.masterGain);

    // Pre-generate 2.5-second pink/brown noise buffer for continuous beds & gusts/thunder
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * 2.5);
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.12;
    }
    this.noiseBuffer = noiseBuffer;

    // 1. Canopy Wind / Leaf Rustle Bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 410;
    this.windFilter.Q.value = 0.65;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.12;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambientBus);
    windSrc.start();

    // 2. Tropical Rain Bed
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1050;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.ambientBus);
    rainSrc.start();

    // 3. Soft Nocturnal Rainforest Insect Air Bed (high-band hiss bed for dusk/night warmth)
    const chorusSrc = this.ctx.createBufferSource();
    chorusSrc.buffer = noiseBuffer;
    chorusSrc.loop = true;
    const chorusFilter = this.ctx.createBiquadFilter();
    chorusFilter.type = 'bandpass';
    chorusFilter.frequency.value = 3950;
    chorusFilter.Q.value = 2.4;
    this.nightChorusGain = this.ctx.createGain();
    this.nightChorusGain.gain.value = 0.0;
    chorusSrc.connect(chorusFilter).connect(this.nightChorusGain).connect(this.ambientBus);
    chorusSrc.start();

    this.started = true;
  }

  setActive(active: boolean): void {
    this.active = active;
    if (this.ambientBus && this.ctx) {
      this.ambientBus.gain.setTargetAtTime(active ? 1.0 : 0.0, this.ctx.currentTime, 0.35);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.08);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateAtmosphere(weather: WeatherType, isNight: boolean): void {
    if (!this.ctx || !this.rainGain || !this.windGain) return;
    const now = this.ctx.currentTime;
    const targetRain = weather === 'rain' ? 0.38 : weather === 'overcast' ? 0.045 : 0.0;
    const targetWind = weather === 'rain' ? 0.26 : weather === 'overcast' ? 0.17 : isNight ? 0.1 : 0.14;
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.6);
    this.windGain.gain.setTargetAtTime(targetWind, now, 0.6);
  }

  /**
   * Drives continuous ambient beds and randomized bird, insect, and rainforest
   * sound effects in response to current worldTime (0..24) and weather.
   */
  updateAmbient(dt: number, worldTime: number, weather: WeatherType, playing: boolean): void {
    if (playing !== this.active) {
      this.setActive(playing);
    }
    if (!this.ctx || !this.ambientBus || !this.rainGain || !this.windGain || !this.nightChorusGain) {
      return;
    }

    const phase = getDayPhase(worldTime);
    const now = this.ctx.currentTime;

    // Throttle smooth GainNode/BiquadFilter target updates to ~4Hz
    if (now - this.lastBedUpdate > 0.25) {
      this.lastBedUpdate = now;

      const targetRain = weather === 'rain' ? 0.38 : weather === 'overcast' ? 0.045 : 0.0;
      const targetWind =
        weather === 'rain'
          ? 0.26
          : weather === 'overcast'
            ? 0.18
            : phase === 'night'
              ? 0.095
              : phase === 'dawn' || phase === 'dusk'
                ? 0.125
                : 0.145;

      const windCenterFreq =
        weather === 'rain' ? 540 : phase === 'night' ? 340 : 420;

      const chorusBase =
        phase === 'night'
          ? 0.052
          : phase === 'dusk'
            ? 0.036
            : phase === 'dawn'
              ? 0.018
              : 0.005;
      const targetChorus = weather === 'rain' ? chorusBase * 0.35 : chorusBase;

      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.6);
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.6);
      this.nightChorusGain.gain.setTargetAtTime(targetChorus, now, 0.7);
      if (this.windFilter) {
        this.windFilter.frequency.setTargetAtTime(windCenterFreq, now, 0.8);
      }
    }

    if (!playing || this.muted || this.ctx.state !== 'running') {
      return;
    }

    // 1. Randomized Bird & Nocturnal Avian Events
    this.birdCooldown -= dt;
    if (this.birdCooldown <= 0) {
      if (phase === 'dawn') {
        this.birdCooldown = weather === 'rain' ? randRange(5.0, 9.0) : randRange(1.4, 3.4);
      } else if (phase === 'day') {
        this.birdCooldown = weather === 'rain' ? randRange(6.5, 11.5) : randRange(2.4, 5.2);
      } else if (phase === 'dusk') {
        this.birdCooldown = weather === 'rain' ? randRange(6.0, 10.5) : randRange(2.8, 5.8);
      } else {
        // Night: rare owl/nightjar calls, silent during storms
        this.birdCooldown = weather === 'rain' ? randRange(12.0, 18.0) : randRange(7.5, 14.5);
      }

      this.triggerBirdEvent(phase, weather);
    }

    // 2. Randomized Insect Events (cicadas by day, crickets & katydids at dusk/night)
    this.insectCooldown -= dt;
    if (this.insectCooldown <= 0) {
      if (phase === 'night' || phase === 'dusk') {
        this.insectCooldown = weather === 'rain' ? randRange(3.2, 6.2) : randRange(1.1, 2.7);
      } else if (phase === 'dawn') {
        this.insectCooldown = weather === 'rain' ? randRange(4.8, 8.5) : randRange(2.6, 5.2);
      } else {
        this.insectCooldown = weather === 'rain' ? randRange(6.0, 10.0) : randRange(3.0, 6.4);
      }

      this.triggerInsectEvent(phase, weather);
    }

    // 3. Randomized Rainforest Wind Gusts, Canopy Drips & Distant Fauna
    this.rainforestCooldown -= dt;
    if (this.rainforestCooldown <= 0) {
      this.rainforestCooldown =
        weather === 'rain'
          ? randRange(1.1, 2.6)
          : weather === 'overcast'
            ? randRange(2.5, 5.0)
            : randRange(3.4, 6.8);

      this.triggerRainforestEvent(phase, weather);
    }

    // 4. Distant Tropical Thunder during Rainstorms
    if (weather === 'rain') {
      this.thunderCooldown -= dt;
      if (this.thunderCooldown <= 0) {
        this.thunderCooldown = randRange(12.0, 24.0);
        this.playDistantThunder();
      }
    }
  }

  private connectAmbientNode(node: AudioNode, pan: number): void {
    if (!this.ctx || !this.ambientBus) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      node.connect(panner).connect(this.ambientBus);
    } else {
      node.connect(this.ambientBus);
    }
  }

  private triggerBirdEvent(phase: DayPhase, weather: WeatherType): void {
    if (weather === 'rain' && Math.random() > 0.4) return;
    const pan = randRange(-0.75, 0.75);

    if (phase === 'night') {
      if (weather === 'clear' || weather === 'overcast') {
        this.playNightOwl(pan);
      }
      return;
    }

    const roll = Math.random();
    if (roll < 0.45) {
      this.playSongbirdPhrase(pan, weather === 'rain' ? 0.65 : 1.0);
    } else if (roll < 0.78) {
      this.playWarblerTrill(pan, weather === 'rain' ? 0.65 : 1.0);
    } else {
      this.playMacawCall(pan, weather === 'rain' ? 0.6 : 1.0);
    }
  }

  private triggerInsectEvent(phase: DayPhase, weather: WeatherType): void {
    if (weather === 'rain' && Math.random() > 0.45) return;
    const pan = randRange(-0.78, 0.78);

    if (phase === 'day' || (phase === 'dawn' && Math.random() < 0.35)) {
      // Daytime tropical cicada buzz or gentle bush katydid
      if (Math.random() < 0.68) {
        this.playCicadaBuzz(pan, weather === 'overcast' ? 0.7 : 1.0);
      } else {
        this.playKatydidClicks(pan, 0.7);
      }
      return;
    }

    // Dusk & Night: rich cricket chirps and katydid calls
    if (Math.random() < 0.68) {
      this.playCricketChirpBurst(pan, phase === 'night' ? 1.0 : 0.82);
    } else {
      this.playKatydidClicks(pan, phase === 'night' ? 1.0 : 0.8);
    }
  }

  private triggerRainforestEvent(phase: DayPhase, weather: WeatherType): void {
    const pan = randRange(-0.7, 0.7);
    const roll = Math.random();

    if (weather === 'rain') {
      if (roll < 0.72) {
        this.playCanopyDrip(pan, 1.0);
      } else {
        this.playLeafRustleGust(pan, 1.15);
      }
      return;
    }

    if (weather === 'overcast' || phase === 'dawn') {
      if (roll < 0.42) {
        this.playCanopyDrip(pan, 0.65);
      } else if (roll < 0.86) {
        this.playLeafRustleGust(pan, 0.85);
      } else {
        this.playDistantHowler(pan);
      }
      return;
    }

    if (roll < 0.82) {
      this.playLeafRustleGust(pan, phase === 'night' ? 0.65 : 0.85);
    } else if (phase === 'dusk' || phase === 'night') {
      this.playFrogCroak(pan);
    } else {
      this.playDistantHowler(pan);
    }
  }

  private playSongbirdPhrase(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 3);
    const baseFreq = randRange(1550, 2550);

    for (let i = 0; i < notes; i++) {
      const start = now + i * randRange(0.11, 0.16);
      const dur = randRange(0.12, 0.19);
      const freq = baseFreq * randRange(0.92, 1.18);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * randRange(1.15, 1.35), start + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(freq * randRange(0.82, 0.96), start + dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.038 * scaleVol, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  private playWarblerTrill(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = randRange(0.28, 0.42);
    const baseFreq = randRange(2150, 3150);

    const carrier = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(baseFreq, now);
    carrier.frequency.exponentialRampToValueAtTime(baseFreq * 1.14, now + dur * 0.6);
    carrier.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, now + dur);

    lfo.type = 'sine';
    lfo.frequency.value = randRange(22, 34);
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(carrier.frequency);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.03 * scaleVol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    carrier.connect(gain);
    this.connectAmbientNode(gain, pan);
    carrier.start(now);
    lfo.start(now);
    carrier.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  private playMacawCall(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const calls = Math.random() < 0.5 ? 2 : 1;

    for (let i = 0; i < calls; i++) {
      const start = now + i * 0.24;
      const dur = 0.18;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      const base = randRange(680, 960);
      osc.frequency.setValueAtTime(base, start);
      osc.frequency.exponentialRampToValueAtTime(base * 1.24, start + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.72, start + dur);

      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 2.6;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.028 * scaleVol, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(filter).connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  private playNightOwl(pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = randRange(330, 440);
    const notes = [
      { delay: 0, dur: 0.26, mul: 1.0 },
      { delay: 0.38, dur: 0.42, mul: 0.88 },
    ];

    for (const n of notes) {
      const start = now + n.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * n.mul, start);
      osc.frequency.exponentialRampToValueAtTime(base * n.mul * 0.91, start + n.dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.032, start + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    }
  }

  private playCricketChirpBurst(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const pulses = 3 + Math.floor(Math.random() * 4);
    const baseFreq = randRange(3850, 4650);

    for (let i = 0; i < pulses; i++) {
      const start = now + i * 0.044;
      const dur = 0.026;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.linearRampToValueAtTime(baseFreq * 1.03, start + dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.022 * scaleVol, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + dur + 0.01);
    }
  }

  private playKatydidClicks(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const clicks = 2 + Math.floor(Math.random() * 2);
    const freq = randRange(3100, 3900);

    for (let i = 0; i < clicks; i++) {
      const start = now + i * 0.13;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 0.032);

      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 3.5;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.026 * scaleVol, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.036);

      osc.connect(filter).connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + 0.045);
    }
  }

  private playCicadaBuzz(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = randRange(0.95, 1.65);
    const freq = randRange(2750, 3450);

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    lfo.type = 'sine';
    lfo.frequency.value = randRange(16, 24);
    lfoGain.gain.value = 0.009 * scaleVol;

    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 4.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.016 * scaleVol, now + dur * 0.3);
    gain.gain.linearRampToValueAtTime(0.014 * scaleVol, now + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(filter).connect(gain);
    this.connectAmbientNode(gain, pan);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);
  }

  private playLeafRustleGust(pan: number, scaleVol: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = randRange(1.3, 2.2);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(randRange(680, 960), now + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(310, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095 * scaleVol, now + dur * 0.38);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter).connect(gain);
    this.connectAmbientNode(gain, pan);
    src.start(now, Math.random() * 1.2);
    src.stop(now + dur + 0.03);
  }

  private playCanopyDrip(pan: number, scaleVol: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const drops = 1 + Math.floor(Math.random() * 3);

    for (let i = 0; i < drops; i++) {
      const start = now + i * randRange(0.08, 0.22);
      const f0 = randRange(620, 1250);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.9, start + 0.045);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.025 * scaleVol, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);

      osc.connect(gain);
      this.connectAmbientNode(gain, pan + randRange(-0.2, 0.2));
      osc.start(start);
      osc.stop(start + 0.065);
    }
  }

  private playFrogCroak(pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = randRange(190, 280);

    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, start);
      osc.frequency.exponentialRampToValueAtTime(base * 1.35, start + 0.07);

      filter.type = 'lowpass';
      filter.frequency.value = 650;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.022, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);

      osc.connect(filter).connect(gain);
      this.connectAmbientNode(gain, pan);
      osc.start(start);
      osc.stop(start + 0.1);
    }
  }

  private playDistantHowler(pan: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = randRange(1.2, 1.8);
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const base = randRange(115, 155);
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 1.22, now + dur * 0.35);
    osc.frequency.exponentialRampToValueAtTime(base * 0.78, now + dur);

    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 2.8;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.028, now + dur * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter).connect(gain);
    this.connectAmbientNode(gain, pan);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  private playDistantThunder(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = randRange(2.2, 3.4);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter).connect(gain);
    this.connectAmbientNode(gain, randRange(-0.55, 0.55));
    src.start(now, Math.random());
    src.stop(now + dur + 0.05);
  }

  playChop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playRockHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playRustle(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playSwing(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.12);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playSplash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playCraft(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [520, 680].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.22, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.12);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.13);
    });
  }

  playHurt(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  dispose(): void {
    this.active = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.started = false;
  }
}
