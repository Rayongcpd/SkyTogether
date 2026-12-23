import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface EiffelSparkle {
  t: number; // 0 bottom -> 1 top
  ox: number;
  phase: number;
  speed: number;
}

interface RiverBoat {
  xNorm: number;
  speed: number;
  dir: 1 | -1;
  depth: number;
  scale: number;
}

export class ParisScene implements SceneModule {
  public readonly id = "paris" as const;

  private horizonCache = document.createElement("canvas");
  private sparkles: EiffelSparkle[] = [];
  private boats: RiverBoat[] = [];
  private scale = 1;
  private towerH = 278;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.62, 1.2);
    this.towerH = 278 * this.scale;

    const rng = makeSeededRandom(1889);

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderParisHorizon(ctx, width, horizonY, this.scale, rng);
    }

    this.sparkles = [];
    for (let i = 0; i < 64; i++) {
      const t = rng();
      const spread = (1 - t) * (1 - t) * 0.92 + 0.05;
      this.sparkles.push({
        t,
        ox: (rng() - 0.5) * 2 * spread,
        phase: rng() * Math.PI * 2,
        speed: 4.5 + rng() * 8.5
      });
    }

    this.boats = [
      { xNorm: 0.25, speed: 0.016, dir: 1, depth: 0.22, scale: 0.85 },
      { xNorm: 0.78, speed: 0.012, dir: -1, depth: 0.14, scale: 0.62 }
    ];
  }

  private renderParisHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const cx = width * 0.50;
    const baseY = horizonY + 1;
    const th = this.towerH;

    // Warm golden aura around Eiffel Tower
    const glow = ctx.createRadialGradient(cx, baseY - th * 0.45, 10, cx, baseY - th * 0.45, 195 * s);
    glow.addColorStop(0.0, "rgba(255, 206, 104, 0.30)");
    glow.addColorStop(0.45, "rgba(255, 160, 58, 0.09)");
    glow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, baseY - th * 0.45, 195 * s, 0, Math.PI * 2);
    ctx.fill();

    // Continuous dense Haussmannian riverside apartment blocks (NO village gaps!)
    const drawHaussmann = (startX: number, endX: number) => {
      let x = startX;
      while (x < endX) {
        const bw = (42 + rng() * 28) * s;
        const bh = (38 + rng() * 14) * s;
        // Limestone facade
        const fg = ctx.createLinearGradient(x, baseY - bh, x, baseY);
        fg.addColorStop(0, "#181c2e");
        fg.addColorStop(1, "#090c18");
        ctx.fillStyle = fg;
        ctx.fillRect(x, baseY - bh, bw, bh);

        // Uniform cornice & grey-slate mansard roof
        ctx.fillStyle = "#262c40";
        ctx.fillRect(x, baseY - bh - 1, bw, 2 * s);
        ctx.fillStyle = "#0e1220";
        ctx.beginPath();
        ctx.moveTo(x, baseY - bh);
        ctx.lineTo(x + 3 * s, baseY - bh - 9 * s);
        ctx.lineTo(x + bw - 3 * s, baseY - bh - 9 * s);
        ctx.lineTo(x + bw, baseY - bh);
        ctx.closePath();
        ctx.fill();

        // Dormer windows & chimneys
        for (let d = x + 9 * s; d < x + bw - 8 * s; d += 14 * s) {
          ctx.fillStyle = rng() < 0.4 ? "rgba(255, 214, 134, 0.48)" : "#121728";
          ctx.fillRect(d, baseY - bh - 6 * s, 3 * s, 4 * s);
        }
        ctx.fillStyle = "#080b14";
        ctx.fillRect(x + 6 * s, baseY - bh - 14 * s, 3 * s, 6 * s);
        ctx.fillRect(x + bw - 10 * s, baseY - bh - 13 * s, 3 * s, 5 * s);

        // Warm French window rows
        const cols = Math.max(3, Math.floor(bw / (8 * s)));
        const rows = Math.max(3, Math.floor(bh / (10 * s)));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (rng() < 0.50) {
              ctx.fillStyle = rng() < 0.80 ? "rgba(255, 214, 138, 0.54)" : "rgba(210, 224, 255, 0.36)";
              ctx.fillRect(x + 4 * s + c * 7.2 * s, baseY - bh + 5 * s + r * 9 * s, 2.8 * s, 5.2 * s);
            }
          }
        }
        x += bw - 1;
      }
    };
    drawHaussmann(0, width * 0.42);
    drawHaussmann(width * 0.58, width + 10);

    // Eiffel Tower graceful concave parabolic lattice silhouette
    const eGrad = ctx.createLinearGradient(cx, baseY - th, cx, baseY);
    eGrad.addColorStop(0.0, "#fff8d4");
    eGrad.addColorStop(0.28, "#ffd274");
    eGrad.addColorStop(0.74, "#d98e30");
    eGrad.addColorStop(1.0, "#8c5216");

    const halfWidthAt = (yNorm: number) => {
      // Iconic sweeping Eiffel flare: wide legs near ground, graceful narrow waist to spire
      return (66 * Math.pow(1 - yNorm, 2.55) + 2.8) * s;
    };

    ctx.strokeStyle = eGrad;
    ctx.lineWidth = 3.0 * s;
    ctx.beginPath();
    ctx.moveTo(cx - halfWidthAt(0), baseY);
    for (let i = 1; i <= 34; i++) {
      const t = i / 34;
      ctx.lineTo(cx - halfWidthAt(t), baseY - t * (th - 30 * s));
    }
    ctx.lineTo(cx, baseY - th);
    for (let i = 34; i >= 0; i--) {
      const t = i / 34;
      ctx.lineTo(cx + halfWidthAt(t), baseY - t * (th - 30 * s));
    }
    ctx.stroke();

    // Hollow lower semicircular arch & inner leg curves
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 42 * s, baseY);
    ctx.quadraticCurveTo(cx, baseY - 68 * s, cx + 42 * s, baseY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 42 * s, baseY);
    ctx.quadraticCurveTo(cx - 22 * s, baseY - 58 * s, cx - 10 * s, baseY - th * 0.48);
    ctx.moveTo(cx + 42 * s, baseY);
    ctx.quadraticCurveTo(cx + 22 * s, baseY - 58 * s, cx + 10 * s, baseY - th * 0.48);
    ctx.stroke();

    // Intricate X-bracing lattice trusses
    ctx.strokeStyle = "rgba(255, 222, 146, 0.56)";
    ctx.lineWidth = Math.max(0.7, 1.0 * s);
    const levels = 15;
    for (let i = 0; i < levels; i++) {
      const t0 = i / levels;
      const t1 = (i + 1) / levels;
      const y0 = baseY - t0 * (th - 32 * s);
      const y1 = baseY - t1 * (th - 32 * s);
      const w0 = halfWidthAt(t0);
      const w1 = halfWidthAt(t1);
      if (t0 > 0.05 && t0 < 0.21) continue;
      ctx.beginPath();
      ctx.moveTo(cx - w0, y0);
      ctx.lineTo(cx + w1, y1);
      ctx.moveTo(cx + w0, y0);
      ctx.lineTo(cx - w1, y1);
      ctx.moveTo(cx - w1, y1);
      ctx.lineTo(cx + w1, y1);
      ctx.stroke();
    }

    // Crisp protruding 1st, 2nd & Summit observation deck balconies
    const decks = [
      { y: baseY - th * 0.23, w: 80 * s, h: 6.5 * s },
      { y: baseY - th * 0.46, w: 46 * s, h: 5.5 * s },
      { y: baseY - th + 34 * s, w: 16 * s, h: 4 * s }
    ];
    for (const d of decks) {
      ctx.fillStyle = "#ffe6a2";
      ctx.fillRect(cx - d.w * 0.5, d.y, d.w, d.h);
      ctx.fillStyle = "rgba(86, 48, 12, 0.48)";
      ctx.fillRect(cx - d.w * 0.48, d.y + 1.8 * s, d.w * 0.96, 1.4 * s);
    }

    // Slender top spire antenna
    ctx.strokeStyle = "#fff5d2";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - th + 34 * s);
    ctx.lineTo(cx, baseY - th - 10 * s);
    ctx.stroke();

    // Pont d'Iéna multi-arch illuminated stone bridge
    ctx.fillStyle = "#161928";
    ctx.fillRect(0, baseY - 22 * s, width, 24 * s);
    ctx.fillStyle = "#2b3044";
    ctx.fillRect(0, baseY - 22 * s, width, 2.5 * s);
    const archCount = 8;
    for (let i = 0; i < archCount; i++) {
      const ax = (i + 0.5) * (width / archCount);
      const aw = (width / archCount) * 0.40;
      ctx.strokeStyle = "rgba(255, 212, 140, 0.34)";
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 1 * s, aw, 14 * s, 0, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = "#03050c";
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 2 * s, aw - 1.5 * s, 12.5 * s, 0, Math.PI, 0);
      ctx.fill();
    }

    // Ornate Parisian bridge lamps
    for (let i = 0; i <= 16; i++) {
      const lx = (i / 16) * width;
      const ly = baseY - 26 * s;
      const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 10 * s);
      lg.addColorStop(0, "rgba(255, 232, 168, 0.94)");
      lg.addColorStop(1, "rgba(255, 178, 72, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 10 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff8df";
      ctx.beginPath();
      ctx.arc(lx, ly, 1.4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const refs: WaterLightSource[] = [
      {
        x: sc.width * 0.50 + sc.parallaxX * 0.35,
        rgb: "255, 206, 108",
        intensity: 0.82,
        spread: clamp(sc.width * 0.088, 54, 132),
        reach: 0.88
      }
    ];
    for (const b of this.boats) {
      const bx = (((b.xNorm + sc.timeSec * b.speed * b.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      refs.push({
        x: bx * sc.width,
        rgb: "255, 226, 152",
        intensity: 0.36 * b.scale,
        spread: 38 * b.scale,
        reach: 0.34,
        startDepth: b.depth
      });
    }
    return refs;
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const cx = width * 0.50;
    const baseY = horizonY + 1;
    const th = this.towerH;
    const s = this.scale;

    ctx.save();
    ctx.translate(parallaxX * 0.35, 0);

    // 1. Wide soft volumetric twin rotating summit searchlights sweeping the Paris night sky
    const sweepAngle = timeSec * 0.28;
    const beaconY = baseY - th + 30 * s;
    for (let b = 0; b < 2; b++) {
      const ang = sweepAngle + b * Math.PI;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang) * 0.14 - 0.10;
      const len = Math.max(width * 0.48, 460 * s);
      const ex = cx + dx * len;
      const ey = beaconY + dy * len;

      const bg = ctx.createLinearGradient(cx, beaconY, ex, ey);
      bg.addColorStop(0.0, "rgba(255, 244, 198, 0.22)");
      bg.addColorStop(0.35, "rgba(255, 228, 158, 0.08)");
      bg.addColorStop(1.0, "rgba(255, 220, 140, 0)");

      const perpX = -dy * 58 * s;
      const perpY = dx * 52 * s;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(cx, beaconY);
      ctx.lineTo(ex + perpX, ey + perpY);
      ctx.lineTo(ex - perpX, ey - perpY);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Cached Eiffel Tower + Haussmann skyline + Bridge
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // 2b. Subtle dynamic firework bounce glow across Eiffel Tower lattice
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(
        cx,
        baseY - th * 0.45,
        8,
        cx,
        baseY - th * 0.45,
        130 * s
      );
      fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.16).toFixed(3)})`);
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(cx, baseY - th * 0.45, 130 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2c. Moving car headlights & taillights crossing Pont d'Iéna
    for (let i = 0; i < 8; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const spd = 0.032 + (i % 3) * 0.011;
      const u = (((i * 0.13 + timeSec * spd * dir) % 1) + 1) % 1;
      ctx.fillStyle = dir > 0 ? "rgba(255, 246, 210, 0.80)" : "rgba(255, 92, 92, 0.78)";
      ctx.beginPath();
      ctx.arc(u * width, baseY - 22.5 * s, 1.15 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Refined summit beacon sparkle (small & crisp, NOT a giant blob)
    const sGlow = ctx.createRadialGradient(cx, beaconY, 0.5, cx, beaconY, 10 * s);
    sGlow.addColorStop(0, "rgba(255, 255, 240, 0.92)");
    sGlow.addColorStop(0.45, "rgba(255, 214, 128, 0.34)");
    sGlow.addColorStop(1, "rgba(255, 200, 96, 0)");
    ctx.fillStyle = sGlow;
    ctx.beginPath();
    ctx.arc(cx, beaconY, 10 * s, 0, Math.PI * 2);
    ctx.fill();

    // 4. Blinking red aviation light at antenna tip
    const blink = Math.pow(Math.max(0, Math.sin(timeSec * 3.2)), 10);
    if (blink > 0.15) {
      ctx.fillStyle = `rgba(255, 68, 68, ${blink.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, baseY - th - 10 * s, 2.0 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Sparkling champagne lights
    for (const sp of this.sparkles) {
      const tw = Math.pow(Math.max(0, Math.sin(timeSec * sp.speed + sp.phase)), 9);
      if (tw < 0.22) continue;
      const sy = baseY - 18 * s - sp.t * (th - 42 * s);
      const sx = cx + sp.ox * 44 * s;
      ctx.fillStyle = `rgba(255, 253, 236, ${tw.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.55 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, horizonY, timeSec } = sc;
    const seaH = height - horizonY;

    // Illuminated Bateaux Mouches river cruise boats gliding along the Seine
    for (const b of this.boats) {
      const u = (((b.xNorm + timeSec * b.speed * b.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      const bx = u * width;
      const by = horizonY + b.depth * seaH * 0.72 + Math.sin(timeSec * 1.4 + b.depth * 10) * 1.2;
      const bs = b.scale * this.scale;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(b.dir, 1);

      // Soft warm glow & cabin reflection shimmer beneath hull
      const wg = ctx.createRadialGradient(0, 2, 2, 0, 2, 46 * bs);
      wg.addColorStop(0, "rgba(255, 224, 152, 0.28)");
      wg.addColorStop(1, "rgba(255, 200, 102, 0)");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.ellipse(0, 3, 46 * bs, 12 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      const refl = ctx.createLinearGradient(0, 4 * bs, 0, 18 * bs);
      refl.addColorStop(0, "rgba(255, 224, 152, 0.24)");
      refl.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = refl;
      ctx.beginPath();
      ctx.ellipse(0, 10 * bs, 30 * bs, 7 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hull
      ctx.fillStyle = "#080c18";
      ctx.beginPath();
      ctx.moveTo(-36 * bs, -2 * bs);
      ctx.lineTo(36 * bs, -2 * bs);
      ctx.lineTo(42 * bs, -6 * bs);
      ctx.lineTo(30 * bs, 4 * bs);
      ctx.lineTo(-32 * bs, 4 * bs);
      ctx.closePath();
      ctx.fill();

      // Illuminated glass passenger canopy
      ctx.fillStyle = "rgba(255, 232, 174, 0.86)";
      ctx.fillRect(-26 * bs, -8 * bs, 52 * bs, 5 * bs);
      // Canopy mullions
      ctx.fillStyle = "#1a1e2e";
      for (let i = -3; i <= 3; i++) {
        ctx.fillRect(i * 7.5 * bs, -8 * bs, 1.3 * bs, 5 * bs);
      }

      // Forward searchlight beam
      const fl = ctx.createLinearGradient(36 * bs, -4 * bs, 74 * bs, -2 * bs);
      fl.addColorStop(0, "rgba(255, 248, 220, 0.36)");
      fl.addColorStop(1, "rgba(255, 248, 220, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(36 * bs, -5 * bs);
      ctx.lineTo(74 * bs, -9 * bs);
      ctx.lineTo(74 * bs, 2 * bs);
      ctx.closePath();
      ctx.fill();

      // Subtle trailing wake
      ctx.strokeStyle = "rgba(210, 224, 248, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-36 * bs, 3 * bs);
      ctx.lineTo(-68 * bs, 5 * bs);
      ctx.stroke();

      ctx.restore();
    }
  }
}
