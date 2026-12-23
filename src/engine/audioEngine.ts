import type { AmbientSoundKind } from "../types";
import { clamp } from "./noise";

/**
 * Pure procedural Web Audio engine with stereo panning and per-scene ambience.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;

  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientLfo: OscillatorNode | null = null;
  private ambientKind: AmbientSoundKind = "ocean";

  private enabled = false;
  private ambienceEnabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      // White noise buffer (1.5s)
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Soft pink-ish noise buffer (4s) for ocean / breeze ambience
      const pLen = Math.floor(this.ctx.sampleRate * 4.0);
      this.pinkBuffer = this.ctx.createBuffer(1, pLen, this.ctx.sampleRate);
      const pd = this.pinkBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < pLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createPanner(ac: AudioContext, xNorm: number): AudioNode {
    if (typeof ac.createStereoPanner === "function") {
      const panner = ac.createStereoPanner();
      panner.pan.value = clamp(xNorm * 2 - 1, -0.82, 0.82);
      panner.connect(this.masterGain ?? ac.destination);
      return panner;
    }
    return this.masterGain ?? ac.destination;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      const ac = this.ensureContext();
      if (ac && this.masterGain) {
        const now = ac.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0.85, now + 0.08);
      }
      this.updateAmbienceState();
    } else {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0.001, now + 0.1);
      }
      this.stopAmbience();
    }
  }

  setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    this.updateAmbienceState();
  }

  setAmbientKind(kind: AmbientSoundKind): void {
    if (this.ambientKind === kind) return;
    this.ambientKind = kind;
    if (this.enabled && this.ambienceEnabled) {
      this.stopAmbience();
      this.startAmbience();
    }
  }

  private updateAmbienceState(): void {
    if (this.enabled && this.ambienceEnabled) {
      this.startAmbience();
    } else {
      this.stopAmbience();
    }
  }

  private startAmbience(): void {
    if (this.ambientSource) return;
    const ac = this.ensureContext();
    if (!ac || !this.pinkBuffer || !this.masterGain) return;

    const src = ac.createBufferSource();
    src.buffer = this.pinkBuffer;
    src.loop = true;

    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    const lfo = ac.createOscillator();
    const lfoDepth = ac.createGain();

    if (this.ambientKind === "ocean") {
      filter.type = "lowpass";
      filter.frequency.value = 360;
      lfo.frequency.value = 0.13; // slow wave roll
      lfoDepth.gain.value = 180;
      gain.gain.value = 0.0;
      gain.gain.linearRampToValueAtTime(0.14, ac.currentTime + 1.2);
    } else if (this.ambientKind === "lake") {
      filter.type = "bandpass";
      filter.frequency.value = 480;
      filter.Q.value = 0.7;
      lfo.frequency.value = 0.09;
      lfoDepth.gain.value = 120;
      gain.gain.value = 0.0;
      gain.gain.linearRampToValueAtTime(0.08, ac.currentTime + 1.2);
    } else {
      // river / harbor soft urban hum + gentle water
      filter.type = "lowpass";
      filter.frequency.value = 260;
      lfo.frequency.value = 0.16;
      lfoDepth.gain.value = 70;
      gain.gain.value = 0.0;
      gain.gain.linearRampToValueAtTime(0.09, ac.currentTime + 1.2);
    }

    lfo.connect(lfoDepth);
    lfoDepth.connect(filter.frequency);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    lfo.start();
    src.start();

    this.ambientSource = src;
    this.ambientGain = gain;
    this.ambientLfo = lfo;
  }

  private stopAmbience(): void {
    if (!this.ambientSource || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ambientSource;
    const lfo = this.ambientLfo;
    const gain = this.ambientGain;

    this.ambientSource = null;
    this.ambientLfo = null;
    this.ambientGain = null;

    if (gain) {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      } catch {
        // Ignore
      }
    }
    window.setTimeout(() => {
      try {
        src.stop();
        lfo?.stop();
      } catch {
        // Ignore
      }
    }, 420);
  }

  playLaunch(xNorm = 0.5): void {
    if (!this.enabled) return;
    const ac = this.ensureContext();
    if (!ac || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const out = this.createPanner(ac, xNorm);

    // Mortar thump
    const thump = ac.createOscillator();
    thump.type = "triangle";
    thump.frequency.setValueAtTime(92, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    const tg = ac.createGain();
    tg.gain.setValueAtTime(0.08, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(tg);
    tg.connect(out);
    thump.start(now);
    thump.stop(now + 0.18);

    // Rising whistle / whoosh
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(1750, now + 0.34);
    bp.Q.value = 2.6;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + 0.44);
  }

  playBurst(xNorm = 0.5, intensity = 0.8): void {
    if (!this.enabled) return;
    const ac = this.ensureContext();
    if (!ac || !this.noiseBuffer) return;
    const now = ac.currentTime + 0.04; // subtle acoustic delay feel
    const out = this.createPanner(ac, xNorm);

    // Sub-bass boom
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(102 + intensity * 18, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.52);

    const oscGain = ac.createGain();
    oscGain.gain.setValueAtTime(0.18 * intensity + 0.06, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.62);

    // Crisp transient crack
    const crack = ac.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1400;
    bp.Q.value = 0.8;
    const cg = ac.createGain();
    cg.gain.setValueAtTime(0.14 * intensity, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    crack.connect(bp);
    bp.connect(cg);
    cg.connect(out);
    crack.start(now);
    crack.stop(now + 0.16);

    // Rolling rumble reverb
    const rumble = ac.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(760, now);
    lp.frequency.exponentialRampToValueAtTime(115, now + 0.92);

    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.20 * intensity, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.98);

    rumble.connect(lp);
    lp.connect(ng);
    ng.connect(out);
    rumble.start(now);
    rumble.stop(now + 1.02);
  }

  playCrackle(xNorm = 0.5): void {
    if (!this.enabled) return;
    const ac = this.ensureContext();
    if (!ac || !this.noiseBuffer) return;
    const now = ac.currentTime;
    const out = this.createPanner(ac, xNorm);

    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.042 + Math.random() * 0.032;
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2300 + Math.random() * 900;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.042, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
      src.connect(hp);
      hp.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(t + 0.056);
    }
  }

  playCountdownTick(isFinal = false): void {
    if (!this.enabled) return;
    const ac = this.ensureContext();
    if (!ac || !this.masterGain) return;
    const now = ac.currentTime;

    if (!isFinal) {
      const freqs = [
        { f: 523.25, type: "sine" as OscillatorType, gain: 0.14 },
        { f: 1046.5, type: "triangle" as OscillatorType, gain: 0.045 }
      ];
      for (const spec of freqs) {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = spec.type;
        osc.frequency.setValueAtTime(spec.f, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(spec.gain, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.31);
      }
      return;
    }

    // Uplifting C-major chord chime for countdown 0 / Grand Finale
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = idx === 3 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      const peak = idx === 0 ? 0.12 : 0.085;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.72);
    });
  }
}
