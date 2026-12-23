import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface LaserOrigin {
  x: number;
  y: number;
  rgb: string;
  phase: number;
  baseAngle: number;
}

interface TowerBeacon {
  x: number;
  y: number;
  phase: number;
}

export class HongKongScene implements SceneModule {
  public readonly id = "hongkong" as const;

  private horizonCache = document.createElement("canvas");
  private lasers: LaserOrigin[] = [];
  private beacons: TowerBeacon[] = [];
  private scale = 1;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.58, 1.15);
    this.lasers = [];
    this.beacons = [];

    const rng = makeSeededRandom(1997);
    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderHongKongHorizon(ctx, width, horizonY, this.scale, rng);
    }
  }

  private renderHongKongHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;

    // 1. Victoria Peak mountainous backdrop
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += Math.max(16, width / 44)) {
      const nx = x / width;
      const h =
        (Math.sin(nx * Math.PI) * 98 +
          Math.sin(nx * 7.2 + 0.8) * 18 +
          Math.cos(nx * 13.4) * 8 +
          38) *
        s;
      ctx.lineTo(x, baseY - h);
    }
    ctx.lineTo(width, baseY);
    ctx.closePath();
    ctx.fillStyle = "#070c1c";
    ctx.fill();

    // 2. Dense Hong Kong Island skyline
    const count = width < 640 ? 28 : 48;
    const neonColors = [
      "rgba(96, 232, 255, 0.62)",
      "rgba(255, 118, 198, 0.56)",
      "rgba(255, 220, 128, 0.58)",
      "rgba(104, 248, 192, 0.54)"
    ];
    for (let i = 0; i < count; i++) {
      const nx = 0.01 + (i / count) * 0.98;
      if (Math.abs(nx - 0.56) < 0.045 || Math.abs(nx - 0.34) < 0.04) continue;
      const bx = nx * width;
      const bw = (18 + rng() * 24) * s;
      const peakWeight = 0.55 + Math.sin(nx * Math.PI) * 0.65;
      const bh = (42 + rng() * 118 * peakWeight) * s;
      const by = baseY - bh;

      const bg = ctx.createLinearGradient(bx, by, bx + bw, baseY);
      bg.addColorStop(0, "#141d38");
      bg.addColorStop(1, "#050916");
      ctx.fillStyle = bg;
      ctx.fillRect(bx, by, bw, bh);

      // Rooftop neon trim
      const nc = neonColors[Math.floor(rng() * neonColors.length)];
      ctx.fillStyle = nc;
      ctx.fillRect(bx + 1.5 * s, by + 1.5 * s, bw - 3 * s, 2.2 * s);

      // Dense city windows
      const cols = Math.max(2, Math.floor(bw / (5.2 * s)));
      const rows = Math.max(3, Math.floor(bh / (7.6 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.42) {
            ctx.fillStyle =
              rng() < 0.5
                ? "rgba(255, 222, 152, 0.44)"
                : rng() < 0.78
                  ? "rgba(148, 224, 255, 0.38)"
                  : "rgba(255, 148, 206, 0.34)";
            ctx.fillRect(bx + 2.5 + c * 4.8 * s, by + 6 + r * 7.2 * s, 1.9 * s, 2.2 * s);
          }
        }
      }

      if (bh > 110 * s) {
        this.beacons.push({ x: bx + bw * 0.5, y: by - 4 * s, phase: rng() * Math.PI * 2 });
      }
      if (i % 9 === 2) {
        this.lasers.push({
          x: bx + bw * 0.5,
          y: by,
          rgb: i % 2 === 0 ? "88, 232, 255" : "255, 118, 206",
          phase: rng() * Math.PI * 2,
          baseAngle: -Math.PI * 0.5 + (nx < 0.5 ? 0.22 : -0.22)
        });
      }
    }

    // 3. IFC2 iconic tapered skyscraper (left-center)
    const ifcX = width * 0.34;
    const ifcH = 228 * s;
    const ifcGrad = ctx.createLinearGradient(ifcX - 22 * s, baseY - ifcH, ifcX + 22 * s, baseY);
    ifcGrad.addColorStop(0, "#1d3154");
    ifcGrad.addColorStop(1, "#0b1426");
    ctx.fillStyle = ifcGrad;
    ctx.beginPath();
    ctx.moveTo(ifcX - 23 * s, baseY);
    ctx.lineTo(ifcX - 16 * s, baseY - ifcH);
    ctx.lineTo(ifcX + 16 * s, baseY - ifcH);
    ctx.lineTo(ifcX + 23 * s, baseY);
    ctx.closePath();
    ctx.fill();

    // Glowing vertical & stepped crown ribs
    ctx.strokeStyle = "rgba(182, 232, 255, 0.72)";
    ctx.lineWidth = 1.4 * s;
    for (const off of [-10, -3.5, 3.5, 10]) {
      ctx.beginPath();
      ctx.moveTo(ifcX + off * s, baseY);
      ctx.lineTo(ifcX + off * 0.78 * s, baseY - ifcH + 14 * s);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(218, 244, 255, 0.85)";
    ctx.fillRect(ifcX - 17 * s, baseY - ifcH, 34 * s, 3 * s);
    this.beacons.push({ x: ifcX, y: baseY - ifcH - 12 * s, phase: 0.4 });
    this.lasers.push({ x: ifcX, y: baseY - ifcH, rgb: "255, 224, 134", phase: 0.2, baseAngle: -1.35 });

    // 4. Bank of China Tower — iconic triangular X-braced prism (center-right)
    const bocX = width * 0.56;
    const bocH = 216 * s;
    const bocW = 24 * s;
    const bocGrad = ctx.createLinearGradient(bocX - bocW, baseY - bocH, bocX + bocW, baseY);
    bocGrad.addColorStop(0, "#1c2b48");
    bocGrad.addColorStop(1, "#091022");
    ctx.fillStyle = bocGrad;
    ctx.beginPath();
    ctx.moveTo(bocX - bocW, baseY);
    ctx.lineTo(bocX - bocW, baseY - bocH * 0.72);
    ctx.lineTo(bocX, baseY - bocH);
    ctx.lineTo(bocX + bocW, baseY - bocH * 0.62);
    ctx.lineTo(bocX + bocW, baseY);
    ctx.closePath();
    ctx.fill();

    // Signature illuminated white-blue X-truss diagonal lighting
    ctx.strokeStyle = "rgba(216, 242, 255, 0.88)";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    // Outer frame
    ctx.moveTo(bocX - bocW, baseY);
    ctx.lineTo(bocX - bocW, baseY - bocH * 0.72);
    ctx.lineTo(bocX, baseY - bocH);
    ctx.lineTo(bocX + bocW, baseY - bocH * 0.62);
    ctx.lineTo(bocX + bocW, baseY);
    // Diagonal X braces
    const bands = 4;
    for (let i = 0; i < bands; i++) {
      const y0 = baseY - (i / bands) * bocH * 0.62;
      const y1 = baseY - ((i + 1) / bands) * bocH * 0.62;
      ctx.moveTo(bocX - bocW, y0);
      ctx.lineTo(bocX + bocW, y1);
      ctx.moveTo(bocX + bocW, y0);
      ctx.lineTo(bocX - bocW, y1);
    }
    ctx.stroke();

    // Twin antenna spires atop Bank of China Tower
    ctx.strokeStyle = "#eaf6ff";
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(bocX, baseY - bocH);
    ctx.lineTo(bocX, baseY - bocH - 28 * s);
    ctx.stroke();
    this.beacons.push({ x: bocX, y: baseY - bocH - 28 * s, phase: 1.7 });
    this.lasers.push({ x: bocX, y: baseY - bocH, rgb: "102, 246, 255", phase: 1.4, baseAngle: -1.72 });

    // 5. Central Plaza triangular spire
    const cpX = width * 0.72;
    const cpH = 198 * s;
    ctx.fillStyle = "#121f3a";
    ctx.fillRect(cpX - 15 * s, baseY - cpH * 0.85, 30 * s, cpH * 0.85);
    ctx.beginPath();
    ctx.moveTo(cpX - 14 * s, baseY - cpH * 0.85);
    ctx.lineTo(cpX, baseY - cpH);
    ctx.lineTo(cpX + 14 * s, baseY - cpH * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 198, 128, 0.72)";
    ctx.lineWidth = 1.4 * s;
    ctx.stroke();
    this.beacons.push({ x: cpX, y: baseY - cpH - 12 * s, phase: 2.3 });

    // Harborfront neon promenade glow strip
    ctx.fillStyle = "rgba(255, 178, 224, 0.32)";
    ctx.fillRect(0, baseY - 2.6 * s, width, 2.6 * s);
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: sc.width * 0.34 + sc.parallaxX * 0.3,
        rgb: "152, 220, 255",
        intensity: 0.44,
        spread: 88,
        reach: 0.78
      },
      {
        x: sc.width * 0.56 + sc.parallaxX * 0.3,
        rgb: "112, 242, 255",
        intensity: 0.46,
        spread: 84,
        reach: 0.82
      },
      {
        x: sc.width * 0.72 + sc.parallaxX * 0.3,
        rgb: "255, 134, 206",
        intensity: 0.36,
        spread: 96,
        reach: 0.66
      },
      {
        x: sc.width * 0.16 + sc.parallaxX * 0.3,
        rgb: "255, 214, 132",
        intensity: 0.28,
        spread: 74,
        reach: 0.52
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;

    ctx.save();
    ctx.translate(parallaxX * 0.3, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Symphony of Lights sweeping rooftop laser beams
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of this.lasers) {
      const angle = l.baseAngle + Math.sin(timeSec * 0.42 + l.phase) * 0.34;
      const len = 320 * s;
      const ex = l.x + Math.cos(angle) * len;
      const ey = l.y + Math.sin(angle) * len;
      const bg = ctx.createLinearGradient(l.x, l.y, ex, ey);
      bg.addColorStop(0, `rgba(${l.rgb}, 0.24)`);
      bg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.strokeStyle = bg;
      ctx.lineWidth = 8.5 * s;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();

    // Blinking beacons
    for (const b of this.beacons) {
      const p = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 3.0 + b.phase), 4);
      if (p < 0.08) continue;
      ctx.fillStyle = `rgba(255, 92, 92, ${(p * 0.94).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.1 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;

    // Aqua Luna classic red-sailed junk boat cruising Victoria Harbour
    const cycle = (timeSec * 0.014 + 0.25) % 1;
    const bx = width * (1.12 - cycle * 1.24) + parallaxX * 0.65;
    const by = horizonY + (height - horizonY) * 0.34 + Math.sin(timeSec * 1.8) * 1.6;

    ctx.save();
    // Subtle wake trail
    ctx.strokeStyle = "rgba(186, 224, 255, 0.20)";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(bx + 32 * s, by + 2 * s);
    ctx.lineTo(bx + 82 * s, by + 4 * s);
    ctx.stroke();

    // Three ribbed crimson Chinese junk sails
    const sails = [
      { ox: -16, w: 15, h: 32 },
      { ox: 0, w: 19, h: 42 },
      { ox: 16, w: 14, h: 28 }
    ];
    for (const sl of sails) {
      const sx = bx + sl.ox * s;
      ctx.beginPath();
      ctx.moveTo(sx - sl.w * 0.45 * s, by - 6 * s);
      ctx.quadraticCurveTo(sx - sl.w * 0.72 * s, by - sl.h * 0.52 * s, sx - sl.w * 0.28 * s, by - sl.h * s);
      ctx.lineTo(sx + sl.w * 0.48 * s, by - sl.h * 0.88 * s);
      ctx.quadraticCurveTo(sx + sl.w * 0.22 * s, by - sl.h * 0.42 * s, sx + sl.w * 0.42 * s, by - 6 * s);
      ctx.closePath();
      ctx.fillStyle = "rgba(168, 30, 44, 0.90)";
      ctx.fill();
      ctx.strokeStyle = "rgba(68, 12, 18, 0.8)";
      ctx.lineWidth = 0.9 * s;
      ctx.stroke();

      // Bamboo sail battens
      for (let r = 1; r <= 4; r++) {
        const ry = by - 6 * s - (sl.h - 8) * (r / 5) * s;
        ctx.beginPath();
        ctx.moveTo(sx - sl.w * 0.5 * s, ry);
        ctx.lineTo(sx + sl.w * 0.35 * s, ry + 1.5 * s);
        ctx.stroke();
      }
    }

    // Wooden hull silhouette
    ctx.beginPath();
    ctx.moveTo(bx - 32 * s, by - 5 * s);
    ctx.lineTo(bx + 34 * s, by - 6 * s);
    ctx.lineTo(bx + 26 * s, by + 3 * s);
    ctx.lineTo(bx - 24 * s, by + 3 * s);
    ctx.closePath();
    ctx.fillStyle = "#0b0d14";
    ctx.fill();

    // Warm golden cabin lanterns
    for (const lx of [-18, -4, 10, 22]) {
      ctx.fillStyle = "rgba(255, 212, 124, 0.9)";
      ctx.beginPath();
      ctx.arc(bx + lx * s, by - 3 * s, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
