import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

export class SingaporeScene implements SceneModule {
  public readonly id = "singapore" as const;

  private horizonCache = document.createElement("canvas");
  private scale = 1;
  private flyerX = 0;
  private flyerY = 0;
  private flyerR = 0;
  private mbsX = 0;
  private mbsTopY = 0;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.58, 1.15);
    const s = this.scale;
    const baseY = horizonY + 1;

    this.mbsX = width * 0.56;
    this.mbsTopY = baseY - 178 * s;
    this.flyerX = width * 0.84;
    this.flyerR = 64 * s;
    this.flyerY = baseY - 76 * s;

    const rng = makeSeededRandom(20102);
    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderSingaporeHorizon(ctx, width, horizonY, s, rng);
    }
  }

  private renderSingaporeHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;

    // 1. Raffles Place / Marina Bay CBD skyline on the left flank
    const cbdCount = width < 640 ? 12 : 20;
    for (let i = 0; i < cbdCount; i++) {
      const nx = 0.02 + (i / cbdCount) * 0.30;
      const bx = nx * width;
      const bw = (20 + rng() * 24) * s;
      const bh = (52 + rng() * 116 * Math.sin((nx / 0.34) * Math.PI)) * s;
      const by = baseY - bh;

      const bg = ctx.createLinearGradient(bx, by, bx + bw, baseY);
      bg.addColorStop(0, "#142642");
      bg.addColorStop(1, "#070f1e");
      ctx.fillStyle = bg;
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = rng() < 0.5 ? "rgba(136, 214, 255, 0.45)" : "rgba(255, 218, 146, 0.42)";
      ctx.fillRect(bx + 2 * s, by + 2 * s, bw - 4 * s, 2 * s);

      const cols = Math.max(2, Math.floor(bw / (5.6 * s)));
      const rows = Math.max(3, Math.floor(bh / (8.4 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.38) {
            ctx.fillStyle =
              rng() < 0.55 ? "rgba(255, 224, 158, 0.42)" : "rgba(154, 222, 255, 0.36)";
            ctx.fillRect(bx + 2.5 + c * 5.0 * s, by + 6 + r * 7.8 * s, 2 * s, 2.5 * s);
          }
        }
      }
    }

    // 2. ArtScience Museum iconic lotus-petal silhouette (center-left)
    const amX = width * 0.38;
    const petals = [-0.88, -0.58, -0.28, 0.02, 0.32, 0.62, 0.9];
    for (const p of petals) {
      const len = (p === 0.02 ? 42 : 34 + (1 - Math.abs(p)) * 8) * s;
      const tipX = amX + p * 36 * s;
      const tipY = baseY - len;
      ctx.beginPath();
      ctx.moveTo(amX - 5 * s, baseY);
      ctx.quadraticCurveTo(amX + p * 18 * s, baseY - len * 0.45, tipX, tipY);
      ctx.quadraticCurveTo(amX + p * 26 * s + 6 * s, baseY - len * 0.25, amX + 6 * s, baseY);
      ctx.closePath();
      ctx.fillStyle = "#1d344e";
      ctx.fill();
      ctx.strokeStyle = "rgba(182, 226, 255, 0.5)";
      ctx.lineWidth = 1.0 * s;
      ctx.stroke();
    }

    // 3. Merlion small silhouette on left promenade
    const mlX = width * 0.16;
    ctx.fillStyle = "#dceeff";
    ctx.beginPath();
    ctx.moveTo(mlX - 4 * s, baseY);
    ctx.quadraticCurveTo(mlX - 5 * s, baseY - 14 * s, mlX + 2 * s, baseY - 18 * s);
    ctx.quadraticCurveTo(mlX + 6 * s, baseY - 14 * s, mlX + 5 * s, baseY);
    ctx.closePath();
    ctx.fill();

    // 4. Marina Bay Sands — iconic 3 curved towers + cantilevered SkyPark boat deck
    const mx = this.mbsX;
    const topY = this.mbsTopY;
    const mbsGlow = ctx.createRadialGradient(mx, topY + 62 * s, 10, mx, topY + 62 * s, 195 * s);
    mbsGlow.addColorStop(0.0, "rgba(255, 212, 134, 0.24)");
    mbsGlow.addColorStop(0.45, "rgba(116, 198, 255, 0.10)");
    mbsGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = mbsGlow;
    ctx.beginPath();
    ctx.arc(mx, topY + 62 * s, 195 * s, 0, Math.PI * 2);
    ctx.fill();

    const towerOffsets = [-64 * s, 0, 64 * s];
    for (const off of towerOffsets) {
      const tx = mx + off;
      const g = ctx.createLinearGradient(tx - 20 * s, topY, tx + 20 * s, baseY);
      g.addColorStop(0, "#1c2e4a");
      g.addColorStop(0.5, "#0f1b30");
      g.addColorStop(1, "#223656");
      ctx.fillStyle = g;

      // Sweeping flared pair of legs per tower
      ctx.beginPath();
      ctx.moveTo(tx - 24 * s, baseY);
      ctx.quadraticCurveTo(tx - 15 * s, baseY - 95 * s, tx - 14 * s, topY + 6 * s);
      ctx.lineTo(tx + 14 * s, topY + 6 * s);
      ctx.quadraticCurveTo(tx + 15 * s, baseY - 95 * s, tx + 24 * s, baseY);
      ctx.closePath();
      ctx.fill();

      // Lit hotel facade window rows
      for (let r = 0; r < 16; r++) {
        const fy = topY + 18 * s + r * 9.5 * s;
        const fw = (11 + (r / 16) * 5) * s;
        ctx.fillStyle =
          r % 2 === 0 ? "rgba(255, 224, 156, 0.42)" : "rgba(168, 220, 255, 0.28)";
        ctx.fillRect(tx - fw, fy, fw * 2, 2.2 * s);
      }
    }

    // Sweeping Sands SkyPark boat deck crowning all 3 towers
    ctx.beginPath();
    ctx.moveTo(mx - 126 * s, topY - 4 * s); // cantilevered bow on left
    ctx.quadraticCurveTo(mx - 42 * s, topY - 10 * s, mx + 98 * s, topY - 2 * s);
    ctx.lineTo(mx + 92 * s, topY + 12 * s);
    ctx.quadraticCurveTo(mx - 42 * s, topY + 8 * s, mx - 112 * s, topY + 10 * s);
    ctx.closePath();
    ctx.fillStyle = "#1a2b46";
    ctx.fill();

    // Glowing gold rim on SkyPark edge + lush rooftop infinity-pool cyan glint
    ctx.strokeStyle = "rgba(255, 224, 148, 0.85)";
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(mx - 124 * s, topY - 3 * s);
    ctx.quadraticCurveTo(mx - 42 * s, topY - 9 * s, mx + 96 * s, topY - 1 * s);
    ctx.stroke();

    ctx.fillStyle = "rgba(116, 232, 255, 0.72)";
    ctx.fillRect(mx - 72 * s, topY - 4 * s, 94 * s, 2.2 * s);

    // 5. Singapore Flyer A-frame support legs & outer ring
    const fx = this.flyerX;
    const fy = this.flyerY;
    const fr = this.flyerR;
    ctx.strokeStyle = "#1d324d";
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(fx - 26 * s, baseY);
    ctx.lineTo(fx, fy);
    ctx.lineTo(fx + 26 * s, baseY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(168, 222, 255, 0.55)";
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 218, 148, 0.35)";
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(fx, fy, fr * 0.88, 0, Math.PI * 2);
    ctx.stroke();

    // Waterfront promenade glow strip
    ctx.fillStyle = "rgba(255, 220, 148, 0.36)";
    ctx.fillRect(width * 0.04, baseY - 2.4 * s, width * 0.92, 2.4 * s);
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: this.mbsX + sc.parallaxX * 0.28,
        rgb: "255, 212, 132",
        intensity: 0.52,
        spread: 118,
        reach: 0.84
      },
      {
        x: this.mbsX + sc.parallaxX * 0.28,
        rgb: "112, 214, 255",
        intensity: 0.32,
        spread: 86,
        reach: 0.62
      },
      {
        x: sc.width * 0.16 + sc.parallaxX * 0.28,
        rgb: "152, 216, 255",
        intensity: 0.30,
        spread: 92,
        reach: 0.56
      },
      {
        x: this.flyerX + sc.parallaxX * 0.28,
        rgb: "148, 228, 255",
        intensity: 0.34,
        spread: 54,
        reach: 0.62
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;
    const baseY = horizonY + 1;

    ctx.save();
    ctx.translate(parallaxX * 0.28, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Animated Spectra laser beams sweeping gently from Marina Bay Sands SkyPark
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const beams = [
      { ox: -92 * s, angle: -1.15 + Math.sin(timeSec * 0.38) * 0.34, rgb: "94, 224, 255" },
      { ox: -18 * s, angle: -1.55 + Math.sin(timeSec * 0.31 + 1.2) * 0.30, rgb: "255, 220, 132" },
      { ox: 64 * s, angle: -1.92 + Math.sin(timeSec * 0.42 + 2.4) * 0.32, rgb: "120, 248, 220" }
    ];
    for (const b of beams) {
      const len = 340 * s;
      const sx = this.mbsX + b.ox;
      const sy = this.mbsTopY - 2 * s;
      const ex = sx + Math.cos(b.angle) * len;
      const ey = sy + Math.sin(b.angle) * len;
      const bg = ctx.createLinearGradient(sx, sy, ex, ey);
      bg.addColorStop(0, `rgba(${b.rgb}, 0.22)`);
      bg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.strokeStyle = bg;
      ctx.lineWidth = 10 * s;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();

    // Merlion gentle illuminated water-spout arc
    const mlX = width * 0.16;
    ctx.save();
    ctx.strokeStyle = `rgba(182, 232, 255, ${(0.42 + 0.16 * Math.sin(timeSec * 6)).toFixed(3)})`;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(mlX + 4 * s, baseY - 14 * s);
    ctx.quadraticCurveTo(mlX + 18 * s, baseY - 18 * s, mlX + 26 * s, baseY);
    ctx.stroke();
    ctx.restore();

    // Rotating Singapore Flyer capsules & spokes
    const fx = this.flyerX;
    const fy = this.flyerY;
    const fr = this.flyerR;
    const rot = timeSec * 0.06;
    const capsuleCount = 24;
    for (let i = 0; i < capsuleCount; i++) {
      const a = rot + (i / capsuleCount) * Math.PI * 2;
      const cx = fx + Math.cos(a) * fr;
      const cy = fy + Math.sin(a) * fr;
      if (i % 2 === 0) {
        ctx.strokeStyle = "rgba(148, 210, 255, 0.20)";
        ctx.lineWidth = 0.8 * s;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
      ctx.fillStyle = i % 3 === 0 ? "rgba(255, 226, 152, 0.90)" : "rgba(148, 232, 255, 0.86)";
      ctx.beginPath();
      ctx.arc(cx, cy, 2.0 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
