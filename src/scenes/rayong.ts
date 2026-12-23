import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, fbm1D, makeSeededRandom } from "../engine/noise";

interface SquidBoat {
  nx: number;
  depth: number;
  scale: number;
  phase: number;
  speed: number;
  flickerPhase: number;
  facing: 1 | -1;
}

interface PalmTree {
  nx: number;
  h: number;
  lean: number;
  baseW: number;
  fronds: number;
  frondLen: number;
  phase: number;
  swaySpeed: number;
  depthLayer: 0 | 1;
}

interface CoastalLight {
  x: number;
  y: number;
  r: number;
  phase: number;
  warm: boolean;
}

export class RayongScene implements SceneModule {
  public readonly id = "rayong" as const;

  private horizonCache = document.createElement("canvas");
  private chediCache = document.createElement("canvas");
  private squidBoats: SquidBoat[] = [];
  private palms: PalmTree[] = [];
  private coastalLights: CoastalLight[] = [];
  private chediX = 220;
  private chediScale = 1;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {

    const isMobile = width < 640;
    const rng = makeSeededRandom(21001);
    this.chediX = width * (isMobile ? 0.22 : 0.175);
    this.chediScale = clamp(Math.min(width / 1280, height / 760), isMobile ? 0.58 : 0.72, 1.18);

    // 1. Pre-render distant headland (Khao Laem Ya / Koh Samet silhouette)
    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const hctx = this.horizonCache.getContext("2d");
    this.coastalLights = [];

    if (hctx) {
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, width, horizonY);

      // Far mountain ridge / island across Gulf of Thailand
      hctx.fillStyle = "#06101e";
      hctx.beginPath();
      hctx.moveTo(0, horizonY);
      const steps = 90;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;
        const islandMask =
          Math.exp(-Math.pow((u - 0.12) / 0.18, 2)) * 28 +
          Math.exp(-Math.pow((u - 0.58) / 0.16, 2)) * 18 +
          Math.exp(-Math.pow((u - 0.90) / 0.14, 2)) * 34;
        const ridge = fbm1D(u * 9.5, 4, 307) * islandMask * 1.15;
        hctx.lineTo(x, horizonY - ridge);
      }
      hctx.lineTo(width, horizonY);
      hctx.closePath();
      hctx.fill();

      // Atmospheric base mist along coastline
      const mist = hctx.createLinearGradient(0, horizonY - 26, 0, horizonY);
      mist.addColorStop(0, "rgba(28, 56, 86, 0)");
      mist.addColorStop(1, "rgba(32, 62, 92, 0.22)");
      hctx.fillStyle = mist;
      hctx.fillRect(0, horizonY - 26, width, 26);

