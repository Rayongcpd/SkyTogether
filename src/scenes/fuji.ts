import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, fbm1D, makeSeededRandom } from "../engine/noise";

interface SakuraPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  size: number;
  phase: number;
}

interface RyokanLight {
  x: number;
  y: number;
  r: number;
  phase: number;
}

export class FujiScene implements SceneModule {
  public readonly id = "fuji" as const;

  private horizonCache = document.createElement("canvas");
  private foregroundCache = document.createElement("canvas");
  private petals: SakuraPetal[] = [];
  private ryokanLights: RyokanLight[] = [];
  private scale = 1;
  private peakX = 680;
  private peakY = 270;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.62, 1.22);
    this.peakX = width * 0.54;
    this.peakY = horizonY - 224 * this.scale;

    const rng = makeSeededRandom(37760);

    // 1. Pre-render Mt. Fuji + Misaka Hills + Chureito Pagoda + Lakeside Torii
    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    this.ryokanLights = [];

    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderFujiHorizon(ctx, width, horizonY, this.scale, rng);
    }

    // 2. Pre-render framing Sakura branch in upper-left foreground
    this.foregroundCache.width = Math.max(1, Math.floor(width * dpr));
    this.foregroundCache.height = Math.max(1, Math.floor(height * dpr));
    const fctx = this.foregroundCache.getContext("2d");
    if (fctx) {
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.clearRect(0, 0, width, height);
      this.renderSakuraBranch(fctx, width, horizonY, this.scale, rng);
    }

    // 3. Drifting sakura petals
    const pCount = quality === "high" ? 26 : quality === "medium" ? 16 : 8;
    this.petals = [];
    for (let i = 0; i < pCount; i++) {
      this.petals.push({
        x: rng() * width,
        y: rng() * height * 0.85,
        vx: 14 + rng() * 20,
        vy: 12 + rng() * 16,
        rot: rng() * Math.PI * 2,
        rotSpeed: (rng() - 0.5) * 2.4,
        size: 2.2 + rng() * 2.8,
        phase: rng() * Math.PI * 2
      });
    }
  }

  private renderFujiHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const px = this.peakX;
    const py = this.peakY;

    // Distant volcanic silhouette with authentic Hoei crater shoulder on right flank
    const bodyGrad = ctx.createLinearGradient(px - 260 * s, py, px + 260 * s, horizonY);
    bodyGrad.addColorStop(0.0, "#0b162c");
    bodyGrad.addColorStop(0.45, "#081224");
    bodyGrad.addColorStop(0.75, "#101e36");
    bodyGrad.addColorStop(1.0, "#050b18");

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(px - 410 * s, horizonY + 2);
    ctx.quadraticCurveTo(px - 190 * s, horizonY - 40 * s, px - 42 * s, py + 4 * s);
    // Subtle crater rim notches
    ctx.lineTo(px - 20 * s, py + 1 * s);
    ctx.lineTo(px, py + 5 * s);
    ctx.lineTo(px + 22 * s, py + 0 * s);
    ctx.lineTo(px + 38 * s, py + 4 * s);
    // Hoei crater shoulder bulge
    ctx.quadraticCurveTo(px + 128 * s, py + 94 * s, px + 185 * s, py + 116 * s);
    ctx.quadraticCurveTo(px + 245 * s, horizonY - 46 * s, px + 410 * s, horizonY + 2);
    ctx.closePath();
    ctx.fill();

    // Sculpted rocky erosion ridges lit gently by moonlight (moon is on right)
    const ridges = [-0.28, -0.14, 0.02, 0.16, 0.30, 0.44];
    for (const r of ridges) {
      ctx.strokeStyle = r > 0 ? "rgba(148, 182, 224, 0.13)" : "rgba(4, 9, 18, 0.38)";
      ctx.lineWidth = (1.5 + Math.abs(r) * 2) * s;
      ctx.beginPath();
      ctx.moveTo(px + r * 80 * s, py + 8 * s);
      ctx.quadraticCurveTo(px + r * 260 * s, py + 112 * s, px + r * 520 * s, horizonY);
      ctx.stroke();
    }

    // Organic snowcap with soft curved gullies blending smoothly into dark volcanic rock
    ctx.save();
    // Clip to Fuji's mountain silhouette so snow stays strictly inside slopes
    ctx.beginPath();
    ctx.moveTo(px - 410 * s, horizonY + 2);
    ctx.quadraticCurveTo(px - 190 * s, horizonY - 40 * s, px - 42 * s, py + 4 * s);
    ctx.lineTo(px - 20 * s, py + 1 * s);
    ctx.lineTo(px, py + 5 * s);
    ctx.lineTo(px + 22 * s, py + 0 * s);
    ctx.lineTo(px + 38 * s, py + 4 * s);
    ctx.quadraticCurveTo(px + 128 * s, py + 94 * s, px + 185 * s, py + 116 * s);
    ctx.quadraticCurveTo(px + 245 * s, horizonY - 46 * s, px + 410 * s, horizonY + 2);
    ctx.closePath();
    ctx.clip();

    const snowGrad = ctx.createLinearGradient(px - 40 * s, py, px + 70 * s, py + 126 * s);
    snowGrad.addColorStop(0.0, "rgba(244, 249, 255, 0.90)");
    snowGrad.addColorStop(0.38, "rgba(208, 226, 252, 0.72)");
    snowGrad.addColorStop(0.72, "rgba(128, 158, 206, 0.28)");
    snowGrad.addColorStop(1.0, "rgba(18, 32, 58, 0)");

    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(px - 60 * s, py - 10 * s);
    ctx.lineTo(px + 60 * s, py - 10 * s);
    ctx.lineTo(px + 146 * s, py + 106 * s);
    ctx.bezierCurveTo(px + 116 * s, py + 84 * s, px + 96 * s, py + 114 * s, px + 72 * s, py + 88 * s);
    ctx.bezierCurveTo(px + 54 * s, py + 118 * s, px + 34 * s, py + 78 * s, px + 14 * s, py + 108 * s);
    ctx.bezierCurveTo(px - 4 * s, py + 80 * s, px - 24 * s, py + 116 * s, px - 46 * s, py + 84 * s);
    ctx.bezierCurveTo(px - 68 * s, py + 110 * s, px - 88 * s, py + 82 * s, px - 134 * s, py + 104 * s);
    ctx.closePath();
    ctx.fill();

    // Soft glowing moonlight snow highlight along the upper right flank
    const moonSide = ctx.createRadialGradient(px + 34 * s, py + 24 * s, 4, px + 34 * s, py + 24 * s, 110 * s);
    moonSide.addColorStop(0, "rgba(255, 255, 255, 0.24)");
    moonSide.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = moonSide;
    ctx.fillRect(px - 150 * s, py - 10 * s, 300 * s, 140 * s);

    // Subtle soft valley-mist fade into Fuji's base (zero hard rect edge)
    const valleyMist = ctx.createLinearGradient(0, horizonY - 96 * s, 0, horizonY);
    valleyMist.addColorStop(0.0, "rgba(146, 178, 224, 0)");
    valleyMist.addColorStop(0.55, "rgba(146, 178, 224, 0.11)");
    valleyMist.addColorStop(1.0, "rgba(24, 42, 72, 0)");
    ctx.fillStyle = valleyMist;
    ctx.fillRect(0, horizonY - 96 * s, width, 96 * s);
    ctx.restore();

    // Layered Misaka mountain foothills
    ctx.fillStyle = "#050b18";
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const x = u * width;
      const leftHill = Math.exp(-Math.pow((u - 0.14) / 0.18, 2)) * 68 * s;
      const rightHill = Math.exp(-Math.pow((u - 0.90) / 0.18, 2)) * 54 * s;
      const noise = fbm1D(u * 12, 3, 419) * 20 * s;
      ctx.lineTo(x, horizonY - leftHill - rightHill - noise * 0.45);
    }
    ctx.lineTo(width, horizonY + 2);
    ctx.closePath();
    ctx.fill();

    // Subtle moonlit rim highlight along right slope of Misaka foothills
    ctx.strokeStyle = "rgba(182, 212, 248, 0.18)";
    ctx.lineWidth = Math.max(0.8, 1.2 * s);
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const x = u * width;
      const leftHill = Math.exp(-Math.pow((u - 0.14) / 0.18, 2)) * 68 * s;
      const rightHill = Math.exp(-Math.pow((u - 0.90) / 0.18, 2)) * 54 * s;
      const noise = fbm1D(u * 12, 3, 419) * 20 * s;
      const y = horizonY - leftHill - rightHill - noise * 0.45;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Warm distant lakeside ryokan & town lights along Kawaguchiko shore
    for (let i = 0; i < 42; i++) {
      const u = 0.04 + rng() * 0.92;
      if (u > 0.42 && u < 0.62 && rng() < 0.5) continue;
      this.ryokanLights.push({
        x: u * width,
        y: horizonY - 2 - rng() * 5 * s,
        r: 0.9 + rng() * 1.4,
        phase: rng() * Math.PI * 2
      });
    }

    // Prominent silhouetted lakeside Torii gate & warm stone lantern (right-center shore)
    const tx = width * 0.74;
    const ty = horizonY;
    const toriiGlow = ctx.createRadialGradient(tx, ty - 24 * s, 4, tx, ty - 24 * s, 42 * s);
    toriiGlow.addColorStop(0, "rgba(255, 162, 92, 0.24)");
    toriiGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = toriiGlow;
    ctx.beginPath();
    ctx.arc(tx, ty - 24 * s, 42 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#8a2220";
    ctx.lineWidth = 4.2 * s;
    ctx.beginPath();
    ctx.moveTo(tx - 19 * s, ty + 2);
    ctx.lineTo(tx - 15 * s, ty - 40 * s);
    ctx.moveTo(tx + 19 * s, ty + 2);
    ctx.lineTo(tx + 15 * s, ty - 40 * s);
    ctx.moveTo(tx - 26 * s, ty - 29 * s);
    ctx.lineTo(tx + 26 * s, ty - 29 * s);
    ctx.stroke();
    ctx.strokeStyle = "#b82a26";
    ctx.lineWidth = 5.4 * s;
    ctx.beginPath();
    ctx.moveTo(tx - 33 * s, ty - 41 * s);
    ctx.quadraticCurveTo(tx, ty - 34 * s, tx + 33 * s, ty - 41 * s);
    ctx.stroke();
    // Small glowing Tōrō stone lantern beside Torii
    ctx.fillStyle = "#ffe29a";
    ctx.beginPath();
    ctx.arc(tx - 30 * s, ty - 8 * s, 2.1 * s, 0, Math.PI * 2);
    ctx.fill();

    // 5-story Chureito Pagoda on left hillside
    const pagX = width * 0.19;
    const pagY = horizonY - 28 * s;

    // Warm amber architectural aura
    const pgAura = ctx.createRadialGradient(pagX, pagY - 56 * s, 6, pagX, pagY - 56 * s, 88 * s);
    pgAura.addColorStop(0, "rgba(255, 192, 102, 0.30)");
    pgAura.addColorStop(0.5, "rgba(218, 96, 54, 0.10)");
    pgAura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = pgAura;
    ctx.beginPath();
    ctx.arc(pagX, pagY - 56 * s, 88 * s, 0, Math.PI * 2);
    ctx.fill();

    // Stone foundation terrace
    ctx.fillStyle = "#161922";
    ctx.fillRect(pagX - 32 * s, pagY - 6 * s, 64 * s, 10 * s);

    // Bronze sōrin spire with rings
    ctx.strokeStyle = "#ffdca0";
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(pagX, pagY - 104 * s);
    ctx.lineTo(pagX, pagY - 134 * s);
    ctx.stroke();
    for (let r = 0; r < 6; r++) {
      const ry = pagY - 109 * s - r * 3.4 * s;
      ctx.beginPath();
      ctx.moveTo(pagX - 3.5 * s, ry);
      ctx.lineTo(pagX + 3.5 * s, ry);
      ctx.stroke();
    }

    // 5 tiers with crimson-vermilion lacquered timber & upturned tiled eaves
    for (let tier = 0; tier < 5; tier++) {
      const ty2 = pagY - 6 * s - tier * 19.5 * s;
      const tw = (38 - tier * 4.4) * s;

      // Crimson core wall
      ctx.fillStyle = "#6e1c1b";
      ctx.fillRect(pagX - tw * 0.44, ty2 - 15 * s, tw * 0.88, 15 * s);

      // Warm lit shoji window band
      ctx.fillStyle = "rgba(255, 214, 136, 0.78)";
      ctx.fillRect(pagX - tw * 0.34, ty2 - 10 * s, tw * 0.68, 4.5 * s);

      // Dark wooden balcony railing
      ctx.fillStyle = "#221010";
      ctx.fillRect(pagX - tw * 0.56, ty2 - 3 * s, tw * 1.12, 2.2 * s);

      // Curved upturned kawarabuki tiled roof eave
      ctx.fillStyle = "#0a0e1a";
      ctx.beginPath();
      ctx.moveTo(pagX - tw * 1.05, ty2 - 15 * s);
      ctx.quadraticCurveTo(pagX - tw * 0.4, ty2 - 19 * s, pagX, ty2 - 23 * s);
      ctx.quadraticCurveTo(pagX + tw * 0.4, ty2 - 19 * s, pagX + tw * 1.05, ty2 - 15 * s);
      ctx.lineTo(pagX + tw * 0.78, ty2 - 11.5 * s);
      ctx.lineTo(pagX - tw * 0.78, ty2 - 11.5 * s);
      ctx.closePath();
      ctx.fill();

      // Moonlit highlight edge on right roof slope
      ctx.strokeStyle = "rgba(180, 206, 240, 0.30)";
      ctx.lineWidth = Math.max(0.8, 1.0 * s);
      ctx.beginPath();
      ctx.moveTo(pagX, ty2 - 23 * s);
      ctx.quadraticCurveTo(pagX + tw * 0.4, ty2 - 19 * s, pagX + tw * 1.02, ty2 - 15 * s);
      ctx.stroke();
    }

    // Pine tree silhouettes framing Chureito Pagoda
    for (let i = 0; i < 14; i++) {
      const tx2 = pagX - 96 * s + i * 16 * s + (rng() - 0.5) * 10 * s;
      if (Math.abs(tx2 - pagX) < 28 * s) continue;
      const th = (18 + rng() * 26) * s;
      ctx.fillStyle = "#040812";
      ctx.beginPath();
      ctx.moveTo(tx2, horizonY - 12 * s - th);
      ctx.lineTo(tx2 - th * 0.42, horizonY + 4 * s);
      ctx.lineTo(tx2 + th * 0.42, horizonY + 4 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  private renderSakuraBranch(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    // Graceful dark sakura branch arcing from upper-left frame edge
    ctx.strokeStyle = "#0b0912";
    ctx.lineCap = "round";

    const drawTwig = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      // Blossom clusters along outer twig
      const clusters = Math.max(4, Math.floor(Math.hypot(x1 - x0, y1 - y0) / (26 * s)));
      for (let i = 1; i <= clusters; i++) {
        const t = i / (clusters + 0.5);
        const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
        for (let b = 0; b < 5; b++) {
          const ox = (rng() - 0.5) * 20 * s;
          const oy = (rng() - 0.5) * 16 * s;
          const br = (3.4 + rng() * 4.5) * s;
          const g = ctx.createRadialGradient(bx + ox, by + oy, 0, bx + ox, by + oy, br);
          g.addColorStop(0, "rgba(255, 224, 236, 0.72)");
          g.addColorStop(0.55, "rgba(224, 152, 184, 0.44)");
          g.addColorStop(1, "rgba(180, 96, 136, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx + ox, by + oy, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    // Position framing sakura branch neatly below top-left location badge so zero HUD overlap
    const yBase = Math.max(122, Math.min(205 * s, horizonY * 0.44));
    drawTwig(-12, yBase * 0.85, width * 0.06, yBase * 0.92, width * 0.16, yBase * 0.70, 6.2 * s);
    drawTwig(width * 0.04, yBase * 0.88, width * 0.09, yBase * 1.12, width * 0.13, yBase * 1.24, 3.2 * s);
    drawTwig(width * 0.09, yBase * 0.82, width * 0.13, yBase * 0.68, width * 0.19, yBase * 0.78, 2.2 * s);
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: sc.width * 0.54 + sc.parallaxX * 0.26,
        rgb: "194, 218, 250",
        intensity: 0.28,
        spread: clamp(sc.width * 0.14, 72, 185),
        reach: 0.76
      },
      {
        x: sc.width * 0.19 + sc.parallaxX * 0.26,
        rgb: "255, 188, 108",
        intensity: 0.52,
        spread: 52,
        reach: 0.62
      },
      {
        x: sc.width * 0.74 + sc.parallaxX * 0.26,
        rgb: "255, 174, 104",
        intensity: 0.34,
        spread: 38,
        reach: 0.48
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    ctx.save();
    ctx.translate(parallaxX * 0.26, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle dynamic firework bounce tint on Mt. Fuji's snowcap
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(
        this.peakX,
        this.peakY + 34 * this.scale,
        6,
        this.peakX,
        this.peakY + 34 * this.scale,
        140 * this.scale
      );
      fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.20).toFixed(3)})`);
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(this.peakX, this.peakY + 34 * this.scale, 140 * this.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Warm ryokan lights along lakeside
    for (const l of this.ryokanLights) {
      const tw = 0.68 + 0.32 * Math.sin(timeSec * 1.6 + l.phase);
      ctx.fillStyle = `rgba(255, 208, 134, ${(0.72 * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gently drifting valley mist wisps
    const mistX = Math.sin(timeSec * 0.08) * 32;
    const mg = ctx.createLinearGradient(0, horizonY - 46 * this.scale, 0, horizonY - 8 * this.scale);
    mg.addColorStop(0, "rgba(182, 208, 242, 0)");
    mg.addColorStop(0.5, "rgba(182, 208, 242, 0.08)");
    mg.addColorStop(1, "rgba(182, 208, 242, 0)");
    ctx.fillStyle = mg;
    ctx.fillRect(mistX - 40, horizonY - 46 * this.scale, width + 80, 38 * this.scale);

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, timeSec, parallaxX, parallaxY } = sc;

    // Gentle breeze sway on framing sakura branch
    ctx.save();
    ctx.translate(parallaxX * 0.92 + Math.sin(timeSec * 0.8) * 3, parallaxY * 0.5 + Math.cos(timeSec * 0.65) * 2);
    ctx.drawImage(this.foregroundCache, 0, 0, width, height);
    ctx.restore();

    // Slowly drifting sakura petals
    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(timeSec * 1.1 + p.phase) * 10) * 0.016;
      p.y += p.vy * 0.016;
      p.rot += p.rotSpeed * 0.016;
      if (p.x > width + 18) p.x = -12;
      if (p.y > height + 18) {
        p.y = -12;
        p.x = Math.random() * width * 0.7;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = "rgba(255, 206, 224, 0.55)";
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
