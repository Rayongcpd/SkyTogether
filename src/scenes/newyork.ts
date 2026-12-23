import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface Beacon {
  x: number;
  y: number;
  phase: number;
}

interface HarborFerry {
  xNorm: number;
  speed: number;
  dir: 1 | -1;
  depth: number;
}

export class NewYorkScene implements SceneModule {
  public readonly id = "newyork" as const;

  private horizonCache = document.createElement("canvas");
  private beacons: Beacon[] = [];
  private ferries: HarborFerry[] = [];
  private scale = 1;
  private libertyX = 180;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.60, 1.18);
    this.libertyX = width * 0.145;

    const rng = makeSeededRandom(1776);
    this.beacons = [];

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderNYHorizon(ctx, width, horizonY, this.scale, rng);
    }

    this.ferries = [
      { xNorm: 0.34, speed: 0.014, dir: 1, depth: 0.24 },
      { xNorm: 0.80, speed: 0.010, dir: -1, depth: 0.16 }
    ];
  }

  private renderNYHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;
    const isMobile = width < 640;

    // Subtle Lower Manhattan warm atmospheric haze
    const haze = ctx.createLinearGradient(0, baseY - 120 * s, 0, baseY);
    haze.addColorStop(0, "rgba(255, 198, 126, 0)");
    haze.addColorStop(1, "rgba(255, 190, 114, 0.11)");
    ctx.fillStyle = haze;
    ctx.fillRect(width * 0.24, baseY - 120 * s, width * 0.76, 120 * s);

    // 1. Dense multi-depth Lower Manhattan Skyline (background haze layer + crisp foreground canyon)
    // Background distant towers filling gaps
    for (let i = 0; i < 36; i++) {
      const bx = width * (0.24 + (i / 36) * 0.78);
      const bw = (28 + rng() * 30) * s;
      const bh = (36 + rng() * 98) * s;
      ctx.fillStyle = "#0d162a";
      ctx.fillRect(bx, baseY - bh, bw, bh);
    }

    const count = isMobile ? 34 : 58;
    const wtcIdx = Math.floor(count * 0.28);
    const empireIdx = Math.floor(count * 0.62);
    const chryslerIdx = Math.floor(count * 0.76);

    for (let i = 0; i < count; i++) {
      const nx = 0.25 + (i / count) * 0.75;
      const bx = nx * width;
      const isWTC = i === wtcIdx;
      const isEmpire = i === empireIdx;
      const isChrysler = i === chryslerIdx;

      const bw = (isWTC ? 40 : isEmpire ? 36 : isChrysler ? 28 : 22 + rng() * 24) * s;
      const bh = (isWTC ? 204 : isEmpire ? 182 : isChrysler ? 168 : 48 + rng() * 96) * s;
      const by = baseY - bh;

      if (isWTC) {
        // One World Trade Center (chamfered reflective glass facets)
        const wg = ctx.createLinearGradient(bx, by, bx + bw, baseY);
        wg.addColorStop(0, "#1d3150");
        wg.addColorStop(0.5, "#0d1a2e");
        wg.addColorStop(1, "#07101f");
        ctx.fillStyle = wg;
        ctx.fillRect(bx, by, bw, bh);

        // Diagonal chamfered glass highlight triangle
        ctx.fillStyle = "rgba(154, 206, 255, 0.16)";
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.5, by);
        ctx.lineTo(bx + bw, baseY);
        ctx.lineTo(bx, baseY);
        ctx.closePath();
        ctx.fill();

        // Illuminated communication ring & spire
        ctx.fillStyle = "rgba(218, 240, 255, 0.85)";
        ctx.fillRect(bx + bw * 0.25, by - 5 * s, bw * 0.5, 2.5 * s);
        ctx.strokeStyle = "#e6f2ff";
        ctx.lineWidth = 2.0 * s;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.5, by - 5 * s);
        ctx.lineTo(bx + bw * 0.5, by - 48 * s);
        ctx.stroke();
        this.beacons.push({ x: bx + bw * 0.5, y: by - 48 * s, phase: rng() * Math.PI * 2 });
      } else if (isEmpire) {
        // Empire State Building stepped art-deco profile
        ctx.fillStyle = "#0a1222";
        ctx.fillRect(bx, by + 24 * s, bw, bh - 24 * s);
        ctx.fillRect(bx + bw * 0.14, by, bw * 0.72, 24 * s);
        ctx.fillRect(bx + bw * 0.28, by - 18 * s, bw * 0.44, 18 * s);
        // Warm illuminated crown lights
        ctx.fillStyle = "rgba(255, 224, 152, 0.45)";
        ctx.fillRect(bx + bw * 0.28, by - 18 * s, bw * 0.44, 6 * s);
        ctx.strokeStyle = "#ffe09a";
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.5, by - 18 * s);
        ctx.lineTo(bx + bw * 0.5, by - 46 * s);
        ctx.stroke();
        this.beacons.push({ x: bx + bw * 0.5, y: by - 46 * s, phase: rng() * Math.PI * 2 });
      } else if (isChrysler) {
        // Chrysler Building inspired terraced sunburst arch crown
        ctx.fillStyle = "#0b1322";
        ctx.fillRect(bx, by + 18 * s, bw, bh - 18 * s);
        for (let tier = 0; tier < 3; tier++) {
          const r = bw * (0.48 - tier * 0.11);
          ctx.fillStyle = "#182438";
          ctx.beginPath();
          ctx.arc(bx + bw * 0.5, by + (18 - tier * 7) * s, r, Math.PI, 0);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 240, 198, 0.52)";
          ctx.lineWidth = Math.max(0.7, 1.0 * s);
          ctx.stroke();
        }
        ctx.strokeStyle = "#f2f6ff";
        ctx.lineWidth = 1.4 * s;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.5, by - 4 * s);
        ctx.lineTo(bx + bw * 0.5, by - 26 * s);
        ctx.stroke();
      } else {
        ctx.fillStyle = rng() < 0.5 ? "#070e1c" : "#0b1326";
        ctx.fillRect(bx, by, bw, bh);
        if (rng() < 0.25) {
          this.beacons.push({ x: bx + bw * 0.5, y: by - 2, phase: rng() * Math.PI * 2 });
        }
      }

      // Rich office window grid
      const cols = Math.max(2, Math.floor((bw - 4) / (5.2 * s)));
      const rows = Math.max(3, Math.floor((bh - 8) / (7.5 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.44) {
            const warm = rng() < 0.72;
            ctx.fillStyle = warm
              ? `rgba(255, 224, 156, ${(0.32 + rng() * 0.42).toFixed(2)})`
              : `rgba(176, 218, 255, ${(0.28 + rng() * 0.34).toFixed(2)})`;
            ctx.fillRect(bx + 3 + c * 5.2 * s, by + 6 + r * 7.5 * s, 2.0 * s, 2.8 * s);
          }
        }
      }
    }

    // Battery Park waterfront promenade lamps
    for (let x = width * 0.25; x < width * 0.99; x += 22 * s) {
      ctx.fillStyle = "rgba(255, 224, 156, 0.72)";
      ctx.beginPath();
      ctx.arc(x, baseY - 2, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Statue of Liberty (Liberty Island) — sharper, larger, greener copper patina & island trees
    const lx = this.libertyX;
    const ls = s * 1.24;
    // Soft restrained monument halo
    const lGlow = ctx.createRadialGradient(lx + 10 * ls, baseY - 108 * ls, 2, lx + 10 * ls, baseY - 108 * ls, 36 * ls);
    lGlow.addColorStop(0, "rgba(255, 236, 178, 0.34)");
    lGlow.addColorStop(1, "rgba(255, 190, 96, 0)");
    ctx.fillStyle = lGlow;
    ctx.beginPath();
    ctx.arc(lx + 10 * ls, baseY - 108 * ls, 36 * ls, 0, Math.PI * 2);
    ctx.fill();

    // Liberty Island landmass + tree canopy flanking Fort Wood
    ctx.fillStyle = "#08121a";
    ctx.beginPath();
    ctx.ellipse(lx, baseY + 2, 58 * ls, 14 * ls, 0, Math.PI, 0);
    ctx.fill();
    for (let t = -3; t <= 3; t++) {
      if (Math.abs(t) <= 1) continue;
      ctx.fillStyle = "#0b1a1c";
      ctx.beginPath();
      ctx.arc(lx + t * 14 * ls, baseY - 10 * ls, 8 * ls, 0, Math.PI * 2);
      ctx.fill();
    }

    // Star-shaped Fort Wood base wall
    ctx.fillStyle = "#162230";
    ctx.fillRect(lx - 28 * ls, baseY - 14 * ls, 56 * ls, 16 * ls);

    // Granite architectural pedestal with colonnade uplighting
    const pedGrad = ctx.createLinearGradient(lx - 18 * ls, baseY - 48 * ls, lx + 18 * ls, baseY - 14 * ls);
    pedGrad.addColorStop(0, "#314154");
    pedGrad.addColorStop(0.5, "#1a2636");
    pedGrad.addColorStop(1, "#3b4858");
    ctx.fillStyle = pedGrad;
    ctx.fillRect(lx - 16 * ls, baseY - 46 * ls, 32 * ls, 32 * ls);
    ctx.fillRect(lx - 19 * ls, baseY - 49 * ls, 38 * ls, 4 * ls);
    ctx.fillStyle = "rgba(255, 220, 148, 0.34)";
    ctx.fillRect(lx - 11 * ls, baseY - 40 * ls, 22 * ls, 9 * ls);

    // Copper-patina robed silhouette
    const statueGrad = ctx.createLinearGradient(lx - 12 * ls, baseY - 94 * ls, lx + 12 * ls, baseY - 49 * ls);
    statueGrad.addColorStop(0, "#3c7a72");
    statueGrad.addColorStop(0.55, "#1d4540");
    statueGrad.addColorStop(1, "#4c8e84");
    ctx.fillStyle = statueGrad;
    ctx.beginPath();
    ctx.moveTo(lx - 11 * ls, baseY - 49 * ls);
    ctx.lineTo(lx - 7.5 * ls, baseY - 84 * ls);
    ctx.lineTo(lx + 6.5 * ls, baseY - 84 * ls);
    ctx.lineTo(lx + 10.5 * ls, baseY - 49 * ls);
    ctx.closePath();
    ctx.fill();

    // Head & crisp 7-ray crown
    ctx.beginPath();
    ctx.arc(lx, baseY - 88 * ls, 4.2 * ls, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#62b0a6";
    ctx.lineWidth = Math.max(1.0, 1.3 * ls);
    for (let r = -3; r <= 3; r++) {
      const a = -Math.PI * 0.5 + r * 0.42;
      ctx.beginPath();
      ctx.moveTo(lx + Math.cos(a) * 3.8 * ls, baseY - 88 * ls + Math.sin(a) * 3.8 * ls);
      ctx.lineTo(lx + Math.cos(a) * 9.0 * ls, baseY - 88 * ls + Math.sin(a) * 9.0 * ls);
      ctx.stroke();
    }

    // Raised right torch arm
    ctx.strokeStyle = "#2d605a";
    ctx.lineWidth = 3.4 * ls;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lx + 4.5 * ls, baseY - 80 * ls);
    ctx.lineTo(lx + 10.5 * ls, baseY - 108 * ls);
    ctx.stroke();
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: this.libertyX + sc.parallaxX * 0.32,
        rgb: "255, 206, 114",
        intensity: 0.58,
        spread: 46,
        reach: 0.68
      },
      {
        x: sc.width * 0.60 + sc.parallaxX * 0.32,
        rgb: "255, 214, 146",
        intensity: 0.52,
        spread: sc.width * 0.25,
        reach: 0.66
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;
    const baseY = horizonY + 1;

    ctx.save();
    ctx.translate(parallaxX * 0.32, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle dynamic firework bounce sheen on One WTC glass & Statue of Liberty copper patina
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const targets = [
        { x: this.libertyX, y: baseY - 76 * s, r: 68 * s, a: 0.16 },
        { x: width * 0.46, y: baseY - 120 * s, r: 120 * s, a: 0.12 }
      ];
      for (const t of targets) {
        const fg = ctx.createRadialGradient(t.x, t.y, 4, t.x, t.y, t.r);
        fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * t.a).toFixed(3)})`);
        fg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Flickering tight gilded torch flame on Statue of Liberty
    const ls = s * 1.24;
    const flick = 0.86 + 0.14 * Math.sin(timeSec * 6.5);
    const tx = this.libertyX + 10.5 * ls;
    const ty = baseY - 112 * ls;
    const tGlow = ctx.createRadialGradient(tx, ty, 0.5, tx, ty, 15 * ls * flick);
    tGlow.addColorStop(0.0, "rgba(255, 252, 224, 0.98)");
    tGlow.addColorStop(0.36, "rgba(255, 186, 68, 0.48)");
    tGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = tGlow;
    ctx.beginPath();
    ctx.arc(tx, ty, 15 * ls * flick, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff8d6";
    ctx.beginPath();
    ctx.ellipse(tx, ty, 1.9 * ls, 3.0 * ls * flick, 0, 0, Math.PI * 2);
    ctx.fill();

    // Blinking rooftop aircraft beacons
    for (const b of this.beacons) {
      const blink = Math.pow(Math.max(0, Math.sin(timeSec * 2.6 + b.phase)), 14);
      if (blink < 0.2) continue;
      ctx.fillStyle = `rgba(255, 72, 72, ${blink.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 1.9 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, horizonY, timeSec } = sc;
    const seaH = height - horizonY;

    // Illuminated Staten Island Ferry gliding across New York Harbor
    for (const f of this.ferries) {
      const u = (((f.xNorm + timeSec * f.speed * f.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      const fx = u * width;
      const fy = horizonY + f.depth * seaH * 0.72 + Math.sin(timeSec * 1.7 + f.depth * 14) * 1.7;
      const fs = this.scale * (0.72 + f.depth * 0.48);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(f.dir, 1);

      // Warm waterline reflection shimmer & forward bow light
      const refl = ctx.createLinearGradient(0, 4 * fs, 0, 18 * fs);
      refl.addColorStop(0, "rgba(255, 212, 138, 0.25)");
      refl.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = refl;
      ctx.beginPath();
      ctx.ellipse(0, 10 * fs, 28 * fs, 7 * fs, 0, 0, Math.PI * 2);
      ctx.fill();

      const fl = ctx.createLinearGradient(30 * fs, -3 * fs, 62 * fs, -1 * fs);
      fl.addColorStop(0, "rgba(255, 248, 220, 0.30)");
      fl.addColorStop(1, "rgba(255, 248, 220, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(30 * fs, -4 * fs);
      ctx.lineTo(62 * fs, -8 * fs);
      ctx.lineTo(62 * fs, 2 * fs);
      ctx.closePath();
      ctx.fill();

      // Iconic vivid orange Staten Island Ferry silhouette
      ctx.fillStyle = "#d45e1c";
      ctx.beginPath();
      ctx.moveTo(-30 * fs, -1 * fs);
      ctx.lineTo(30 * fs, -1 * fs);
      ctx.lineTo(34 * fs, -4.5 * fs);
      ctx.lineTo(25 * fs, 5 * fs);
      ctx.lineTo(-25 * fs, 5 * fs);
      ctx.closePath();
      ctx.fill();

      // Lit passenger decks + iconic orange upper superstructure
      ctx.fillStyle = "rgba(255, 228, 162, 0.88)";
      ctx.fillRect(-22 * fs, -6.5 * fs, 44 * fs, 3.2 * fs);
      ctx.fillStyle = "#e06824";
      ctx.fillRect(-19 * fs, -12 * fs, 38 * fs, 5.2 * fs);
      ctx.fillStyle = "rgba(255, 232, 174, 0.86)";
      ctx.fillRect(-17 * fs, -10.8 * fs, 34 * fs, 2.8 * fs);

      ctx.strokeStyle = "rgba(182, 214, 244, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-30 * fs, 4 * fs);
      ctx.lineTo(-58 * fs, 6 * fs);
      ctx.stroke();

      ctx.restore();
    }
  }
}
