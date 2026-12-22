import type {
  DynamicLight,
  FireworkShape,
  QualityLevel,
  SolidPaletteConfig,
  WaterLightSource
} from "../types";
import { resolvePalette, SOLID_PALETTES } from "../config/fireworks";
import { clamp, pick, rand } from "./noise";

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  age: number;
  maxAge: number;
  type: Exclude<FireworkShape, "random">;
  palette: SolidPaletteConfig;
  senderName: string;
  trail: { x: number; y: number }[];
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  gravity: number;
  age: number;
  life: number;
  size: number;
  palette: SolidPaletteConfig;
  kind: "chrysanthemum" | "peony" | "willow" | "kamuro" | "palm" | "crossette" | "spark";
  splitDone?: boolean;
  twinklePhase: number;
  history: { x: number; y: number }[];
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  maxR: number;
  age: number;
  life: number;
  baseRgb: string;
}

interface LaunchFlash {
  x: number;
  y: number;
  rgb: string;
  age: number;
  life: number;
}

interface BurstLabel {
  x: number;
  y: number;
  text: string;
  age: number;
  life: number;
}

interface FloatingReaction {
  x: number;
  y: number;
  vy: number;
  phase: number;
  emoji: string;
  senderName: string;
  age: number;
  life: number;
}

export interface AudioCallbacks {
  onLaunch: (xNorm: number) => void;
  onBurst: (xNorm: number, intensity: number) => void;
  onCrackle: (xNorm: number) => void;
}

export interface LaunchOptions {
  x?: number;
  y?: number;
  type?: FireworkShape;
  paletteId?: string;
  senderName?: string;
}

const CONCRETE_SHAPES: readonly Exclude<FireworkShape, "random">[] = [
  "chrysanthemum",
  "willow",
  "peony",
  "double",
  "palm",
  "crossette",
  "kamuro",
  "ring",
  "heart"
];

export class FireworksEngine {
  private rockets: Rocket[] = [];
  private particles: Particle[] = [];
  private smoke: SmokePuff[] = [];
  private launchFlashes: LaunchFlash[] = [];
  private labels: BurstLabel[] = [];
  private reactions: FloatingReaction[] = [];
  private seaEmitters: WaterLightSource[] = [];
  private activeLights: DynamicLight[] = [];
  private timers: number[] = [];

  public skyFlash = 0;
  public skyFlashRgb = "255, 210, 120";
  public skyFlashX = 0.5;
  public skyFlashY = 0.3;
  public shakeAmount = 0;

  private width = 1280;
  private height = 720;
  private horizonY = 490;
  private quality: QualityLevel = "high";
  private audio: AudioCallbacks;

  constructor(audio: AudioCallbacks) {
    this.audio = audio;
  }

  configure(width: number, height: number, horizonY: number, quality: QualityLevel): void {
    this.width = width;
    this.height = height;
    this.horizonY = horizonY;
    this.quality = quality;
  }

  clearPending(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
  }

