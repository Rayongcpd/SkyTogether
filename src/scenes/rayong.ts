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

const CHEDI_PARALLAX = 0.45;

export class RayongScene implements SceneModule {
  public readonly id = "rayong" as const;

  private horizonCache = document.createElement("canvas");
  private chediCache = document.createElement("canvas");
  private chediWaterlineCache = document.createElement("canvas");
  private squidBoats: SquidBoat[] = [];
  private palms: PalmTree[] = [];
  private coastalLights: CoastalLight[] = [];
  private chediX = 220;
  private chediScale = 1;
  private chediCx = 208;
  private pierLanternOffsets: number[] = [];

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

    // 2. Pre-render Phra Chedi Klang Nam split cleanly at waterline (horizonY):
    //    - Upper cache (drawn in drawHorizon) reflects cleanly in both WebGL & Canvas 2D water
    //    - Lower waterline cache (drawn in drawForeground) grounds roots & pilings in the bay
    const s = this.chediScale;
    const cacheW = Math.ceil(520 * s);
    const cacheH = Math.ceil(280 * s);
    const cx = Math.round(cacheW * 0.40);
    this.chediCx = cx;
    this.pierLanternOffsets = [98 * s, 130 * s, 162 * s];

    this.chediCache.width = Math.max(1, Math.floor(cacheW * dpr));
    this.chediCache.height = Math.max(1, Math.floor(cacheH * dpr));
    const cctx = this.chediCache.getContext("2d");
    if (cctx) {
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cctx.clearRect(0, 0, cacheW, cacheH);
      this.renderChediUpper(cctx, cx, cacheH, s, rng);
    }