      // Twinkling distant coastal lights
      for (let i = 0; i < (isMobile ? 16 : 34); i++) {
        const u = rng() < 0.5 ? rng() * 0.24 : 0.44 + rng() * 0.52;
        this.coastalLights.push({
          x: u * width,
          y: horizonY - 2 - rng() * 4,
          r: 0.7 + rng() * 1.1,
          phase: rng() * Math.PI * 2,
          warm: rng() < 0.75
        });
      }
    }

    // 2. Pre-render Phra Chedi Klang Nam + Mangrove Islet + Wooden Pier
    const cacheW = Math.ceil(360 * this.chediScale);
    const cacheH = Math.ceil(280 * this.chediScale);
    this.chediCache.width = Math.max(1, Math.floor(cacheW * dpr));
    this.chediCache.height = Math.max(1, Math.floor(cacheH * dpr));
    const cctx = this.chediCache.getContext("2d");
    if (cctx) {
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cctx.clearRect(0, 0, cacheW, cacheH);
      this.renderChediIslet(cctx, cacheW * 0.5, cacheH - 36 * this.chediScale, this.chediScale, rng);
    }

    // 3. Squid Fishing Boats (เรือไดหมึก)
    const boatDefs = isMobile
      ? [
          { nx: 0.34, depth: 0.17, scale: 0.54, facing: 1 as const },
          { nx: 0.51, depth: 0.32, scale: 0.78, facing: -1 as const },
          { nx: 0.65, depth: 0.21, scale: 0.60, facing: 1 as const }
        ]
      : [
          { nx: 0.31, depth: 0.16, scale: 0.56, facing: 1 as const },
          { nx: 0.41, depth: 0.35, scale: 0.86, facing: -1 as const },
          { nx: 0.53, depth: 0.24, scale: 0.70, facing: 1 as const },
          { nx: 0.62, depth: 0.44, scale: 0.96, facing: -1 as const },
          { nx: 0.67, depth: 0.19, scale: 0.56, facing: 1 as const }
        ];
    this.squidBoats = boatDefs.map((b, idx) => ({
      ...b,
      phase: idx * 1.35,
      speed: 1.05 + rng() * 0.55,
      flickerPhase: rng() * Math.PI * 2
    }));

    // 4. Right coastal coconut palms
    const pScale = clamp(Math.min(width / 1280, height / 760), 0.58, 1.18);
    const palmDefs = isMobile
      ? [
          { nx: 0.84, h: 126, lean: -44, baseW: 8.2, fronds: 8, frondLen: 58, depthLayer: 0 as const },
          { nx: 0.94, h: 164, lean: -54, baseW: 9.8, fronds: 9, frondLen: 68, depthLayer: 1 as const }
        ]
      : [
          { nx: 0.80, h: 126, lean: -38, baseW: 7.4, fronds: 8, frondLen: 56, depthLayer: 0 as const },
          { nx: 0.85, h: 168, lean: -58, baseW: 9.2, fronds: 9, frondLen: 70, depthLayer: 0 as const },
          { nx: 0.90, h: 204, lean: -72, baseW: 11.2, fronds: 10, frondLen: 84, depthLayer: 1 as const },
          { nx: 0.96, h: 170, lean: -48, baseW: 9.6, fronds: 10, frondLen: 72, depthLayer: 1 as const }
        ];
    this.palms = palmDefs.map((p, idx) => ({
      nx: p.nx,
      h: p.h * pScale,
      lean: p.lean * pScale,
      baseW: p.baseW * pScale,
      fronds: p.fronds,
      frondLen: p.frondLen * pScale,
      phase: idx * 1.4,
      swaySpeed: 0.68 + rng() * 0.34,
      depthLayer: p.depthLayer
    }));
  }

  private renderChediIslet(
    ctx: CanvasRenderingContext2D,
    cx: number,
    groundY: number,
    s: number,
    rng: () => number
  ): void {
    // Warm architectural upward floodlight aura
    const aura = ctx.createRadialGradient(cx, groundY - 82 * s, 10 * s, cx, groundY - 82 * s, 138 * s);
    aura.addColorStop(0.0, "rgba(255, 218, 126, 0.36)");
    aura.addColorStop(0.42, "rgba(255, 166, 56, 0.12)");
    aura.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, groundY - 82 * s, 138 * s, 0, Math.PI * 2);
    ctx.fill();

    // Upward spotlight beams from island base
    const drawBeam = (bx: number, topX: number, w: number, a: number) => {
      const bg = ctx.createLinearGradient(bx, groundY - 12 * s, topX, groundY - 180 * s);
      bg.addColorStop(0, `rgba(255, 224, 146, ${a})`);
      bg.addColorStop(1, "rgba(255, 210, 120, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 4 * s, groundY - 10 * s);
      ctx.lineTo(topX - w * s, groundY - 175 * s);
      ctx.lineTo(topX + w * s, groundY - 175 * s);
      ctx.lineTo(bx + 4 * s, groundY - 10 * s);
      ctx.closePath();
      ctx.fill();
    };
    drawBeam(cx - 38 * s, cx - 8 * s, 26, 0.09);
    drawBeam(cx + 38 * s, cx + 8 * s, 26, 0.09);

    // Phra Chedi Klang Nam architectural silhouette (Bell-shaped Thai chedi)
    const baseY = groundY - 12 * s;
    const chediGrad = ctx.createLinearGradient(cx - 26 * s, baseY - 188 * s, cx + 32 * s, baseY);
    chediGrad.addColorStop(0.0, "#fffbe6");
    chediGrad.addColorStop(0.18, "#ffe699");
    chediGrad.addColorStop(0.48, "#f3b544");
    chediGrad.addColorStop(0.80, "#b87420");
    chediGrad.addColorStop(1.0, "#5e3810");

    // 1. Octagonal lower terrace (ฐานทักษิณ)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 56 * s, baseY - 12 * s, 112 * s, 14 * s);
    ctx.fillRect(cx - 48 * s, baseY - 22 * s, 96 * s, 10 * s);
    ctx.fillRect(cx - 41 * s, baseY - 30 * s, 82 * s, 8 * s);

    // Subtle shaded pilasters on terrace
    ctx.fillStyle = "rgba(68, 36, 8, 0.34)";
    for (let i = -3; i <= 3; i++) {
      ctx.fillRect(cx + i * 13 * s - 1.5 * s, baseY - 22 * s, 3 * s, 10 * s);
    }

    // 2. Inverted lotus molding (ฐานปัทม์ & มาลัยเถา)
    ctx.fillStyle = chediGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 38 * s, baseY - 30 * s);
    ctx.lineTo(cx + 38 * s, baseY - 30 * s);
    ctx.lineTo(cx + 31 * s, baseY - 42 * s);
    ctx.lineTo(cx - 31 * s, baseY - 42 * s);
    ctx.closePath();
    ctx.fill();

    // 3. Bell-shaped dome (องค์ระฆัง)
    ctx.beginPath();
    ctx.moveTo(cx - 31 * s, baseY - 42 * s);
    ctx.bezierCurveTo(cx - 34 * s, baseY - 62 * s, cx - 26 * s, baseY - 82 * s, cx - 14 * s, baseY - 90 * s);
    ctx.lineTo(cx + 14 * s, baseY - 90 * s);
    ctx.bezierCurveTo(cx + 26 * s, baseY - 82 * s, cx + 34 * s, baseY - 62 * s, cx + 31 * s, baseY - 42 * s);
    ctx.closePath();
    ctx.fill();

    // Shadow side gradient on dome (right side opposite moon on right? subtle cylindrical depth)
    const domeShade = ctx.createLinearGradient(cx - 32 * s, baseY - 66 * s, cx + 32 * s, baseY - 66 * s);
    domeShade.addColorStop(0.0, "rgba(70, 38, 8, 0.28)");
    domeShade.addColorStop(0.45, "rgba(255, 245, 200, 0.14)");
    domeShade.addColorStop(0.75, "rgba(255, 250, 218, 0.22)");
    domeShade.addColorStop(1.0, "rgba(92, 50, 12, 0.24)");
    ctx.fillStyle = domeShade;
    ctx.fill();

    // 4. Square Banlang (บัลลังก์)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 14 * s, baseY - 102 * s, 28 * s, 12 * s);
    ctx.fillStyle = "rgba(88, 48, 12, 0.28)";
    ctx.fillRect(cx - 15 * s, baseY - 98 * s, 30 * s, 2.5 * s);

    // 5. Ringed Plong Chanai spire (ปล้องไฉน)
    ctx.fillStyle = chediGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 10 * s, baseY - 102 * s);
    ctx.lineTo(cx + 10 * s, baseY - 102 * s);
    ctx.lineTo(cx + 3.2 * s, baseY - 158 * s);
    ctx.lineTo(cx - 3.2 * s, baseY - 158 * s);
    ctx.closePath();
    ctx.fill();

    // Horizontal spire rings
    ctx.strokeStyle = "rgba(116, 68, 16, 0.38)";
    ctx.lineWidth = Math.max(0.8, 1.1 * s);
    for (let i = 1; i <= 10; i++) {
      const t = i / 11;
      const ry = baseY - 102 * s - t * 54 * s;
      const rw = (10 - t * 6.5) * s;
      ctx.beginPath();
      ctx.moveTo(cx - rw, ry);
      ctx.lineTo(cx + rw, ry);
      ctx.stroke();
    }

    // 6. Slender pinnacle finial (ปลียอด)
    ctx.fillStyle = "#fff9dc";
    ctx.beginPath();
    ctx.moveTo(cx - 2.6 * s, baseY - 158 * s);
    ctx.lineTo(cx, baseY - 190 * s);
    ctx.lineTo(cx + 2.6 * s, baseY - 158 * s);
    ctx.closePath();
    ctx.fill();

    // Tiny golden pinnacle sparkle halo
    const tipGlow = ctx.createRadialGradient(cx, baseY - 188 * s, 0, cx, baseY - 188 * s, 14 * s);
    tipGlow.addColorStop(0, "rgba(255, 250, 224, 0.85)");
    tipGlow.addColorStop(1, "rgba(255, 200, 96, 0)");
    ctx.fillStyle = tipGlow;
    ctx.beginPath();
    ctx.arc(cx, baseY - 188 * s, 14 * s, 0, Math.PI * 2);
    ctx.fill();

    // Mangrove islet foliage + prop roots
    // Prop roots descending into water
    ctx.strokeStyle = "#08120e";
    ctx.lineWidth = Math.max(1, 1.4 * s);
    for (let i = -24; i <= 24; i++) {
      const rx = cx + i * 5.2 * s;
      const rootLen = (10 + rng() * 14) * s;
      ctx.beginPath();
      ctx.moveTo(rx, groundY - 2 * s);
      ctx.quadraticCurveTo(rx + (rng() - 0.5) * 6 * s, groundY + rootLen * 0.5, rx + (rng() - 0.5) * 10 * s, groundY + rootLen);
      ctx.stroke();
    }

    // Organic irregular mangrove canopy clusters (multi-scale foliage crowns, NOT uniform ovals)
    for (let i = 0; i < 62; i++) {
      const u = (i / 61) * 2 - 1;
      const edgeFade = Math.max(0.20, 1 - Math.pow(Math.abs(u), 1.9));
      const mx = cx + u * 140 * s + (rng() - 0.5) * 14 * s;
      const my = groundY + (rng() - 0.55) * 10 * s + Math.abs(u) * 3.5 * s;
      const rx = (8 + rng() * 14) * s;
      const ry = (6 + rng() * 16 * edgeFade) * s;
      const shade = rng();
      const gCol = Math.round(14 + shade * 24);
      const rCol = Math.round(6 + shade * 12 + (1 - Math.abs(u)) * 16);
      const bCol = Math.round(8 + shade * 12);
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.beginPath();
      ctx.arc(mx, my - ry * 0.2, rx * 0.68, 0, Math.PI * 2);
      ctx.arc(mx - rx * 0.35, my + ry * 0.1, rx * 0.52, 0, Math.PI * 2);
      ctx.arc(mx + rx * 0.38, my + ry * 0.1, rx * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Subtle warm golden rim light on canopy tops near illuminated chedi
      if (Math.abs(u) < 0.72 && rng() < 0.65) {
        ctx.fillStyle = `rgba(255, 200, 96, ${(0.11 * (1 - Math.abs(u))).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my - ry * 0.48, rx * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Wooden observation pier & small Thai sala pavilion extending right of islet
    const pierX = cx + 96 * s;
    const pierY = groundY + 4 * s;
    ctx.fillStyle = "#16202a";
    ctx.fillRect(pierX, pierY - 4 * s, 82 * s, 4.5 * s);
    // Wooden handrails
    ctx.strokeStyle = "#2b3844";
    ctx.lineWidth = Math.max(1, 1.3 * s);
    ctx.beginPath();
    ctx.moveTo(pierX, pierY - 10 * s);
    ctx.lineTo(pierX + 82 * s, pierY - 10 * s);
    ctx.stroke();
    // Pier pilings & lantern posts
    for (let i = 0; i < 8; i++) {
      const px = pierX + i * 11.5 * s;
      ctx.fillStyle = "#0b121a";
      ctx.fillRect(px, pierY - 10 * s, 2.2 * s, 22 * s);
    }
    // Warm pier lanterns
    for (const lx of [pierX + 12 * s, pierX + 46 * s, pierX + 80 * s]) {
      ctx.fillStyle = "#24303a";
      ctx.fillRect(lx - 1 * s, pierY - 17 * s, 2 * s, 13 * s);
      const lg = ctx.createRadialGradient(lx, pierY - 17 * s, 0, lx, pierY - 17 * s, 15 * s);
      lg.addColorStop(0, "rgba(255, 228, 154, 0.96)");
      lg.addColorStop(0.4, "rgba(255, 164, 58, 0.34)");
      lg.addColorStop(1, "rgba(255, 164, 58, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, pierY - 17 * s, 15 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff8dc";
      ctx.beginPath();
      ctx.arc(lx, pierY - 17 * s, 1.7 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const refs: WaterLightSource[] = [
      {
        x: this.chediX + sc.parallaxX * 0.62,
        rgb: "255, 198, 92",
        intensity: 0.96,
        spread: clamp(sc.width * 0.095, 58, 142),
        reach: 0.88
      }
    ];
    for (const b of this.squidBoats) {
      refs.push({
        x: b.nx * sc.width + sc.parallaxX * (0.55 + b.depth * 0.35),
        rgb: "44, 246, 178",
        intensity: 0.66 * b.scale,
        spread: clamp(44 * b.scale, 22, 60),
        reach: 0.44 + b.depth * 0.44,
        startDepth: b.depth
      });
    }
    return refs;
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    ctx.save();
    ctx.translate(parallaxX * 0.25, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle blinking coastal lights
    for (const l of this.coastalLights) {
      const tw = 0.62 + 0.38 * Math.sin(timeSec * 1.9 + l.phase);
      ctx.fillStyle = l.warm
        ? `rgba(255, 212, 136, ${(0.58 * tw).toFixed(3)})`
        : `rgba(182, 226, 255, ${(0.48 * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, horizonY, timeSec, parallaxX } = sc;
    const seaH = height - horizonY;

    // 1. Detailed Squid Fishing Boats (เรือไดหมึก)
    for (const b of this.squidBoats) {
      const bx = b.nx * width + parallaxX * (0.55 + b.depth * 0.35);
      const bob = Math.sin(timeSec * b.speed + b.phase) * (2.4 * b.scale);
      const tilt = Math.cos(timeSec * b.speed * 0.8 + b.phase) * 0.032;
      const by = horizonY + b.depth * (seaH * 0.76) + bob;
      const bs = b.scale * clamp(width / 1280, 0.72, 1.15);
      const glow = 0.86 + 0.14 * Math.sin(timeSec * 2.8 + b.flickerPhase);

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(tilt);
      ctx.scale(b.facing, 1);

      // Volumetric emerald-cyan downward light cones from outrigger booms
      const cone = ctx.createRadialGradient(0, -10 * bs, 2 * bs, 0, -4 * bs, 58 * bs);
      cone.addColorStop(0.0, `rgba(146, 255, 222, ${(0.44 * glow).toFixed(3)})`);
      cone.addColorStop(0.35, `rgba(40, 240, 174, ${(0.18 * glow).toFixed(3)})`);
      cone.addColorStop(1.0, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.ellipse(0, -6 * bs, 60 * bs, 34 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glowing waterline puddle under boat
      const waterGlow = ctx.createRadialGradient(0, 6 * bs, 2, 0, 8 * bs, 44 * bs);
      waterGlow.addColorStop(0, `rgba(82, 255, 200, ${(0.42 * glow).toFixed(3)})`);
      waterGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = waterGlow;
      ctx.beginPath();
      ctx.ellipse(0, 8 * bs, 44 * bs, 10 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Traditional Thai wooden hull with upswept bow + subtle warm cabin bounce light
      ctx.fillStyle = "#06141a";
      ctx.beginPath();
      ctx.moveTo(-26 * bs, -2 * bs);
      ctx.quadraticCurveTo(0, -1 * bs, 25 * bs, -4 * bs);
      ctx.lineTo(31 * bs, -9 * bs); // upswept bow prow
      ctx.lineTo(27 * bs, -1 * bs);
      ctx.lineTo(18 * bs, 6 * bs);
      ctx.lineTo(-21 * bs, 6 * bs);
      ctx.closePath();
      ctx.fill();

      const hullBounce = ctx.createRadialGradient(-2 * bs, -5 * bs, 1, -2 * bs, -3 * bs, 14 * bs);
      hullBounce.addColorStop(0, "rgba(255, 214, 134, 0.22)");
      hullBounce.addColorStop(1, "rgba(255, 214, 134, 0)");
      ctx.fillStyle = hullBounce;
      ctx.beginPath();
      ctx.ellipse(-2 * bs, -3 * bs, 14 * bs, 6 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle green bounce highlight on hull gunwale
      ctx.strokeStyle = `rgba(92, 255, 206, ${(0.42 * glow).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, 1.2 * bs);
      ctx.beginPath();
      ctx.moveTo(-25 * bs, -2 * bs);
      ctx.lineTo(25 * bs, -4 * bs);
      ctx.stroke();

      // Wheelhouse cabin + warm cabin window
      ctx.fillStyle = "#0a1c22";
      ctx.fillRect(-10 * bs, -13 * bs, 16 * bs, 11 * bs);
      ctx.fillStyle = "#ffdfa0";
      ctx.fillRect(-4 * bs, -10.5 * bs, 7 * bs, 3.8 * bs);

      // Mast & outrigger bamboo booms
      ctx.strokeStyle = "#162d34";
      ctx.lineWidth = Math.max(0.9, 1.4 * bs);
      ctx.beginPath();
      ctx.moveTo(2 * bs, -13 * bs);
      ctx.lineTo(2 * bs, -26 * bs);
      ctx.moveTo(-30 * bs, -16 * bs);
      ctx.lineTo(30 * bs, -16 * bs);
      ctx.stroke();

      // Rows of bright metal-halide squid lamps
      for (let i = -3; i <= 3; i++) {
        const lx = i * 9.5 * bs;
        ctx.fillStyle = `rgba(228, 255, 248, ${(0.96 * glow).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, -16 * bs, Math.max(1.0, 1.8 * bs), 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft wake ripple ellipse
      ctx.strokeStyle = `rgba(116, 255, 212, ${(0.22 * glow).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 7 * bs, 28 * bs + Math.sin(timeSec * 2.2 + b.phase) * 4 * bs, 2.8 * bs, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    // 2. Cached Phra Chedi Klang Nam Islet
    const cw = this.chediCache.width / sc.dpr;
    const ch = this.chediCache.height / sc.dpr;
    const isletX = this.chediX + parallaxX * 0.62 - cw * 0.5;
    const isletY = horizonY + 8 * this.chediScale - (ch - 36 * this.chediScale);
    ctx.drawImage(this.chediCache, isletX, isletY, cw, ch);

    // Subtle dynamic firework rim glow on chedi
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(
        this.chediX + parallaxX * 0.62,
        horizonY - 76 * this.chediScale,
        8,
        this.chediX + parallaxX * 0.62,
        horizonY - 76 * this.chediScale,
        96 * this.chediScale
      );
      fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.16).toFixed(3)})`);
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(this.chediX + parallaxX * 0.62, horizonY - 76 * this.chediScale, 96 * this.chediScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Curved sandy beach on right + animated gentle surf foam
    ctx.save();
    ctx.translate(parallaxX * 0.85, 0);

    const waveOffset = Math.sin(timeSec * 1.15) * 7;
    // Animated translucent surf foam ribbon
    ctx.strokeStyle = `rgba(176, 214, 240, ${(0.22 + 0.10 * Math.sin(timeSec * 1.15)).toFixed(3)})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.72 + waveOffset * 0.5, horizonY + 10);
    ctx.bezierCurveTo(
      width * 0.80 + waveOffset,
      horizonY + seaH * 0.22,
      width * 0.73 + waveOffset,
      horizonY + seaH * 0.58,
      width * 0.65 + waveOffset * 0.7,
      height + 8
    );
    ctx.stroke();

    // Wet sand beach silhouette
    const sandGrad = ctx.createLinearGradient(width * 0.66, horizonY, width, height);
    sandGrad.addColorStop(0, "#0b1420");
    sandGrad.addColorStop(0.5, "#070c15");
    sandGrad.addColorStop(1, "#03060c");
    ctx.fillStyle = sandGrad;
    ctx.beginPath();
    ctx.moveTo(width * 0.73, horizonY + 8);
    ctx.bezierCurveTo(
      width * 0.81,
      horizonY + seaH * 0.22,
      width * 0.75,
      horizonY + seaH * 0.56,
      width * 0.67,
      height + 8
    );
    ctx.lineTo(width + 24, height + 8);
    ctx.lineTo(width + 24, horizonY);
    ctx.closePath();
    ctx.fill();

    // Soft moonlit wet-sand specular sheen along the curving surf edge
    ctx.strokeStyle = `rgba(210, 232, 255, ${(0.12 + 0.06 * Math.sin(timeSec * 1.15)).toFixed(3)})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(width * 0.728 + waveOffset * 0.35, horizonY + 10);
    ctx.bezierCurveTo(
      width * 0.808 + waveOffset * 0.65,
      horizonY + seaH * 0.22,
      width * 0.742 + waveOffset * 0.65,
      horizonY + seaH * 0.56,
      width * 0.662 + waveOffset * 0.45,
      height + 8
    );
    ctx.stroke();

    // Coastal boulders
    ctx.fillStyle = "#04080f";
    ctx.beginPath();
    ctx.ellipse(width * 0.79, horizonY + seaH * 0.44, 24, 10, -0.1, 0, Math.PI * 2);
    ctx.ellipse(width * 0.76, horizonY + seaH * 0.46, 15, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // 4. Feathered Coconut Palms swaying organically
    for (const p of this.palms) {
      const rootX = p.nx * width;
      const rootY = horizonY + seaH * (p.depthLayer === 0 ? 0.26 : 0.36);
      const breeze = Math.sin(timeSec * p.swaySpeed + p.phase) * 9;
      const topX = rootX + p.lean + breeze;
      const topY = rootY - p.h;
      const ctrlX = rootX + p.lean * 0.32 + breeze * 0.32;
      const ctrlY = rootY - p.h * 0.55;

      // Tapered ringed trunk
      const segs = 12;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const qx = (t: number) => (1 - t) * (1 - t) * rootX + 2 * (1 - t) * t * ctrlX + t * t * topX;
        const qy = (t: number) => (1 - t) * (1 - t) * rootY + 2 * (1 - t) * t * ctrlY + t * t * topY;
        ctx.strokeStyle = p.depthLayer === 0 ? "#060b14" : "#03060c";
        ctx.lineWidth = p.baseW * (1 - t0 * 0.62);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(qx(t0), qy(t0));
        ctx.lineTo(qx(t1), qy(t1));
        ctx.stroke();
      }

      // Coconut cluster under crown
      ctx.fillStyle = "#080f18";
      ctx.beginPath();
      ctx.arc(topX - 3, topY + 5, 3.6, 0, Math.PI * 2);
      ctx.arc(topX + 4, topY + 5, 3.2, 0, Math.PI * 2);
      ctx.arc(topX, topY + 8, 3.0, 0, Math.PI * 2);
      ctx.fill();

      // Detailed feathered pinnate fronds
      for (let f = 0; f < p.fronds; f++) {
        const spread = (f / (p.fronds - 1)) * 2 - 1;
        const angle = -Math.PI * 0.5 + spread * 1.48 + Math.sin(timeSec * 1.15 + p.phase + f * 0.7) * 0.065;
        const len = p.frondLen * (0.80 + 0.24 * (1 - Math.abs(spread) * 0.35));
        const midX = topX + Math.cos(angle) * len * 0.52;
        const midY = topY + Math.sin(angle) * len * 0.45 - 10;
        const endX = topX + Math.cos(angle) * len;
        const endY = topY + Math.sin(angle) * len + len * 0.38;

        ctx.strokeStyle = p.depthLayer === 0 ? "#060c16" : "#03060b";
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(midX, midY, endX, endY);
        ctx.stroke();

        // Individual drooping leaflets along the stem
        const leaflets = 11;
        ctx.lineWidth = 1.25;
        for (let l = 2; l <= leaflets; l++) {
          const lt = l / leaflets;
          const sx = (1 - lt) * (1 - lt) * topX + 2 * (1 - lt) * lt * midX + lt * lt * endX;
          const sy = (1 - lt) * (1 - lt) * topY + 2 * (1 - lt) * lt * midY + lt * lt * endY;
          const leafLen = Math.sin(lt * Math.PI) * len * 0.25;
          const dirSign = spread >= 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + dirSign * leafLen * 0.28, sy + leafLen);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}