  private schedule(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== id);
      if (!document.hidden) fn();
    }, ms);
    this.timers.push(id);
  }

  private pickWeightedShape(): Exclude<FireworkShape, "random"> {
    const r = Math.random();
    if (r < 0.20) return "chrysanthemum";
    if (r < 0.36) return "willow";
    if (r < 0.48) return "double";
    if (r < 0.59) return "peony";
    if (r < 0.70) return "palm";
    if (r < 0.80) return "crossette";
    if (r < 0.88) return "kamuro";
    if (r < 0.94) return "ring";
    return "heart";
  }

  launch(options: LaunchOptions = {}): {
    xNorm: number;
    yNorm: number;
    shape: Exclude<FireworkShape, "random">;
    paletteId: string;
  } {
    const tx =
      options.x !== undefined
        ? clamp(options.x, this.width * 0.06, this.width * 0.94)
        : rand(this.width * 0.14, this.width * 0.86);
    const ty =
      options.y !== undefined
        ? clamp(options.y, this.height * 0.08, this.horizonY * 0.72)
        : rand(this.height * 0.12, this.horizonY * 0.50);

    const sx = tx + rand(-this.width * 0.06, this.width * 0.06);
    const sy = this.horizonY + 4;

    const requestedType = options.type && options.type !== "random" ? options.type : this.pickWeightedShape();
    const type: Exclude<FireworkShape, "random"> = CONCRETE_SHAPES.includes(requestedType)
      ? requestedType
      : "chrysanthemum";
    const palette = resolvePalette(options.paletteId);

    const travelTime = clamp(rand(0.62, 1.04), 0.58, 1.12);
    const g = 188;
    const vx = (tx - sx) / travelTime;
    const vy = (ty - sy - 0.5 * g * travelTime * travelTime) / travelTime;

    this.rockets.push({
      x: sx,
      y: sy,
      vx,
      vy,
      g,
      age: 0,
      maxAge: travelTime,
      type,
      palette,
      senderName: options.senderName || "",
      trail: []
    });

    // Subtle horizon mortar ignition flash
    this.launchFlashes.push({
      x: sx,
      y: sy - 4,
      rgb: palette.rgb,
      age: 0,
      life: 0.22
    });

    this.audio.onLaunch(clamp(sx / this.width, 0, 1));

    return {
      xNorm: clamp(tx / this.width, 0.05, 0.95),
      yNorm: clamp(ty / this.horizonY, 0.08, 0.72),
      shape: type,
      paletteId: palette.id
    };
  }

  launchGrandFinale(paletteId = "mix"): void {
    const shots: Array<{ delay: number; nx: number; ny: number; type: FireworkShape; pal?: string }> = [
      { delay: 0, nx: 0.50, ny: 0.25, type: "double" },
      { delay: 180, nx: 0.24, ny: 0.34, type: "palm", pal: "gold" },
      { delay: 320, nx: 0.76, ny: 0.33, type: "palm", pal: "gold" },
      { delay: 680, nx: 0.36, ny: 0.24, type: "crossette" },
      { delay: 840, nx: 0.64, ny: 0.24, type: "crossette" },
      { delay: 1250, nx: 0.18, ny: 0.38, type: "chrysanthemum" },
      { delay: 1380, nx: 0.50, ny: 0.20, type: "ring" },
      { delay: 1510, nx: 0.82, ny: 0.37, type: "chrysanthemum" },
      { delay: 1950, nx: 0.32, ny: 0.28, type: "heart", pal: "rose" },
      { delay: 2100, nx: 0.68, ny: 0.28, type: "heart", pal: "rose" },
      { delay: 2550, nx: 0.26, ny: 0.22, type: "kamuro", pal: "gold" },
      { delay: 2700, nx: 0.50, ny: 0.17, type: "kamuro", pal: "silver" },
      { delay: 2850, nx: 0.74, ny: 0.22, type: "kamuro", pal: "gold" }
    ];

    for (const s of shots) {
      this.schedule(s.delay, () => {
        this.launch({
          x: this.width * s.nx,
          y: this.horizonY * (s.ny / 0.69),
          type: s.type,
          paletteId: paletteId === "mix" ? (s.pal ?? "mix") : paletteId
        });
      });
    }
  }

  spawnReaction(emoji: string, senderName: string, xNorm?: number): void {
    this.reactions.push({
      x: (xNorm ?? rand(0.18, 0.82)) * this.width,
      y: this.horizonY - 24,
      vy: rand(42, 64),
      phase: rand(0, Math.PI * 2),
      emoji,
      senderName,
      age: 0,
      life: 2.8
    });
  }

  private getParticleCap(): number {
    return this.quality === "high" ? 1600 : this.quality === "medium" ? 1050 : 650;
  }

  private getDensityMult(): number {
    return this.quality === "high" ? 1.15 : this.quality === "medium" ? 0.92 : 0.65;
  }

  private explode(r: Rocket): void {
    const baseSpeed = clamp(Math.min(this.width, this.height) * 0.27, 94, 240);
    const dens = this.getDensityMult();
    const isGrand = r.type === "willow" || r.type === "double" || r.type === "kamuro" || r.type === "palm";

    this.skyFlash = Math.min(1, Math.max(this.skyFlash, isGrand ? 0.85 : 0.64));
    this.skyFlashRgb = r.palette.rgb;
    this.skyFlashX = r.x / this.width;
    this.skyFlashY = r.y / this.height;
    this.shakeAmount = Math.min(1, this.shakeAmount + (isGrand ? 0.65 : 0.34));

    this.activeLights.push({
      x: r.x,
      y: r.y,
      rgb: r.palette.rgb,
      intensity: isGrand ? 1.0 : 0.78,
      radius: clamp(this.width * 0.34, 220, 480)
    });

    this.audio.onBurst(clamp(r.x / this.width, 0, 1), isGrand ? 1.0 : 0.72);

    if (r.senderName) {
      this.labels.push({
        x: r.x,
        y: r.y - 18,
        text: r.senderName,
        age: 0,
        life: 2.4
      });
    }

    // Pyrotechnic smoke puffs
    const puffCount = this.quality === "low" ? 2 : 4;
    for (let i = 0; i < puffCount; i++) {
      const rBase = rand(18, 30);
      this.smoke.push({
        x: r.x + rand(-18, 18),
        y: r.y + rand(-14, 14),
        vx: rand(6, 16),
        vy: rand(-10, -2),
        r: rBase,
        maxR: rBase * rand(2.6, 3.6),
        age: 0,
        life: rand(4.2, 6.0),
        baseRgb: r.palette.rgb
      });
    }

    const pushP = (p: Omit<Particle, "age" | "history" | "twinklePhase">) => {
      this.particles.push({
        ...p,
        age: 0,
        history: [],
        twinklePhase: Math.random() * Math.PI * 2
      });
    };

    if (r.type === "heart") {
      const count = Math.round(62 * dens);
      const yaw = rand(-0.42, 0.42);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      for (let i = 0; i < count; i++) {
        const t = (Math.PI * 2 * i) / count;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const scale = baseSpeed * 0.052;
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: hx * scale * cy + rand(-5, 5),
          vy: hy * scale + rand(-5, 5),
          vz: hx * scale * sy,
          drag: 1.54,
          gravity: 48,
          life: rand(1.4, 1.95),
          size: rand(1.6, 2.3),
          palette: r.palette,
          kind: "chrysanthemum"
        });
      }
    } else if (r.type === "ring") {
      const count = Math.round(54 * dens);
      const pitch = rand(0.55, 0.92);
      const roll = rand(-0.55, 0.55);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count;
        const sp = baseSpeed * 0.88;
        const lx = Math.cos(a) * sp;
        const ly = Math.sin(a) * sp * pitch;
        const lz = Math.sin(a) * sp * (1 - pitch * 0.5);
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: lx * cr - ly * sr,
          vy: lx * sr + ly * cr,
          vz: lz,
          drag: 1.52,
          gravity: 54,
          life: rand(1.25, 1.75),
          size: rand(1.6, 2.4),
          palette: r.palette,
          kind: "chrysanthemum"
        });
      }
    } else if (r.type === "willow") {
      const count = Math.round(72 * dens);
      for (let i = 0; i < count; i++) {
        const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const sp = baseSpeed * rand(0.32, 0.94);
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: Math.sin(phi) * Math.cos(theta) * sp,
          vy: Math.cos(phi) * sp - 18,
          vz: Math.sin(phi) * Math.sin(theta) * sp,
          drag: 1.44,
          gravity: 112,
          life: rand(2.2, 3.1),
          size: rand(1.3, 2.1),
          palette: r.palette,
          kind: "willow"
        });
      }
    } else if (r.type === "kamuro") {
      const count = Math.round(96 * dens);
      for (let i = 0; i < count; i++) {
        const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const sp = baseSpeed * rand(0.50, 1.08);
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: Math.sin(phi) * Math.cos(theta) * sp,
          vy: Math.cos(phi) * sp * 0.88 - 10,
          vz: Math.sin(phi) * Math.sin(theta) * sp,
          drag: 1.62,
          gravity: 124,
          life: rand(2.6, 3.6),
          size: rand(1.3, 2.0),
          palette: r.palette,
          kind: "kamuro"
        });
      }
    } else if (r.type === "palm") {
      const fronds = 8;
      for (let f = 0; f < fronds; f++) {
        const baseA = -Math.PI + (Math.PI * 2 * f) / fronds + rand(-0.14, 0.14);
        const frondSpeed = baseSpeed * rand(0.76, 1.08);
        const subCount = Math.round(6 * dens);
        for (let k = 0; k < subCount; k++) {
          const factor = 0.58 + (k / Math.max(1, subCount - 1)) * 0.45;
          pushP({
            x: r.x,
            y: r.y,
            z: 0,
            vx: Math.cos(baseA) * frondSpeed * factor + rand(-8, 8),
            vy: Math.sin(baseA) * frondSpeed * factor - 32,
            vz: rand(-26, 26),
            drag: 1.24,
            gravity: 128,
            life: rand(1.7, 2.35),
            size: rand(1.8, 2.7),
            palette: r.palette,
            kind: "palm"
          });
        }
      }
      // Small bright palm core burst
      for (let i = 0; i < Math.round(18 * dens); i++) {
        const a = (Math.PI * 2 * i) / Math.round(18 * dens);
        const sp = baseSpeed * rand(0.18, 0.36);
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          vz: 0,
          drag: 1.9,
          gravity: 52,
          life: rand(0.7, 1.1),
          size: rand(1.2, 1.8),
          palette: pick(SOLID_PALETTES),
          kind: "spark"
        });
      }
    } else if (r.type === "crossette") {
      const arms = Math.round(14 * dens);
      for (let i = 0; i < arms; i++) {
        const a = (Math.PI * 2 * i) / arms + rand(-0.1, 0.1);
        const sp = baseSpeed * rand(0.72, 1.02);
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          vz: rand(-35, 35),
          drag: 1.12,
          gravity: 68,
          life: rand(1.0, 1.28),
          size: rand(2.1, 2.8),
          palette: r.palette,
          kind: "crossette",
          splitDone: false
        });
      }
    } else {
      // 3D spherical chrysanthemum, peony, or double shell
      const isPeony = r.type === "peony";
      const outerCount = Math.round((r.type === "double" ? 78 : isPeony ? 68 : 66) * dens);
      for (let i = 0; i < outerCount; i++) {
        // Fibonacci sphere distribution for natural 3D volume
        const phi = Math.acos(1 - 2 * ((i + 0.5) / outerCount));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const jitter = rand(0.84, 1.08);
        const sp = baseSpeed * jitter;
        pushP({
          x: r.x,
          y: r.y,
          z: 0,
          vx: Math.sin(phi) * Math.cos(theta) * sp,
          vy: Math.cos(phi) * sp,
          vz: Math.sin(phi) * Math.sin(theta) * sp,
          drag: isPeony ? 1.62 : 1.40,
          gravity: isPeony ? 68 : 78,
          life: rand(1.25, 1.88),
          size: rand(1.4, 2.3),
          palette: r.palette,
          kind: isPeony ? "peony" : "chrysanthemum"
        });
      }

      if (r.type === "double") {
        const innerPal = pick(SOLID_PALETTES.filter((p) => p.id !== r.palette.id));
        const innerCount = Math.round(38 * dens);
        for (let i = 0; i < innerCount; i++) {
          const phi = Math.acos(1 - 2 * ((i + 0.5) / innerCount));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i;
          const sp = baseSpeed * rand(0.36, 0.52);
          pushP({
            x: r.x,
            y: r.y,
            z: 0,
            vx: Math.sin(phi) * Math.cos(theta) * sp,
            vy: Math.cos(phi) * sp,
            vz: Math.sin(phi) * Math.sin(theta) * sp,
            drag: 1.56,
            gravity: 66,
            life: rand(1.05, 1.50),
            size: rand(1.4, 2.1),
            palette: innerPal,
            kind: "peony"
          });
        }
      }
    }

    // Occasional delayed crackle stars
    if (r.type !== "crossette" && Math.random() < 0.34) {
      this.schedule(340, () => {
        this.audio.onCrackle(clamp(r.x / this.width, 0, 1));
        const cPal = pick(SOLID_PALETTES);
        const ox = clamp(r.x + rand(-56, 56), 30, this.width - 30);
        const oy = clamp(r.y + rand(-28, 38), 30, this.horizonY - 24);
        const count = Math.round(14 * dens);
        for (let j = 0; j < count; j++) {
          const a = (Math.PI * 2 * j) / count + rand(-0.15, 0.15);
          const sp = baseSpeed * rand(0.16, 0.34);
          pushP({
            x: ox,
            y: oy,
            z: 0,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            vz: 0,
            drag: 1.88,
            gravity: 64,
            life: rand(0.45, 0.78),
            size: rand(1.0, 1.6),
            palette: cPal,
            kind: "spark"
          });
        }
      });
    }

    const cap = this.getParticleCap();
    if (this.particles.length > cap) {
      this.particles.splice(0, this.particles.length - cap);
    }
  }

  update(dt: number): void {
    this.skyFlash = Math.max(0, this.skyFlash - dt * 1.45);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.8);

    // Decay burst lights
    for (let i = this.activeLights.length - 1; i >= 0; i--) {
      this.activeLights[i].intensity -= dt * 1.25;
      if (this.activeLights[i].intensity <= 0.02) {
        this.activeLights.splice(i, 1);
      }
    }

    for (let i = this.launchFlashes.length - 1; i >= 0; i--) {
      this.launchFlashes[i].age += dt;
      if (this.launchFlashes[i].age >= this.launchFlashes[i].life) {
        this.launchFlashes.splice(i, 1);
      }
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.r = s.r + (s.maxR - s.r) * dt * 0.65;
      if (s.age >= s.life) this.smoke.splice(i, 1);
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      this.labels[i].age += dt;
      this.labels[i].y -= 11 * dt;
      if (this.labels[i].age >= this.labels[i].life) this.labels.splice(i, 1);
    }

    for (let i = this.reactions.length - 1; i >= 0; i--) {
      const rx = this.reactions[i];
      rx.age += dt;
      rx.y -= rx.vy * dt;
      if (rx.age >= rx.life) this.reactions.splice(i, 1);
    }

    const fwRefMap = new Map<number, { sumX: number; intensity: number; rgb: string; spread: number }>();

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      r.vy += r.g * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 15) r.trail.shift();

      const bucket = Math.round(r.x / 46);
      fwRefMap.set(bucket, { sumX: r.x * 0.36, intensity: 0.36, rgb: r.palette.rgb, spread: 34 });

      if (r.age >= r.maxAge || r.vy >= 16) {
        this.explode(r);
        this.rockets.splice(i, 1);
      }
    }

    const toSpawn: Particle[] = [];
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }

      const dragFactor = Math.exp(-p.drag * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Crossette mid-air split into 4 perpendicular stars!
      if (p.kind === "crossette" && !p.splitDone && p.age >= p.life * 0.44) {
        p.splitDone = true;
        this.audio.onCrackle(clamp(p.x / this.width, 0, 1));
        const baseA = Math.atan2(p.vy, p.vx);
        for (let k = 0; k < 4; k++) {
          const sa = baseA + (Math.PI * 0.5 * k) + 0.35;
          const sp = 95 + rand(-12, 16);
          toSpawn.push({
            x: p.x,
            y: p.y,
            z: p.z,
            vx: Math.cos(sa) * sp,
            vy: Math.sin(sa) * sp,
            vz: rand(-20, 20),
            drag: 1.85,
            gravity: 78,
            age: 0,
            life: rand(0.65, 1.05),
            size: rand(1.4, 2.0),
            palette: p.palette,
            kind: "chrysanthemum",
            twinklePhase: Math.random() * Math.PI * 2,
            history: []
          });
        }
        this.particles.splice(i, 1);
        continue;
      }

      const maxTrail =
        p.kind === "kamuro"
          ? 16
          : p.kind === "willow"
            ? 14
            : p.kind === "palm"
              ? 12
              : p.kind === "chrysanthemum"
                ? 8
                : p.kind === "crossette"
                  ? 10
                  : p.kind === "peony"
                    ? 4
                    : 2;
      p.history.push({ x: p.x, y: p.y });
      if (p.history.length > maxTrail) p.history.shift();

      const lifeLeft = 1 - p.age / p.life;
      if (p.y < this.horizonY && p.kind !== "spark" && lifeLeft > 0.1) {
        const bucket = Math.round(p.x / 56);
        const w = (p.kind === "willow" || p.kind === "kamuro" ? 0.038 : 0.028) * lifeLeft;
        const prev = fwRefMap.get(bucket);
        if (prev) {
          prev.sumX += p.x * w;
          prev.intensity += w;
        } else {
          fwRefMap.set(bucket, {
            sumX: p.x * w,
            intensity: w,
            rgb: p.palette.rgb,
            spread: clamp(this.width * 0.075, 42, 114)
          });
        }
      }
    }

    if (toSpawn.length > 0) {
      this.particles.push(...toSpawn);
    }

    this.seaEmitters = Array.from(fwRefMap.values()).map((e) => ({
      x: e.sumX / e.intensity,
      intensity: Math.min(e.intensity, 1.0),
      rgb: e.rgb,
      spread: e.spread,
      reach: 0.86
    }));
  }

  getLights(): DynamicLight[] {
    return this.activeLights;
  }

  getWaterLights(): WaterLightSource[] {
    return this.seaEmitters;
  }

  draw(ctx: CanvasRenderingContext2D, timeSec: number): void {
    // 1. Pyrotechnic smoke illuminated by nearby bursts
    if (this.smoke.length > 0) {
      ctx.save();
      for (const s of this.smoke) {
        const t = s.age / s.life;
        const alpha = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.09;
        if (alpha < 0.005) continue;

        let litBoost = 0;
        let litRgb = s.baseRgb;
        for (const l of this.activeLights) {
          const d = Math.hypot(s.x - l.x, s.y - l.y);
          const c = clamp(1 - d / (l.radius * 0.9), 0, 1) * l.intensity;
          if (c > litBoost) {
            litBoost = c;
            litRgb = l.rgb;
          }
        }

        const sg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
        if (litBoost > 0.05) {
          sg.addColorStop(0, `rgba(${litRgb}, ${(alpha + litBoost * 0.08).toFixed(3)})`);
        } else {
          sg.addColorStop(0, `rgba(116, 134, 162, ${alpha.toFixed(3)})`);
        }
        sg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Additive rockets, flashes, and glowing particle trails
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const f of this.launchFlashes) {
      const a = 1 - f.age / f.life;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 26);
      g.addColorStop(0, `rgba(255, 248, 224, ${(a * 0.85).toFixed(3)})`);
      g.addColorStop(0.4, `rgba(${f.rgb}, ${(a * 0.45).toFixed(3)})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const r of this.rockets) {
      if (r.trail.length > 1) {
        for (let i = 1; i < r.trail.length; i++) {
          const p0 = r.trail[i - 1];
          const p1 = r.trail[i];
          const t = i / r.trail.length;
          ctx.strokeStyle = `rgba(${r.palette.rgb}, ${(t * 0.78).toFixed(3)})`;
          ctx.lineWidth = 0.7 + t * 2.1;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
      const hg = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, 13);
      hg.addColorStop(0, "rgba(255, 255, 244, 0.98)");
      hg.addColorStop(0.38, `rgba(${r.palette.rgb}, 0.58)`);
      hg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.particles) {
      const ratio = p.age / p.life;
      const alpha = clamp(1 - Math.pow(ratio, 1.55), 0, 1);
      // Perspective scale from simulated 3D z coordinate
      const zScale = clamp(1 + p.z / 520, 0.62, 1.38);

      const twinkle =
        (p.kind === "willow" || p.kind === "kamuro") && ratio > 0.30
          ? 0.38 + 0.62 * Math.sin(timeSec * 23 + p.twinklePhase)
          : ratio > 0.72
            ? 0.65 + 0.35 * Math.sin(timeSec * 18 + p.twinklePhase)
            : 1;

      const colorRgb = ratio > 0.64 ? p.palette.secondaryRgb : p.palette.rgb;

      if (p.history.length > 1) {
        for (let i = 1; i < p.history.length; i++) {
          const h0 = p.history[i - 1];
          const h1 = p.history[i];
          const ht = i / p.history.length;
          ctx.strokeStyle = `rgba(${colorRgb}, ${(alpha * ht * 0.76 * twinkle).toFixed(3)})`;
          ctx.lineWidth = p.size * zScale * ht * 0.95;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(h0.x, h0.y);
          ctx.lineTo(h1.x, h1.y);
          ctx.stroke();
        }
      }

      const headR = p.size * zScale * (ratio < 0.22 ? 1.55 : 1.05);
      ctx.fillStyle =
        ratio < 0.20 ? p.palette.core : `rgba(${colorRgb}, ${(alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, headR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 3. Sender labels on friend fireworks
    for (const bl of this.labels) {
      const a = Math.sin((bl.age / bl.life) * Math.PI) * 0.88;
      ctx.save();
      ctx.font = '500 11.5px "Sarabun", "Noto Sans Thai", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255, 240, 200, ${a.toFixed(3)})`;
      ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
      ctx.shadowBlur = 8;
      ctx.fillText(bl.text, bl.x, bl.y);
      ctx.restore();
    }

    // 4. Floating room emoji reactions
    for (const rx of this.reactions) {
      const t = rx.age / rx.life;
      const a = Math.sin(clamp(t, 0, 1) * Math.PI);
      const x = rx.x + Math.sin(timeSec * 2.5 + rx.phase) * 16;
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = "28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(rx.emoji, x, rx.y);
      if (rx.senderName) {
        ctx.font = '400 11px "Sarabun", "Noto Sans Thai", sans-serif';
        ctx.fillStyle = "#fff4d8";
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = 6;
        ctx.fillText(rx.senderName, x, rx.y + 18);
      }
      ctx.restore();
    }
  }
}