    const waterlineH = Math.ceil(46 * s);
    this.chediWaterlineCache.width = Math.max(1, Math.floor(cacheW * dpr));
    this.chediWaterlineCache.height = Math.max(1, Math.floor(waterlineH * dpr));
    const wctx = this.chediWaterlineCache.getContext("2d");
    if (wctx) {
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wctx.clearRect(0, 0, cacheW, waterlineH);
      this.renderChediWaterline(wctx, cx, 8 * s, s, rng);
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

  private renderChediUpper(
    ctx: CanvasRenderingContext2D,
    cx: number,
    waterlineY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = waterlineY - 10 * s;

    // 1. Subtle night-air atmospheric glow behind lower/mid floodlit chedi
    //    (soft, low-opacity falloff well inside cache bounds — no circular sticker halo)
    const atmoGlow = ctx.createRadialGradient(cx, baseY - 56 * s, 6 * s, cx, baseY - 56 * s, 126 * s);
    atmoGlow.addColorStop(0.0, "rgba(255, 204, 112, 0.13)");
    atmoGlow.addColorStop(0.45, "rgba(235, 162, 66, 0.055)");
    atmoGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = atmoGlow;
    ctx.beginPath();
    ctx.arc(cx, baseY - 56 * s, 126 * s, 0, Math.PI * 2);
    ctx.fill();

    // Two feathered radial uplight washes anchored near the terrace base (zero hard straight edges)
    for (const side of [-1, 1]) {
      const lx = cx + side * 34 * s;
      const ly = baseY - 10 * s;
      const wash = ctx.createRadialGradient(lx, ly, 2 * s, lx, ly - 18 * s, 62 * s);
      wash.addColorStop(0.0, "rgba(255, 214, 134, 0.14)");
      wash.addColorStop(0.48, "rgba(240, 174, 78, 0.05)");
      wash.addColorStop(1.0, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(lx, ly - 18 * s, 62 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Phra Chedi Klang Nam architectural silhouette (warm ivory-white stucco lit from below
    //    by golden-amber floodlights — peak luminance kept modest so WebGL bloom stays crisp)
    const chediGrad = ctx.createLinearGradient(cx, baseY, cx, baseY - 190 * s);
    chediGrad.addColorStop(0.0, "#dfb664"); // warm floodlit terrace base
    chediGrad.addColorStop(0.28, "#e8cc88"); // brightest lower/mid bell dome
    chediGrad.addColorStop(0.52, "#d8b264"); // mid upper bell & banlang
    chediGrad.addColorStop(0.76, "#c2964a"); // naturally dimming spire
    chediGrad.addColorStop(1.0, "#a8803e"); // upper finial in cooler night air

    // Helper for 3D cylindrical horizontal shading across circular/octagonal tiers
    const applyCylShade = (halfW: number, yCenter: number, strength = 1) => {
      const sg = ctx.createLinearGradient(cx - halfW, yCenter, cx + halfW, yCenter);
      sg.addColorStop(0.0, `rgba(54, 32, 12, ${(0.34 * strength).toFixed(3)})`);
      sg.addColorStop(0.28, `rgba(255, 238, 192, ${(0.04 * strength).toFixed(3)})`);
      sg.addColorStop(0.62, `rgba(255, 242, 200, ${(0.14 * strength).toFixed(3)})`);
      sg.addColorStop(1.0, `rgba(48, 28, 10, ${(0.28 * strength).toFixed(3)})`);
      ctx.fillStyle = sg;
    };

    // 2a. Stepped octagonal base & terrace (ฐานเขียง, ฐานทักษิณ, low กำแพงแก้ว wall)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 59 * s, baseY - 10 * s, 118 * s, 14 * s);
    applyCylShade(59 * s, baseY - 3 * s, 0.85);
    ctx.fillRect(cx - 59 * s, baseY - 10 * s, 118 * s, 14 * s);

    // Beveled molding lip on lower plinth
    ctx.fillStyle = "rgba(248, 222, 158, 0.34)";
    ctx.fillRect(cx - 58 * s, baseY - 10 * s, 116 * s, 1.5 * s);
    ctx.fillStyle = "rgba(58, 34, 12, 0.32)";
    ctx.fillRect(cx - 59 * s, baseY - 8.5 * s, 118 * s, 1.2 * s);

    // Middle terrace (ฐานทักษิณ)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 49 * s, baseY - 21 * s, 98 * s, 11 * s);
    applyCylShade(49 * s, baseY - 15 * s, 0.9);
    ctx.fillRect(cx - 49 * s, baseY - 21 * s, 98 * s, 11 * s);

    // Subtle delicate pilasters along terrace
    ctx.fillStyle = "rgba(62, 36, 12, 0.22)";
    for (let i = -3; i <= 3; i++) {
      ctx.fillRect(cx + i * 12.5 * s - 0.9 * s, baseY - 19.5 * s, 1.8 * s, 8.5 * s);
    }
    ctx.fillStyle = "rgba(248, 222, 158, 0.36)";
    ctx.fillRect(cx - 49.5 * s, baseY - 21 * s, 99 * s, 1.4 * s);
    ctx.fillStyle = "rgba(58, 34, 12, 0.30)";
    ctx.fillRect(cx - 48.5 * s, baseY - 19.6 * s, 97 * s, 1.1 * s);

    // Low inner terrace / กำแพงแก้ว parapet
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 41 * s, baseY - 29 * s, 82 * s, 8 * s);
    applyCylShade(41 * s, baseY - 25 * s, 0.92);
    ctx.fillRect(cx - 41 * s, baseY - 29 * s, 82 * s, 8 * s);
    ctx.fillStyle = "rgba(248, 224, 162, 0.34)";
    ctx.fillRect(cx - 41.5 * s, baseY - 29 * s, 83 * s, 1.3 * s);
    ctx.fillStyle = "rgba(58, 34, 12, 0.28)";
    ctx.fillRect(cx - 40.5 * s, baseY - 27.6 * s, 81 * s, 1 * s);

    // Tiny warm floodlight fixtures tucked along terrace base
    for (const fx of [cx - 32 * s, cx, cx + 32 * s]) {
      const fl = ctx.createRadialGradient(fx, baseY - 8 * s, 0, fx, baseY - 8 * s, 10 * s);
      fl.addColorStop(0, "rgba(255, 226, 154, 0.26)");
      fl.addColorStop(1, "rgba(255, 190, 92, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.arc(fx, baseY - 8 * s, 10 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2b. Inverted lotus molding (ฐานปัทม์) & 3-tier circular moldings (มาลัยเถา)
    ctx.fillStyle = chediGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 39 * s, baseY - 29 * s);
    ctx.lineTo(cx + 39 * s, baseY - 29 * s);
    ctx.quadraticCurveTo(cx + 36 * s, baseY - 34 * s, cx + 32 * s, baseY - 37 * s);
    ctx.lineTo(cx - 32 * s, baseY - 37 * s);
    ctx.quadraticCurveTo(cx - 36 * s, baseY - 34 * s, cx - 39 * s, baseY - 29 * s);
    ctx.closePath();
    ctx.fill();
    applyCylShade(39 * s, baseY - 33 * s, 0.95);
    ctx.fill();

    const tiers = [
      { y0: 37, y1: 41, w0: 31, w1: 28.5 },
      { y0: 41, y1: 45, w0: 28.5, w1: 26 },
      { y0: 45, y1: 49, w0: 26, w1: 24.5 }
    ];
    for (const t of tiers) {
      ctx.fillStyle = chediGrad;
      ctx.beginPath();
      ctx.moveTo(cx - t.w0 * s, baseY - t.y0 * s);
      ctx.lineTo(cx + t.w0 * s, baseY - t.y0 * s);
      ctx.lineTo(cx + t.w1 * s, baseY - t.y1 * s);
      ctx.lineTo(cx - t.w1 * s, baseY - t.y1 * s);
      ctx.closePath();
      ctx.fill();
      applyCylShade(t.w0 * s, baseY - ((t.y0 + t.y1) * 0.5) * s, 0.95);
      ctx.fill();

      // Underside shadow groove & warm lit bevel top
      ctx.strokeStyle = "rgba(58, 34, 12, 0.34)";
      ctx.lineWidth = Math.max(0.7, 1.0 * s);
      ctx.beginPath();
      ctx.moveTo(cx - t.w0 * s, baseY - t.y0 * s);
      ctx.lineTo(cx + t.w0 * s, baseY - t.y0 * s);
      ctx.stroke();

      ctx.strokeStyle = "rgba(250, 226, 168, 0.30)";
      ctx.lineWidth = Math.max(0.6, 0.85 * s);
      ctx.beginPath();
      ctx.moveTo(cx - t.w1 * s, baseY - (t.y1 - 0.8) * s);
      ctx.lineTo(cx + t.w1 * s, baseY - (t.y1 - 0.8) * s);
      ctx.stroke();
    }

    // 2c. Graceful Thai bell-shaped dome (องค์ระฆัง) with bell-mouth lip (ปากระฆัง)
    ctx.fillStyle = chediGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 26.5 * s, baseY - 49 * s);
    ctx.bezierCurveTo(cx - 26.2 * s, baseY - 58 * s, cx - 22.8 * s, baseY - 82 * s, cx - 12.5 * s, baseY - 94 * s);
    ctx.lineTo(cx + 12.5 * s, baseY - 94 * s);
    ctx.bezierCurveTo(cx + 22.8 * s, baseY - 82 * s, cx + 26.2 * s, baseY - 58 * s, cx + 26.5 * s, baseY - 49 * s);
    ctx.closePath();
    ctx.fill();

    // Cylindrical + subtle moonlit right-flank depth on bell dome
    applyCylShade(26.5 * s, baseY - 70 * s, 1.05);
    ctx.fill();

    // Soft bottom-up falloff so lower bell reads brightest from ground floodlights
    const domeVert = ctx.createLinearGradient(cx, baseY - 49 * s, cx, baseY - 94 * s);
    domeVert.addColorStop(0.0, "rgba(255, 226, 152, 0.16)");
    domeVert.addColorStop(0.55, "rgba(255, 220, 140, 0.0)");
    domeVert.addColorStop(1.0, "rgba(48, 28, 10, 0.16)");
    ctx.fillStyle = domeVert;
    ctx.fill();

    // Delicate bell-mouth lip highlight
    ctx.strokeStyle = "rgba(58, 34, 12, 0.30)";
    ctx.lineWidth = Math.max(0.8, 1.1 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 26.5 * s, baseY - 49 * s);
    ctx.lineTo(cx + 26.5 * s, baseY - 49 * s);
    ctx.stroke();

    // 2d. Square throne (บัลลังก์) with slight cornice overhang & colonnade (เสาหาร)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 13.5 * s, baseY - 104 * s, 27 * s, 10 * s);
    applyCylShade(13.5 * s, baseY - 99 * s, 0.9);
    ctx.fillRect(cx - 13.5 * s, baseY - 104 * s, 27 * s, 10 * s);
    // Cornice lip
    ctx.fillStyle = "#d9b468";
    ctx.fillRect(cx - 15 * s, baseY - 105.5 * s, 30 * s, 2.2 * s);
    ctx.fillStyle = "rgba(54, 30, 10, 0.34)";
    ctx.fillRect(cx - 14.2 * s, baseY - 103.3 * s, 28.4 * s, 1.5 * s);
    ctx.fillRect(cx - 13.5 * s, baseY - 94 * s, 27 * s, 1.2 * s);

    // Colonnade neck (เสาหาร)
    ctx.fillStyle = chediGrad;
    ctx.fillRect(cx - 9.8 * s, baseY - 110 * s, 19.6 * s, 4.5 * s);
    applyCylShade(9.8 * s, baseY - 107.8 * s, 0.9);
    ctx.fillRect(cx - 9.8 * s, baseY - 110 * s, 19.6 * s, 4.5 * s);
    ctx.fillStyle = "rgba(58, 34, 12, 0.30)";
    for (let i = -1.5; i <= 1.5; i++) {
      ctx.fillRect(cx + i * 4.2 * s - 0.6 * s, baseY - 110 * s, 1.2 * s, 4.5 * s);
    }

    // 2e. Concave-tapered ringed Plong Chanai spire (ปล้องไฉน)
    const spireBot = baseY - 110 * s;
    const spireTop = baseY - 160 * s;
    const spireHalfW = (t: number) => 9.5 * (1 - t) * (1 - t) * 0.42 + 9.5 * (1 - t) * 0.58 + 2.9 * t * t;
    ctx.fillStyle = chediGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 9.5 * s, spireBot);
    ctx.quadraticCurveTo(cx - 5.4 * s, baseY - 136 * s, cx - 2.9 * s, spireTop);
    ctx.lineTo(cx + 2.9 * s, spireTop);
    ctx.quadraticCurveTo(cx + 5.4 * s, baseY - 136 * s, cx + 9.5 * s, spireBot);
    ctx.closePath();
    ctx.fill();

    // Subtle cylindrical shading on spire
    const spireShade = ctx.createLinearGradient(cx - 9.5 * s, baseY - 135 * s, cx + 9.5 * s, baseY - 135 * s);
    spireShade.addColorStop(0.0, "rgba(48, 28, 10, 0.34)");
    spireShade.addColorStop(0.55, "rgba(255, 232, 178, 0.08)");
    spireShade.addColorStop(1.0, "rgba(44, 26, 8, 0.28)");
    ctx.fillStyle = spireShade;
    ctx.fill();

    // 13 fine horizontal ring grooves + subtle warm underside catch-lights
    for (let i = 1; i <= 13; i++) {
      const t = i / 14;
      const ry = spireBot - t * 50 * s;
      const rw = spireHalfW(t) * s;
      ctx.strokeStyle = "rgba(62, 36, 12, 0.40)";
      ctx.lineWidth = Math.max(0.65, 0.85 * s);
      ctx.beginPath();
      ctx.moveTo(cx - rw, ry);
      ctx.lineTo(cx + rw, ry);
      ctx.stroke();

      ctx.strokeStyle = "rgba(246, 218, 156, 0.20)";
      ctx.lineWidth = Math.max(0.5, 0.65 * s);
      ctx.beginPath();
      ctx.moveTo(cx - rw * 0.85, ry + 0.9 * s);
      ctx.lineTo(cx + rw * 0.85, ry + 0.9 * s);
      ctx.stroke();
    }

    // 2f. Slender tapered finial (ปลียอด) & tiny lotus-bud bead (เม็ดน้ำค้าง) — no glowing bulb orb!
    const finialGrad = ctx.createLinearGradient(cx, baseY - 160 * s, cx, baseY - 189 * s);
    finialGrad.addColorStop(0.0, "#cfab62");
    finialGrad.addColorStop(1.0, "#a88240");
    ctx.fillStyle = finialGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 2.4 * s, baseY - 160 * s);
    ctx.lineTo(cx - 0.5 * s, baseY - 189 * s);
    ctx.lineTo(cx + 0.5 * s, baseY - 189 * s);
    ctx.lineTo(cx + 2.4 * s, baseY - 160 * s);
    ctx.closePath();
    ctx.fill();

    // Tiny lotus-bud finial bead (เม็ดน้ำค้าง)
    ctx.fillStyle = "#d9b872";
    ctx.beginPath();
    ctx.arc(cx, baseY - 190 * s, 1.25 * s, 0, Math.PI * 2);
    ctx.fill();

    // Minimal whisper-soft gleam on the finial tip
    const tipGleam = ctx.createRadialGradient(cx, baseY - 190 * s, 0, cx, baseY - 190 * s, 4.2 * s);
    tipGleam.addColorStop(0, "rgba(248, 224, 164, 0.16)");
    tipGleam.addColorStop(1, "rgba(248, 210, 128, 0)");
    ctx.fillStyle = tipGleam;
    ctx.beginPath();
    ctx.arc(cx, baseY - 190 * s, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();

    // 3. Organic irregular mangrove canopy clusters wrapping base down to waterline
    for (let i = 0; i < 64; i++) {
      const u = (i / 63) * 2 - 1;
      const edgeFade = Math.max(0.22, 1 - Math.pow(Math.abs(u), 1.85));
      const mx = cx - 7 * s + u * 133 * s + (rng() - 0.5) * 12 * s;
      const my = waterlineY - 9 * s + (rng() - 0.45) * 8 * s + Math.abs(u) * 2.5 * s;
      const rx = (8 + rng() * 14) * s;
      const ry = (6 + rng() * 15 * edgeFade) * s;
      const shade = rng();
      const gCol = Math.round(14 + shade * 24);
      const rCol = Math.round(6 + shade * 12 + (1 - Math.abs(u)) * 14);
      const bCol = Math.round(8 + shade * 12);
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.beginPath();
      ctx.arc(mx, my - ry * 0.2, rx * 0.68, 0, Math.PI * 2);
      ctx.arc(mx - rx * 0.35, my + ry * 0.14, rx * 0.52, 0, Math.PI * 2);
      ctx.arc(mx + rx * 0.38, my + ry * 0.14, rx * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Subtle warm golden rim light on canopy crowns near the floodlit chedi
      if (Math.abs(u) < 0.72 && rng() < 0.65) {
        ctx.fillStyle = `rgba(248, 198, 102, ${(0.10 * (1 - Math.abs(u))).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my - ry * 0.46, rx * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Wooden observation pier above waterline (pilings meet waterlineY cleanly)
    const pierX = cx + 86 * s;
    const pierLen = 80 * s;
    const deckY = waterlineY - 6 * s;
    ctx.fillStyle = "#16202a";
    ctx.fillRect(pierX, deckY, pierLen, 4 * s);
    // Wooden handrails
    ctx.strokeStyle = "#2b3844";
    ctx.lineWidth = Math.max(1, 1.25 * s);
    ctx.beginPath();
    ctx.moveTo(pierX, deckY - 6 * s);
    ctx.lineTo(pierX + pierLen, deckY - 6 * s);
    ctx.stroke();
    // Upper pier pilings ending right at waterlineY (seam matches renderChediWaterline)
    for (let i = 0; i < 8; i++) {
      const px = pierX + i * 11.4 * s;
      ctx.fillStyle = "#0b121a";
      ctx.fillRect(px, deckY - 6 * s, 2.2 * s, 12 * s);
    }
    // 3 warm pier lanterns with generous unclipped soft glows
    for (const off of this.pierLanternOffsets) {
      const lx = cx + off;
      const ly = deckY - 12 * s;
      ctx.fillStyle = "#24303a";
      ctx.fillRect(lx - 0.9 * s, ly, 1.8 * s, 12 * s);
      const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 16 * s);
      lg.addColorStop(0.0, "rgba(255, 224, 148, 0.78)");
      lg.addColorStop(0.38, "rgba(255, 168, 66, 0.26)");
      lg.addColorStop(1.0, "rgba(255, 160, 56, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 16 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd98a";
      ctx.beginPath();
      ctx.arc(lx, ly, 1.6 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderChediWaterline(
    ctx: CanvasRenderingContext2D,
    cx: number,
    wlY: number,
    s: number,
    rng: () => number
  ): void {
    // Soft dark mudflat / island ambient-occlusion contact shadow along waterline
    const ao = ctx.createLinearGradient(cx, wlY - 1 * s, cx, wlY + 13 * s);
    ao.addColorStop(0.0, "rgba(3, 8, 16, 0.58)");
    ao.addColorStop(0.55, "rgba(3, 8, 16, 0.24)");
    ao.addColorStop(1.0, "rgba(3, 8, 16, 0)");
    ctx.fillStyle = ao;
    ctx.beginPath();
    ctx.ellipse(cx - 18 * s, wlY + 1 * s, 126 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Submerged mangrove prop roots (รากโกงกาง) fading softly into bay water
    ctx.lineWidth = Math.max(0.9, 1.3 * s);
    for (let i = -24; i <= 21; i++) {
      const rx = cx - 4 * s + i * 5.2 * s;
      const rootLen = (8 + rng() * 7) * s;
      const rg = ctx.createLinearGradient(rx, wlY - 3 * s, rx, wlY + rootLen);
      rg.addColorStop(0.0, "#081310");
      rg.addColorStop(0.55, "rgba(8, 18, 18, 0.72)");
      rg.addColorStop(1.0, "rgba(6, 14, 22, 0.16)");
      ctx.strokeStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx, wlY - 3 * s);
      ctx.quadraticCurveTo(
        rx + (rng() - 0.5) * 5 * s,
        wlY + rootLen * 0.45,
        rx + (rng() - 0.5) * 8 * s,
        wlY + rootLen
      );
      ctx.stroke();
    }

    // Lower wooden pier pilings continuing cleanly below waterline
    const pierX = cx + 86 * s;
    for (let i = 0; i < 8; i++) {
      const px = pierX + i * 11.4 * s;
      const pg = ctx.createLinearGradient(px, wlY, px, wlY + 13 * s);
      pg.addColorStop(0.0, "rgba(9, 15, 22, 0.92)");
      pg.addColorStop(0.65, "rgba(7, 13, 20, 0.46)");
      pg.addColorStop(1.0, "rgba(6, 12, 18, 0.12)");
      ctx.fillStyle = pg;
      ctx.fillRect(px, wlY, 2.2 * s, 13 * s);

      // Soft dark contact shadow right at each piling's waterline intersection
      ctx.fillStyle = "rgba(2, 6, 14, 0.52)";
      ctx.beginPath();
      ctx.ellipse(px + 1.1 * s, wlY + 0.5 * s, 4.2 * s, 1.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const chediScreenX = this.chediX + sc.parallaxX * CHEDI_PARALLAX;
    const refs: WaterLightSource[] = [
      {
        x: chediScreenX,
        rgb: "255, 198, 92",
        intensity: 0.52,
        spread: clamp(sc.width * 0.07, 46, 108),
        reach: 0.78
      }
    ];
    for (const off of this.pierLanternOffsets) {
      refs.push({
        x: chediScreenX + off,
        rgb: "255, 196, 104",
        intensity: 0.24,
        spread: clamp(16 * this.chediScale, 10, 22),
        reach: 0.28
      });
    }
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

    // Cached upper Phra Chedi Klang Nam islet drawn in drawHorizon so planar
    // water reflections (both WebGL & Canvas 2D) capture the real chedi & pier lamps
    const chediScreenX = this.chediX + parallaxX * CHEDI_PARALLAX;
    const cw = this.chediCache.width / sc.dpr;
    const ch = this.chediCache.height / sc.dpr;
    ctx.drawImage(this.chediCache, chediScreenX - this.chediCx, horizonY - ch, cw, ch);

    // Subtle dynamic firework rim glow on chedi (also reflected cleanly in water)
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(
        chediScreenX,
        horizonY - 76 * this.chediScale,
        8,
        chediScreenX,
        horizonY - 76 * this.chediScale,
        96 * this.chediScale
      );
      fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.14).toFixed(3)})`);
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(chediScreenX, horizonY - 76 * this.chediScale, 96 * this.chediScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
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

    // 2. Grounded Phra Chedi Klang Nam waterline (AO shadow, prop roots, submerged pier pilings)
    const chediScreenX = this.chediX + parallaxX * CHEDI_PARALLAX;
    const wlw = this.chediWaterlineCache.width / sc.dpr;
    const wlh = this.chediWaterlineCache.height / sc.dpr;
    ctx.drawImage(
      this.chediWaterlineCache,
      chediScreenX - this.chediCx,
      horizonY - 8 * this.chediScale,
      wlw,
      wlh
    );

    // Subtle animated waterline contact ripples lapping against mangrove roots & pier pilings
    ctx.strokeStyle = "rgba(165, 208, 236, 0.12)";
    ctx.lineWidth = Math.max(0.8, 1.0 * this.chediScale);
    const rippleSpans = [
      { ox: -102, halfW: 30, phase: 0.0 },
      { ox: -42, halfW: 38, phase: 1.7 },
      { ox: 26, halfW: 36, phase: 3.1 },
      { ox: 102, halfW: 24, phase: 4.4 },
      { ox: 146, halfW: 26, phase: 5.3 }
    ];
    for (const r of rippleSpans) {
      const wave = Math.sin(timeSec * 1.45 + r.phase);
      const rx = chediScreenX + r.ox * this.chediScale + wave * 2.5 * this.chediScale;
      const ry = horizonY + (1.8 + 0.6 * Math.cos(timeSec * 1.1 + r.phase)) * this.chediScale;
      const hw = r.halfW * this.chediScale * (0.9 + 0.12 * wave);
      ctx.beginPath();
      ctx.moveTo(rx - hw, ry);
      ctx.lineTo(rx + hw, ry);
      ctx.stroke();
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
