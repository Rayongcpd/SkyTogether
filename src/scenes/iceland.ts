import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  drift: number;
  phase: number;
  alpha: number;
}

export class IcelandScene implements SceneModule {
  public readonly id = "iceland" as const;

  private horizonCache = document.createElement("canvas");
  private snow: SnowFlake[] = [];
  private scale = 1;
  private cabinX = 0;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.58, 1.15);
    this.cabinX = width * 0.78;
    const rng = makeSeededRandom(6661);

    const snowCount = quality === "high" ? 72 : quality === "medium" ? 42 : 20;
    this.snow = [];
    for (let i = 0; i < snowCount; i++) {
      this.snow.push({
        x: rng() * width,
        y: rng() * height,
        r: (0.9 + rng() * 1.9) * this.scale,
        speedY: 16 + rng() * 24,
        drift: 10 + rng() * 14,
        phase: rng() * Math.PI * 2,
        alpha: 0.28 + rng() * 0.45
      });
    }

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderIcelandHorizon(ctx, width, horizonY, this.scale);
    }
  }

  private renderIcelandHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number
  ): void {
    const baseY = horizonY + 1;

    // 1. Distant jagged glacial mountain ridge across horizon
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += Math.max(14, width / 56)) {
      const nx = x / width;
      const ridge =
        (28 +
          Math.pow(Math.abs(Math.sin(nx * 5.2 + 0.6)), 1.3) * 62 +
          Math.sin(nx * 16.0) * 10 +
          (nx > 0.60 ? Math.sin((nx - 0.60) * Math.PI * 2.5) * 44 : 0)) *
        s;
      ctx.lineTo(x, baseY - ridge);
    }
    ctx.lineTo(width, baseY);
    ctx.closePath();
    const backGrad = ctx.createLinearGradient(0, baseY - 110 * s, 0, baseY);
    backGrad.addColorStop(0, "#19303f");
    backGrad.addColorStop(0.55, "#0d1d29");
    backGrad.addColorStop(1, "#061018");
    ctx.fillStyle = backGrad;
    ctx.fill();

    // Soft aurora-tinted snow highlight along distant ridge
    ctx.strokeStyle = "rgba(138, 240, 212, 0.28)";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    for (let x = 0; x <= width; x += Math.max(14, width / 56)) {
      const nx = x / width;
      const ridge =
        (28 +
          Math.pow(Math.abs(Math.sin(nx * 5.2 + 0.6)), 1.3) * 62 +
          Math.sin(nx * 16.0) * 10 +
          (nx > 0.60 ? Math.sin((nx - 0.60) * Math.PI * 2.5) * 44 : 0)) *
        s;
      if (x === 0) ctx.moveTo(x, baseY - ridge);
      else ctx.lineTo(x, baseY - ridge);
    }
    ctx.stroke();

    // 2. Iconic Kirkjufell arrowhead peak (left-center)
    const kx = width * 0.34;
    const kh = 192 * s;
    const kw = 148 * s;

    ctx.beginPath();
    ctx.moveTo(kx - kw, baseY);
    ctx.quadraticCurveTo(kx - kw * 0.62, baseY - kh * 0.26, kx - kw * 0.32, baseY - kh * 0.62);
    ctx.lineTo(kx - 14 * s, baseY - kh * 0.96);
    ctx.lineTo(kx + 8 * s, baseY - kh);
    ctx.lineTo(kx + 22 * s, baseY - kh * 0.88);
    ctx.quadraticCurveTo(kx + kw * 0.42, baseY - kh * 0.46, kx + kw * 0.96, baseY);
    ctx.closePath();

    const kGrad = ctx.createLinearGradient(kx - kw * 0.5, baseY - kh, kx + kw * 0.5, baseY);
    kGrad.addColorStop(0.0, "#1c3645");
    kGrad.addColorStop(0.35, "#0e222e");
    kGrad.addColorStop(1.0, "#050e16");
    ctx.fillStyle = kGrad;
    ctx.fill();

    // Stratified snow ledges on Kirkjufell slopes
    ctx.strokeStyle = "rgba(216, 248, 242, 0.48)";
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(kx - 14 * s, baseY - kh * 0.96);
    ctx.lineTo(kx + 8 * s, baseY - kh);
    ctx.lineTo(kx + 22 * s, baseY - kh * 0.88);
    ctx.stroke();

    ctx.strokeStyle = "rgba(182, 238, 224, 0.26)";
    ctx.lineWidth = 1.4 * s;
    for (const frac of [0.76, 0.60, 0.44, 0.30]) {
      const span = (1 - frac) * kw * 0.72;
      ctx.beginPath();
      ctx.moveTo(kx - span * 0.8, baseY - kh * frac);
      ctx.lineTo(kx - span * 0.1, baseY - kh * (frac - 0.03));
      ctx.moveTo(kx + span * 0.15, baseY - kh * (frac - 0.02));
      ctx.lineTo(kx + span * 0.75, baseY - kh * (frac - 0.05));
      ctx.stroke();
    }

    // 3. Dark basalt shoreline with gentle snow bank
    ctx.fillStyle = "#040b12";
    ctx.fillRect(0, baseY - 6 * s, width, 7 * s);
    ctx.fillStyle = "rgba(188, 232, 226, 0.18)";
    ctx.fillRect(width * 0.05, baseY - 6 * s, width * 0.90, 1.8 * s);

    // 4. Cozy Nordic wooden cabin on the right shore
    const cx = this.cabinX;
    const cw = 30 * s;
    const ch = 16 * s;
    ctx.fillStyle = "#0b141c";
    ctx.fillRect(cx - cw * 0.5, baseY - 6 * s - ch, cw, ch);
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.62, baseY - 6 * s - ch + 1);
    ctx.lineTo(cx, baseY - 6 * s - ch - 13 * s);
    ctx.lineTo(cx + cw * 0.62, baseY - 6 * s - ch + 1);
    ctx.closePath();
    ctx.fillStyle = "#0f1c24";
    ctx.fill();
    // Snow cap on cabin roof
    ctx.strokeStyle = "rgba(224, 246, 242, 0.75)";
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(cx - cw * 0.62, baseY - 6 * s - ch + 1);
    ctx.lineTo(cx, baseY - 6 * s - ch - 13 * s);
    ctx.lineTo(cx + cw * 0.62, baseY - 6 * s - ch + 1);
    ctx.stroke();

    // Warm amber cabin windows
    ctx.fillStyle = "rgba(255, 198, 108, 0.92)";
    ctx.fillRect(cx - 9 * s, baseY - 6 * s - 10 * s, 5.5 * s, 5.5 * s);
    ctx.fillRect(cx + 3.5 * s, baseY - 6 * s - 10 * s, 5.5 * s, 5.5 * s);
  }

  private drawAurora(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    timeSec: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    const ribbons = [
      { baseY: horizonY * 0.34, amp: 24, freq: 0.0046, speed: 0.42, height: horizonY * 0.36, alpha: 0.24 },
      { baseY: horizonY * 0.27, amp: 30, freq: 0.0038, speed: -0.34, height: horizonY * 0.32, alpha: 0.19 },
      { baseY: horizonY * 0.40, amp: 18, freq: 0.0056, speed: 0.52, height: horizonY * 0.26, alpha: 0.15 }
    ];

    const step = width < 640 ? 18 : 14;
    for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
      const rb = ribbons[rIdx];
      for (let x = -20; x <= width + 20; x += step) {
        const wave =
          Math.sin(x * rb.freq + timeSec * rb.speed + rIdx * 1.9) * rb.amp +
          Math.sin(x * rb.freq * 2.1 - timeSec * rb.speed * 0.7) * (rb.amp * 0.38);
        const y0 = rb.baseY + wave;
        const curtainH =
          rb.height * (0.68 + 0.32 * Math.sin(x * 0.009 + timeSec * 0.65 + rIdx));
        const shimmer = 0.55 + 0.45 * Math.sin(x * 0.022 + timeSec * 1.35 + rIdx * 2.1);
        const a = rb.alpha * shimmer;

        const g = ctx.createLinearGradient(x, y0, x, y0 - curtainH);
        g.addColorStop(0.0, `rgba(52, 245, 168, ${(a * 0.92).toFixed(3)})`);
        g.addColorStop(0.32, `rgba(44, 212, 255, ${(a * 0.68).toFixed(3)})`);
        g.addColorStop(0.72, `rgba(155, 107, 255, ${(a * 0.28).toFixed(3)})`);
        g.addColorStop(1.0, "rgba(0, 0, 0, 0)");

        ctx.strokeStyle = g;
        ctx.lineWidth = step * 1.45;
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x + Math.sin(timeSec * 0.4 + x * 0.01) * 14, y0 - curtainH);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const pulse = 0.85 + 0.15 * Math.sin(sc.timeSec * 0.7);
    return [
      {
        x: sc.width * 0.36 + sc.parallaxX * 0.22,
        rgb: "52, 245, 168",
        intensity: 0.34 * pulse,
        spread: 195,
        reach: 0.82
      },
      {
        x: sc.width * 0.62 + sc.parallaxX * 0.22,
        rgb: "44, 212, 255",
        intensity: 0.26 * pulse,
        spread: 165,
        reach: 0.72
      },
      {
        x: this.cabinX + sc.parallaxX * 0.22,
        rgb: "255, 198, 108",
        intensity: 0.30,
        spread: 32,
        reach: 0.45
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;

    ctx.save();
    ctx.translate(parallaxX * 0.22, 0);

    // 1. Live undulating Aurora Borealis curtains behind mountain peaks
    this.drawAurora(ctx, width, horizonY, timeSec);

    // 2. Kirkjufell & snowy ridge
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // 3. Subtle emerald aurora bounce tint on the cabin window glow
    const glow = ctx.createRadialGradient(
      this.cabinX,
      horizonY - 12 * this.scale,
      0,
      this.cabinX,
      horizonY - 12 * this.scale,
      44 * this.scale
    );
    glow.addColorStop(0, "rgba(255, 200, 112, 0.28)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(this.cabinX, horizonY - 12 * this.scale, 44 * this.scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, timeSec } = sc;
    ctx.save();
    for (const f of this.snow) {
      const y = (f.y + timeSec * f.speedY) % height;
      const x = (f.x + Math.sin(timeSec * 0.8 + f.phase) * f.drift + width) % width;
      ctx.fillStyle = `rgba(232, 248, 255, ${f.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
