import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface TowerBeacon {
  x: number;
  y: number;
  phase: number;
}

export class DubaiScene implements SceneModule {
  public readonly id = "dubai" as const;

  private horizonCache = document.createElement("canvas");
  private beacons: TowerBeacon[] = [];
  private scale = 1;
  private burjH = 304;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.60, 1.18);
    this.burjH = 304 * this.scale;

    const rng = makeSeededRandom(2010);
    this.beacons = [];

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderDubaiHorizon(ctx, width, horizonY, this.scale, rng);
    }
  }

  private renderDubaiHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;
    const cx = width * 0.50;
    const bkH = this.burjH;

    // 1. Dense multi-layer Downtown Dubai luxury skyline (no fence-post gaps)
    for (let i = 0; i < 32; i++) {
      const nx = 0.02 + (i / 32) * 0.96;
      if (Math.abs(nx - 0.5) < 0.055) continue;
      const bx = nx * width;
      const bw = (28 + rng() * 32) * s;
      const distCenter = Math.abs(nx - 0.5);
      const bh = (38 + rng() * 92 * (1 - distCenter * 0.65)) * s;
      ctx.fillStyle = "#091224";
      ctx.fillRect(bx, baseY - bh, bw, bh);
    }

    const count = width < 640 ? 24 : 42;
    for (let i = 0; i < count; i++) {
      const nx = 0.04 + (i / count) * 0.92;
      if (Math.abs(nx - 0.5) < 0.058) continue;
      const distCenter = Math.abs(nx - 0.5);
      const bx = nx * width;
      const bw = (22 + rng() * 22) * s;
      const bh = (40 + rng() * 114 * (1 - distCenter * 0.78)) * s;
      const by = baseY - bh;

      const tg = ctx.createLinearGradient(bx, by, bx + bw, baseY);
      tg.addColorStop(0, "#14223d");
      tg.addColorStop(1, "#060c1a");
      ctx.fillStyle = tg;
      ctx.fillRect(bx, by, bw, bh);

      // Slanted architectural crown on select towers
      if (rng() < 0.45) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + bw, by - 14 * s);
        ctx.lineTo(bx + bw, by);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp vertical LED accent stripe
      const isCool = rng() < 0.52;
      ctx.fillStyle = isCool ? "rgba(128, 212, 255, 0.58)" : "rgba(255, 216, 138, 0.55)";
      ctx.fillRect(bx + bw * 0.48, by + 4, 1.5 * s, bh - 8);

      // Luxury residential window clusters
      const cols = Math.max(2, Math.floor(bw / (5.8 * s)));
      const rows = Math.max(3, Math.floor(bh / (8.2 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.34) {
            ctx.fillStyle = rng() < 0.6 ? "rgba(255, 224, 162, 0.40)" : "rgba(176, 224, 255, 0.34)";
            ctx.fillRect(bx + 2.5 + c * 5.2 * s, by + 6 + r * 7.8 * s, 2 * s, 2.4 * s);
          }
        }
      }

      if (bh > 84 * s) {
        this.beacons.push({ x: bx + bw * 0.5, y: by - 4 * s, phase: rng() * Math.PI * 2 });
      }
    }

    // Dual-tower illuminated skybridge silhouette on left flank (Address Sky View inspired)
    const sbX = width * 0.27;
    const sbH = 128 * s;
    ctx.fillStyle = "#0a1326";
    ctx.fillRect(sbX - 24 * s, baseY - sbH, 14 * s, sbH);
    ctx.fillRect(sbX + 10 * s, baseY - sbH, 14 * s, sbH);
    // Glowing skybridge connecting towers
    ctx.fillStyle = "rgba(196, 232, 255, 0.72)";
    ctx.fillRect(sbX - 22 * s, baseY - sbH + 22 * s, 44 * s, 4 * s);

    // 2. Burj Khalifa iconic multi-tiered spiraling setbacks
    const bGlow = ctx.createRadialGradient(cx, baseY - bkH * 0.46, 10, cx, baseY - bkH * 0.46, 175 * s);
    bGlow.addColorStop(0.0, "rgba(182, 220, 255, 0.26)");
    bGlow.addColorStop(0.48, "rgba(104, 152, 228, 0.08)");
    bGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = bGlow;
    ctx.beginPath();
    ctx.arc(cx, baseY - bkH * 0.46, 175 * s, 0, Math.PI * 2);
    ctx.fill();

    // Detailed asymmetric spiral tiers
    const tiers = [
      { left: -27, right: 27, h: 0.16 },
      { left: -22, right: 24, h: 0.28 },
      { left: -20, right: 18, h: 0.39 },
      { left: -14, right: 15, h: 0.50 },
      { left: -12, right: 10, h: 0.61 },
      { left: -8, right: 8, h: 0.72 },
      { left: -5, right: 5.5, h: 0.82 },
      { left: -3, right: 3, h: 0.90 }
    ];

    for (const t of tiers) {
      const th = t.h * bkH;
      const g = ctx.createLinearGradient(cx + t.left * s, baseY - th, cx + t.right * s, baseY);
      g.addColorStop(0.0, "#1c2d4e");
      g.addColorStop(0.5, "#0d172c");
      g.addColorStop(1.0, "#223456");
      ctx.fillStyle = g;
      ctx.fillRect(cx + t.left * s, baseY - th, (t.right - t.left) * s, th);

      // Subtle mechanical floor horizontal band
      ctx.fillStyle = "rgba(218, 240, 255, 0.38)";
      ctx.fillRect(cx + t.left * s, baseY - th + 1, (t.right - t.left) * s, 1.4 * s);
    }

    // Telescopic needle pinnacle spire
    ctx.strokeStyle = "#f0f7ff";
    ctx.lineWidth = 1.9 * s;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - bkH * 0.90);
    ctx.lineTo(cx, baseY - bkH);
    ctx.stroke();

    // Blinking aviation beacons at Burj pinnacle and setback shoulders
    this.beacons.push({ x: cx, y: baseY - bkH, phase: 0 });
    this.beacons.push({ x: cx, y: baseY - bkH * 0.72, phase: 1.5 });
    this.beacons.push({ x: cx, y: baseY - bkH * 0.50, phase: 0.8 });

    // Waterfront promenade glow strip
    ctx.fillStyle = "rgba(255, 224, 152, 0.38)";
    ctx.fillRect(width * 0.14, baseY - 2.5 * s, width * 0.72, 2.5 * s);
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: sc.width * 0.50 + sc.parallaxX * 0.30,
        rgb: "184, 218, 255",
        intensity: 0.54,
        spread: 64,
        reach: 0.86
      },
      {
        x: sc.width * 0.50 + sc.parallaxX * 0.30,
        rgb: "255, 214, 146",
        intensity: 0.24,
        spread: 138,
        reach: 0.48
      },
      {
        x: sc.width * 0.27 + sc.parallaxX * 0.30,
        rgb: "148, 210, 255",
        intensity: 0.32,
        spread: 62,
        reach: 0.56
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;
    const baseY = horizonY + 1;
    const cx = width * 0.50;
    const bkH = this.burjH;

    ctx.save();
    ctx.translate(parallaxX * 0.30, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // 1. Animated vertical LED light show shimmering up Burj Khalifa
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    // Subtle dynamic firework rim glow across upper Burj setbacks
    if (sc.skyFlash > 0.08) {
      const bg = ctx.createRadialGradient(cx, baseY - bkH * 0.62, 6, cx, baseY - bkH * 0.62, 128 * s);
      bg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.16).toFixed(3)})`);
      bg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, baseY - bkH * 0.62, 128 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    const ledBands = 14;
    for (let i = 0; i < ledBands; i++) {
      const t = i / ledBands;
      const y = baseY - (0.06 + t * 0.84) * bkH;
      const wave = 0.5 + 0.5 * Math.sin(timeSec * 3.0 - t * 9.0);
      const halfW = (1 - t * 0.86) * 18 * s;

      ctx.strokeStyle =
        sc.skyFlash > 0.14
          ? `rgba(${sc.skyFlashRgb}, ${(0.24 + wave * 0.46).toFixed(3)})`
          : `rgba(218, 240, 255, ${(0.18 + wave * 0.58).toFixed(3)})`;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, y);
      ctx.lineTo(cx + halfW, y);
      ctx.stroke();
    }

    // Center vertical spine shimmer
    const spineShimmer = 0.55 + 0.45 * Math.sin(timeSec * 2.4);
    ctx.strokeStyle = `rgba(228, 244, 255, ${(0.45 * spineShimmer).toFixed(3)})`;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - 10 * s);
    ctx.lineTo(cx, baseY - bkH * 0.92);
    ctx.stroke();
    ctx.restore();

    // 2. Blinking red aircraft warning beacons
    for (const b of this.beacons) {
      const blink = Math.pow(Math.max(0, Math.sin(timeSec * 2.8 + b.phase)), 14);
      if (blink < 0.2) continue;
      ctx.fillStyle = `rgba(255, 68, 68, ${blink.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 1.9 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Choreographed Dubai Fountain sweeping curved parabolic water arcs over Burj Lake
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    // Soft wide feathered ambient fountain mist glow (no abrupt horizontal edge)
    const fBaseGlow = ctx.createRadialGradient(cx, baseY + 10, 6, cx, baseY + 4, sc.width * 0.34);
    fBaseGlow.addColorStop(0.0, "rgba(255, 224, 152, 0.14)");
    fBaseGlow.addColorStop(0.45, "rgba(180, 212, 255, 0.05)");
    fBaseGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = fBaseGlow;
    ctx.fillRect(0, Math.max(0, baseY - 120 * s), width, 122 * s);

    // Sweeping parabolic arcs fanning outward gracefully from 5 nozzles
    const nozzleClusters = [0.30, 0.40, 0.50, 0.60, 0.70];
    nozzleClusters.forEach((nx, cIdx) => {
      const x0 = nx * width;
      const isCenter = cIdx === 2;
      const jetsInCluster = isCenter ? 7 : 5;
      const pulse = 0.45 + 0.55 * Math.pow(Math.max(0, Math.sin(timeSec * 1.15 - Math.abs(cIdx - 2) * 0.85)), 1.4);

      for (let k = 0; k < jetsInCluster; k++) {
        const spreadU = (k / (jetsInCluster - 1)) * 2 - 1; // -1..1
        const arcH = (isCenter ? 68 : 48) * s * pulse * (1 - Math.abs(spreadU) * 0.26);
        const arcSpan = spreadU * (isCenter ? 72 : 54) * s * (0.75 + 0.25 * Math.sin(timeSec * 0.9 + cIdx));
        const sway = Math.sin(timeSec * 0.75 + cIdx + k * 0.5) * 6 * s;

        const ctrlX = x0 + arcSpan * 0.45 + sway;
        const ctrlY = baseY - arcH * 1.35;
        const endX = x0 + arcSpan + sway * 1.4;
        const endY = baseY - arcH * 0.14;

        const jg = ctx.createLinearGradient(x0, baseY, endX, baseY - arcH);
        jg.addColorStop(0.0, `rgba(255, 240, 198, ${(0.34 * pulse).toFixed(3)})`);
        jg.addColorStop(0.55, `rgba(220, 238, 255, ${(0.22 * pulse).toFixed(3)})`);
        jg.addColorStop(1.0, "rgba(255, 255, 255, 0)");

        ctx.strokeStyle = jg;
        ctx.lineWidth = (isCenter ? 2.1 : 1.6) * s;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x0, baseY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
        ctx.stroke();

        // Delicate sparkling apex spray droplet
        const peakX = (x0 + 2 * ctrlX + endX) * 0.25;
        const peakY = (baseY + 2 * ctrlY + endY) * 0.25;
        ctx.fillStyle = `rgba(255, 250, 232, ${(pulse * 0.36).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(peakX, peakY, 1.3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    // Soft horizontal lake-surface shimmer mist where Dubai Fountain arcs meet Burj Lake
    const lakeMist = ctx.createRadialGradient(cx, baseY - 2, 10, cx, baseY - 2, width * 0.28);
    lakeMist.addColorStop(0, "rgba(232, 242, 255, 0.16)");
    lakeMist.addColorStop(0.6, "rgba(255, 224, 152, 0.06)");
    lakeMist.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = lakeMist;
    ctx.beginPath();
    ctx.ellipse(cx, baseY - 2, width * 0.28, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }
}
