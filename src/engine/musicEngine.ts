import type { MusicTrackId } from "../types";
import { clamp } from "./noise";

export interface BeatUpdate {
  isBeat: boolean;
  intensity: number;
  bands: number[];
}

interface ChordSpec {
  bass: number;
  notes: number[];
}

const LOFI_CHORDS: readonly ChordSpec[] = [
  { bass: 87.31, notes: [261.63, 329.63, 392.00, 440.00] }, // Fmaj7
  { bass: 82.41, notes: [246.94, 293.66, 392.00, 493.88] }, // Em7
  { bass: 73.42, notes: [261.63, 329.63, 349.23, 440.00] }, // Dm7
  { bass: 65.41, notes: [246.94, 293.66, 329.63, 392.00] }  // Cmaj7
];

const MUSICBOX_MELODIES: readonly number[][] = [
  [523.25, 659.25, 783.99, 1046.50, 783.99, 659.25, 587.33, 659.25], // C
  [440.00, 523.25, 659.25, 880.00, 659.25, 523.25, 493.88, 523.25],  // Am
  [349.23, 440.00, 523.25, 698.46, 523.25, 440.00, 392.00, 440.00],  // F
  [392.00, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 523.25]   // G
];

const AMBIENT_CHORDS: readonly ChordSpec[] = [
  { bass: 65.41, notes: [130.81, 196.00, 246.94, 329.63] }, // Cmaj7
  { bass: 55.00, notes: [110.00, 164.81, 261.63, 329.63] }, // Am7
  { bass: 87.31, notes: [174.61, 220.00, 261.63, 329.63] }, // Fmaj7
  { bass: 73.42, notes: [146.83, 220.00, 261.63, 349.23] }  // Dm7
];

/**
 * Pyro-Musical Engine:
 * - 3 procedural royalty-free Web Audio tracks (Lo-fi Piano, Music Box, Ambient Pad)
 * - Optional local audio file playback via MediaElementAudioSourceNode
 * - Real-time AnalyserNode beat detection to sync fireworks with the music
 */
export class MusicEngine {
  private getAudioNodes: () => { ctx: AudioContext; masterGain: GainNode } | null;

  private musicGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSrc: MediaElementAudioSourceNode | null = null;
  private customObjectUrl: string | null = null;
  private customFileName = "";

  private track: MusicTrackId = "lofi";
  private playing = false;
  private beatSyncEnabled = true;
  private volume = 0.45;

  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  private avgEnergy = 0.14;
  private beatCooldown = 0;
  private emptyBands = [0, 0, 0, 0, 0];

  constructor(getAudioNodes: () => { ctx: AudioContext; masterGain: GainNode } | null) {
    this.getAudioNodes = getAudioNodes;
  }

  private ensureGraph(): { ctx: AudioContext; musicGain: GainNode; analyser: AnalyserNode } | null {
    const nodes = this.getAudioNodes();
    if (!nodes) return null;
    const { ctx, masterGain } = nodes;

    if (!this.musicGain || !this.analyser) {
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.volume;

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      this.musicGain.connect(this.analyser);
      this.analyser.connect(masterGain);

      // Tiny white noise buffer for gentle lo-fi brush snare
      const len = Math.floor(ctx.sampleRate * 0.25);
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }

    return { ctx, musicGain: this.musicGain, analyser: this.analyser };
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private startScheduler(ctx: AudioContext): void {
    this.stopScheduler();
    this.nextStepTime = ctx.currentTime + 0.06;
    this.schedulerTimer = window.setInterval(() => {
      if (!this.playing || this.track === "custom") return;
      const g = this.ensureGraph();
      if (!g) return;
      const lookahead = g.ctx.currentTime + 0.26;
      while (this.nextStepTime < lookahead) {
        this.scheduleStep(g.ctx, g.musicGain, this.stepIndex, this.nextStepTime);
        const stepDur = this.getStepDuration();
        this.nextStepTime += stepDur;
        this.stepIndex = (this.stepIndex + 1) % 32;
      }
    }, 110);
  }

  private getStepDuration(): number {
    if (this.track === "lofi") return 60 / 84 / 2;       // 8th notes at 84 BPM
    if (this.track === "musicbox") return 60 / 96 / 2;   // 8th notes at 96 BPM
    return 60 / 76;                                      // quarter notes at 76 BPM
  }

  private scheduleStep(ctx: AudioContext, out: GainNode, step: number, time: number): void {
    if (this.track === "lofi") {
      const bar = Math.floor(step / 8) % LOFI_CHORDS.length;
      const inBar = step % 8;
      const chord = LOFI_CHORDS[bar];

      // Soft warm kick on beats 1 & 3
      if (inBar === 0 || inBar === 4) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = "sine";
        kick.frequency.setValueAtTime(118, time);
        kick.frequency.exponentialRampToValueAtTime(42, time + 0.14);
        kg.gain.setValueAtTime(0.001, time);
        kg.gain.linearRampToValueAtTime(0.46, time + 0.008);
        kg.gain.exponentialRampToValueAtTime(0.001, time + 0.26);
        kick.connect(kg);
        kg.connect(out);
        kick.start(time);
        kick.stop(time + 0.28);
      }

      // Soft brush snare on beats 2 & 4
      if ((inBar === 2 || inBar === 6) && this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1650;
        bp.Q.value = 1.2;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.11, time);
        sg.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
        src.connect(bp);
        bp.connect(sg);
        sg.connect(out);
        src.start(time);
        src.stop(time + 0.14);
      }

      // Warm Rhodes / felt piano chord on bar start + gentle re-voicing on beat 3
      if (inBar === 0 || inBar === 5) {
        const dur = inBar === 0 ? 1.85 : 1.05;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1280;
        lp.connect(out);

        for (const freq of chord.notes) {
          const osc = ctx.createOscillator();
          const ng = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, time);
          ng.gain.setValueAtTime(0.001, time);
          ng.gain.linearRampToValueAtTime(0.085, time + 0.035);
          ng.gain.exponentialRampToValueAtTime(0.001, time + dur);
          osc.connect(ng);
          ng.connect(lp);
          osc.start(time);
          osc.stop(time + dur + 0.05);
        }

        // Warm sub bass note
        if (inBar === 0) {
          const bass = ctx.createOscillator();
          const bg = ctx.createGain();
          bass.type = "sine";
          bass.frequency.setValueAtTime(chord.bass, time);
          bg.gain.setValueAtTime(0.001, time);
          bg.gain.linearRampToValueAtTime(0.24, time + 0.04);
          bg.gain.exponentialRampToValueAtTime(0.001, time + 2.1);
          bass.connect(bg);
          bg.connect(out);
          bass.start(time);
          bass.stop(time + 2.15);
        }
      }
      return;
    }

    if (this.track === "musicbox") {
      const bar = Math.floor(step / 8) % MUSICBOX_MELODIES.length;
      const inBar = step % 8;
      const noteFreq = MUSICBOX_MELODIES[bar][inBar];

      // Crystalline music box pluck (sine + delicate overtone)
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const ng = ctx.createGain();
      const og = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(noteFreq, time);
      over.type = "triangle";
      over.frequency.setValueAtTime(noteFreq * 2.0, time);

      ng.gain.setValueAtTime(0.001, time);
      ng.gain.linearRampToValueAtTime(0.16, time + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0008, time + 1.05);
      og.gain.setValueAtTime(0.001, time);
      og.gain.linearRampToValueAtTime(0.032, time + 0.006);
      og.gain.exponentialRampToValueAtTime(0.0008, time + 0.45);

      osc.connect(ng);
      over.connect(og);
      ng.connect(out);
      og.connect(out);
      osc.start(time);
      over.start(time);
      osc.stop(time + 1.1);
      over.stop(time + 0.48);

      // Gentle warm heartbeat pulse on beat 1 & 3 for beat detector
      if (inBar === 0 || inBar === 4) {
        const pulse = ctx.createOscillator();
        const pg = ctx.createGain();
        pulse.type = "sine";
        pulse.frequency.setValueAtTime(inBar === 0 ? 110 : 96, time);
        pulse.frequency.exponentialRampToValueAtTime(48, time + 0.16);
        pg.gain.setValueAtTime(0.001, time);
        pg.gain.linearRampToValueAtTime(0.32, time + 0.015);
        pg.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
        pulse.connect(pg);
        pg.connect(out);
        pulse.start(time);
        pulse.stop(time + 0.30);
      }
      return;
    }

    // "ambient" — slow lush midnight synth pad
    const bar = Math.floor(step / 4) % AMBIENT_CHORDS.length;
    const inBar = step % 4;
    const chord = AMBIENT_CHORDS[bar];

    // Gentle deep sub-pulse every 2 beats
    if (inBar === 0 || inBar === 2) {
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(chord.bass * 1.4, time);
      sub.frequency.exponentialRampToValueAtTime(chord.bass * 0.8, time + 0.24);
      sg.gain.setValueAtTime(0.001, time);
      sg.gain.linearRampToValueAtTime(0.36, time + 0.04);
      sg.gain.exponentialRampToValueAtTime(0.001, time + 0.45);
      sub.connect(sg);
      sg.connect(out);
      sub.start(time);
      sub.stop(time + 0.48);
    }

    if (inBar === 0) {
      const dur = 3.6;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(420, time);
      lp.frequency.linearRampToValueAtTime(980, time + dur * 0.5);
      lp.frequency.linearRampToValueAtTime(460, time + dur);
      lp.connect(out);

      for (const freq of chord.notes) {
        const osc = ctx.createOscillator();
        const ng = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, time);
        osc.detune.value = (Math.random() - 0.5) * 8;
        ng.gain.setValueAtTime(0.001, time);
        ng.gain.linearRampToValueAtTime(0.045, time + 0.9);
        ng.gain.linearRampToValueAtTime(0.038, time + 2.5);
        ng.gain.exponentialRampToValueAtTime(0.001, time + dur);
        osc.connect(ng);
        ng.connect(lp);
        osc.start(time);
        osc.stop(time + dur + 0.08);
      }
    }
  }

  private ensureAudioElement(ctx: AudioContext, out: GainNode): HTMLAudioElement {
    if (!this.audioEl) {
      const el = new Audio();
      el.loop = true;
      el.crossOrigin = "anonymous";
      this.audioEl = el;
      this.mediaSrc = ctx.createMediaElementSource(el);
      this.mediaSrc.connect(out);
    }
    return this.audioEl;
  }

  loadCustomFile(file: File): string {
    const g = this.ensureGraph();
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
    }
    this.customObjectUrl = URL.createObjectURL(file);
    this.customFileName = file.name;
    this.track = "custom";

    if (g) {
      const el = this.ensureAudioElement(g.ctx, g.musicGain);
      el.src = this.customObjectUrl;
      el.currentTime = 0;
    }
    this.play("custom");
    return file.name;
  }

  play(track?: MusicTrackId): void {
    if (track) this.track = track;
    const g = this.ensureGraph();
    if (!g) return;

    this.playing = true;
    if (this.track === "custom") {
      this.stopScheduler();
      if (this.audioEl && this.customObjectUrl) {
        void this.audioEl.play().catch(() => {});
      }
    } else {
      if (this.audioEl) this.audioEl.pause();
      this.startScheduler(g.ctx);
    }
  }

  pause(): void {
    this.playing = false;
    this.stopScheduler();
    if (this.audioEl) this.audioEl.pause();
  }

  toggle(): boolean {
    if (this.playing) {
      this.pause();
    } else {
      this.play();
    }
    return this.playing;
  }

  setTrack(track: MusicTrackId): void {
    if (track === "custom" && !this.customObjectUrl) return;
    this.track = track;
    this.stepIndex = 0;
    if (this.playing) {
      this.play(track);
    }
  }

  setVolume(val: number): void {
    this.volume = clamp(val, 0, 1);
    if (this.musicGain) {
      this.musicGain.gain.value = this.volume;
    }
  }

  setBeatSync(enabled: boolean): void {
    this.beatSyncEnabled = enabled;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getTrack(): MusicTrackId {
    return this.track;
  }

  getCustomFileName(): string {
    return this.customFileName;
  }

  isBeatSyncEnabled(): boolean {
    return this.beatSyncEnabled;
  }

  update(dtSec: number): BeatUpdate {
    if (this.beatCooldown > 0) this.beatCooldown -= dtSec;

    if (!this.playing || !this.analyser || !this.freqData) {
      return { isBeat: false, intensity: 0, bands: this.emptyBands };
    }

    this.analyser.getByteFrequencyData(this.freqData);

    // 5 normalized spectrum bars for mini visualizer
    const bandRanges = [
      [1, 4],
      [4, 9],
      [9, 18],
      [18, 36],
      [36, 72]
    ];
    const bands = bandRanges.map(([start, end]) => {
      let sum = 0;
      for (let i = start; i < end; i++) sum += this.freqData![i];
      return clamp(sum / ((end - start) * 210), 0, 1);
    });

    // Bass / low-mid energy for beat detection (bins 1..12)
    let bassSum = 0;
    for (let i = 1; i <= 12; i++) bassSum += this.freqData[i];
    const energy = bassSum / (12 * 255);

    this.avgEnergy = this.avgEnergy * 0.92 + energy * 0.08;
    let isBeat = false;
    let intensity = 0;

    if (
      this.beatSyncEnabled &&
      this.beatCooldown <= 0 &&
      energy > 0.16 &&
      energy > this.avgEnergy * 1.32
    ) {
      isBeat = true;
      intensity = clamp((energy - 0.12) * 1.9, 0.35, 1.0);
      this.beatCooldown = 0.36;
    }

    return { isBeat, intensity, bands };
  }

  dispose(): void {
    this.pause();
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
  }
}
