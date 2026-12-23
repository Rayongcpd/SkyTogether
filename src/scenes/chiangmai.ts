import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, fbm1D, makeSeededRandom } from "../engine/noise";

interface SkyLanternItem {
  x: number;
  y: number;
  vy: number;
  driftAmp: number;
  phase: number;
  depth: number;
  flicker: number;
}

interface FloatingKrathong {
  x: number;
  depth: number;
  speed: number;
  phase: number;
  scale: number;
  petalColor: string;
}

interface BridgeLantern {
  x: number;
  y: number;
  phase: number;
  warm: boolean;
}

interface CityLightDot {
  x: number;
  y: number;
  r: number;
  phase: number;
}

interface BridgeCar {
  u: number;
  speed: number;
  dir: 1 | -1;
}

const PAD_X = 32;

export class ChiangMaiScene implements SceneModule {
  public readonly id = "chiangmai" as const;

  private horizonCache = document.createElement("canvas");
  private skyLanterns: SkyLanternItem[] = [];
  private krathongs: FloatingKrathong[] = [];
  private bridgeLanterns: BridgeLantern[] = [];
  private foothillLights: CityLightDot[] = [];
  private bridgeCars: BridgeCar[] = [];
  private doiSuthepX = 280;
  private doiSuthepY = 300;
  private templeX = 200;
  private templeScale = 1;
  private bridgeStartX = 680;
  private bridgeDeckY = 468;
  private width = 1280;
  private horizonY = 490;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.width = width;
    this.horizonY = horizonY;

    const isMobile = width < 640;
    const rng = makeSeededRandom(50000);
    this.templeX = width * (isMobile ? 0.20 : 0.19);
    this.templeScale = clamp(Math.min(width / 1280, height / 760), isMobile ? 0.62 : 0.76, 1.15);
    this.bridgeStartX = width * (isMobile ? 0.56 : 0.53);
    this.bridgeDeckY = horizonY + 1 - 22 * this.templeScale;

    const cacheW = width + PAD_X * 2;
    this.horizonCache.width = Math.max(1, Math.floor(cacheW * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const hctx = this.horizonCache.getContext("2d");

    this.bridgeLanterns = [];
    this.foothillLights = [];
    this.bridgeCars = [];

    if (hctx) {
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, cacheW, horizonY);
      hctx.save();
      hctx.translate(PAD_X, 0);

      // 1. 3-Layer Atmospheric Doi Suthep Mountains
      const steps = 120;
      // Layer A: Distant high Suthep-Pui indigo crest
      const farGrad = hctx.createLinearGradient(0, horizonY - 190 * this.templeScale, 0, horizonY);
      farGrad.addColorStop(0, "#1c2848");
      farGrad.addColorStop(0.6, "#111a32");
      farGrad.addColorStop(1, "#090f20");
      hctx.fillStyle = farGrad;
      hctx.beginPath();
      hctx.moveTo(-PAD_X, horizonY + 1);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = -PAD_X + u * cacheW;
        const mask =
          Math.exp(-Math.pow((u - 0.24) / 0.24, 2)) * 138 +
          Math.exp(-Math.pow((u - 0.62) / 0.28, 2)) * 78 +
          Math.exp(-Math.pow((u - 0.92) / 0.22, 2)) * 96;
        const detail = fbm1D(u * 6.5, 4, 307) * 26;
        const y = horizonY - clamp((mask + detail) * this.templeScale, 18, horizonY * 0.48);
        hctx.lineTo(x, y);
      }
      hctx.lineTo(width + PAD_X, horizonY + 1);
      hctx.closePath();
      hctx.fill();

      // Soft valley mist separating far crest from mid Doi Suthep ridge
      const valleyMist1 = hctx.createLinearGradient(0, horizonY - 108 * this.templeScale, 0, horizonY - 38 * this.templeScale);
      valleyMist1.addColorStop(0, "rgba(164, 186, 224, 0)");
      valleyMist1.addColorStop(0.55, "rgba(182, 174, 198, 0.11)");
      valleyMist1.addColorStop(1, "rgba(255, 190, 118, 0)");
      hctx.fillStyle = valleyMist1;
      hctx.fillRect(-PAD_X, horizonY - 108 * this.templeScale, cacheW, 70 * this.templeScale);

      // Layer B: Mid Doi Suthep ridge (hosts Wat Phra That Doi Suthep)
      const ridgePts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = -PAD_X + u * cacheW;
        const doiMask = Math.exp(-Math.pow((u - 0.29) / 0.24, 2)) * 102;
        const sideRidge =
          Math.exp(-Math.pow((u - 0.04) / 0.16, 2)) * 46 +
          Math.exp(-Math.pow((u - 0.68) / 0.22, 2)) * 42 +
          Math.exp(-Math.pow((u - 0.95) / 0.18, 2)) * 52;
        const detail = fbm1D(u * 9.0, 4, 519) * 24;
        const y = horizonY - clamp((doiMask + sideRidge + detail) * this.templeScale, 12, horizonY * 0.40);
        ridgePts.push({ x, y });
      }
      const mGrad = hctx.createLinearGradient(0, horizonY - 135 * this.templeScale, 0, horizonY);
      mGrad.addColorStop(0, "#121a30");
      mGrad.addColorStop(0.62, "#0b1122");
      mGrad.addColorStop(1, "#070b17");
      hctx.fillStyle = mGrad;
      hctx.beginPath();
      hctx.moveTo(-PAD_X, horizonY + 1);
      for (const p of ridgePts) hctx.lineTo(p.x, p.y);
      hctx.lineTo(width + PAD_X, horizonY + 1);
      hctx.closePath();
      hctx.fill();

      const doiSample = ridgePts[Math.round(steps * 0.30)];
      this.doiSuthepX = doiSample.x;
      this.doiSuthepY = doiSample.y + 8 * this.templeScale;

      // Soft warm valley haze over Ping River foothills
      const haze = hctx.createLinearGradient(0, horizonY - 58, 0, horizonY);
      haze.addColorStop(0, "rgba(255, 178, 88, 0)");
      haze.addColorStop(1, "rgba(255, 168, 72, 0.13)");
      hctx.fillStyle = haze;
      hctx.fillRect(-PAD_X, horizonY - 58, cacheW, 58);

      // Subtle warm Chiang Mai city-edge lights twinkling along mountain foothills
      const cityLights = isMobile ? 16 : 32;
      for (let i = 0; i < cityLights; i++) {
        const u = 0.06 + rng() * 0.88;
        this.foothillLights.push({
          x: u * width,
          y: horizonY - (10 + rng() * 16) * this.templeScale,
          r: 0.65 + rng() * 0.85,
          phase: rng() * Math.PI * 2
        });
      }

      // Layer C: Dark forested foreground Ping River banks
      hctx.fillStyle = "#080c17";
      hctx.beginPath();
      hctx.moveTo(-PAD_X, horizonY + 1);
      for (let i = 0; i <= 76; i++) {
        const u = i / 76;
        const x = -PAD_X + u * cacheW;
        const th = 8 + Math.sin(u * 44) * 3 + fbm1D(u * 20, 3, 711) * 13;
        hctx.lineTo(x, horizonY - th * this.templeScale);
      }
      hctx.lineTo(width + PAD_X, horizonY + 1);
      hctx.closePath();
      hctx.fill();

      // 2. Authentic Lanna Temple Compound (Chedi + 3-tier Viharn + Tung Flags)
      this.drawLannaTemple(hctx, this.templeX, horizonY + 1, this.templeScale, rng);

      // 3. Arched Ping River Bridge with crisp soffit lighting & Lanna lantern garlands
      this.drawLanternBridge(hctx, this.bridgeStartX, width + PAD_X, horizonY + 1, this.templeScale, rng);

      hctx.restore();
    }

    // Traffic lights crossing Ping River bridge
    for (let i = 0; i < 6; i++) {
      this.bridgeCars.push({
        u: rng(),
        speed: 0.032 + rng() * 0.025,
        dir: i % 2 === 0 ? 1 : -1
      });
    }

    // 4. Yi Peng Sky Lantern River (rising gracefully BEHIND mountains, temple & bridge)
    const baseCount =
      quality === "high"
        ? isMobile
          ? 22
          : 38
        : quality === "medium"
          ? isMobile
            ? 16
            : 26
          : isMobile
            ? 12
            : 18;
    this.skyLanterns = [];
    for (let i = 0; i < baseCount; i++) {
      const depth = 0.34 + Math.pow(rng(), 1.35) * 0.66;
      this.skyLanterns.push({
        x: width * (0.04 + rng() * 0.92),
        y: horizonY * (0.14 + rng() * 0.72),
        vy: 9 + depth * 15 + rng() * 5,
        driftAmp: 10 + depth * 16,
        phase: rng() * Math.PI * 2,
        depth,
        flicker: 2.2 + rng() * 2.6
      });
    }

    // 5. Nocturnal Floating Krathongs strictly within depth 0.10..0.34
    const krathongCount = isMobile ? 5 : 8;
    const petals = ["#c87290", "#d4b66c", "#c97d52", "#9e7cb8", "#cbbda2"];
    this.krathongs = [];
    for (let i = 0; i < krathongCount; i++) {
      const depth = 0.10 + (i / Math.max(1, krathongCount - 1)) * 0.24;
      this.krathongs.push({
        x: width * (0.08 + (i / krathongCount) * 0.84 + (rng() - 0.5) * 0.06),
        depth,
        speed: 4.5 + rng() * 6.5,
        phase: rng() * Math.PI * 2,
        scale: 0.72 + rng() * 0.42,
        petalColor: petals[i % petals.length]
      });
    }
  }

  private drawGardenTrees(ctx: CanvasRenderingContext2D, x: number, baseY: number, s: number, rng: () => number): void {
    ctx.fillStyle = "#0a111a";
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * 12 * s;
      const r = (9 + rng() * 7) * s;
      ctx.beginPath();
      ctx.arc(x + ox, baseY - r * 0.65, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTungFlag(ctx: CanvasRenderingContext2D, x: number, baseY: number, s: number): void {
    const h = 28 * s;
    ctx.strokeStyle = "#463626";
    ctx.lineWidth = Math.max(0.8, 1.1 * s);
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - h);
    ctx.stroke();

    // Hanging Lanna cloth banner
    const fg = ctx.createLinearGradient(x, baseY - h, x, baseY - 6 * s);
    fg.addColorStop(0, "rgba(255, 226, 152, 0.82)");
    fg.addColorStop(1, "rgba(218, 134, 62, 0.62)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(x, baseY - h + 2 * s);
    ctx.lineTo(x + 4.8 * s, baseY - h + 4 * s);
    ctx.lineTo(x + 3.2 * s, baseY - 7 * s);
    ctx.lineTo(x, baseY - 6 * s);
    ctx.closePath();
    ctx.fill();
  }

  private drawLannaTemple(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    s: number,
    rng: () => number
  ): void {
    // Warm architectural golden floodlight aura behind Chedi & Viharn
    const aura = ctx.createRadialGradient(cx + 18 * s, baseY - 56 * s, 8 * s, cx + 18 * s, baseY - 56 * s, 138 * s);
    aura.addColorStop(0, "rgba(255, 208, 112, 0.34)");
    aura.addColorStop(0.5, "rgba(255, 148, 48, 0.12)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx + 18 * s, baseY - 56 * s, 138 * s, 0, Math.PI * 2);
    ctx.fill();

    this.drawGardenTrees(ctx, cx - 50 * s, baseY - 5 * s, s, rng);
    this.drawGardenTrees(ctx, cx + 120 * s, baseY - 5 * s, s, rng);

    // Continuous stone riverfront terrace uniting compound flush at waterline
    const terraceGrad = ctx.createLinearGradient(0, baseY - 10 * s, 0, baseY);
    terraceGrad.addColorStop(0, "#7a5328");
    terraceGrad.addColorStop(1, "#181312");
    ctx.fillStyle = terraceGrad;
    ctx.fillRect(cx - 48 * s, baseY - 8 * s, 174 * s, 8 * s);
    ctx.fillStyle = "rgba(8, 6, 10, 0.85)";
    ctx.fillRect(cx - 50 * s, baseY - 2 * s, 178 * s, 3 * s);

    // Subtle slender Lanna Tung flags flanking courtyard
    this.drawTungFlag(ctx, cx - 40 * s, baseY - 8 * s, s);
    this.drawTungFlag(ctx, cx + 41 * s, baseY - 8 * s, s);
    this.drawTungFlag(ctx, cx + 110 * s, baseY - 8 * s, s * 0.9);

    // Sculpted Lanna golden Chedi
    const chediBaseY = baseY - 7 * s;
    const cGrad = ctx.createLinearGradient(cx - 24 * s, chediBaseY - 122 * s, cx + 24 * s, chediBaseY);
    cGrad.addColorStop(0, "#fff8d6");
    cGrad.addColorStop(0.32, "#f4bf54");
    cGrad.addColorStop(0.76, "#b46f20");
    cGrad.addColorStop(1, "#4e2d0e");
    ctx.fillStyle = cGrad;

    // Stepped octagonal base tiers
    ctx.fillRect(cx - 38 * s, chediBaseY - 12 * s, 76 * s, 12 * s);
    ctx.fillRect(cx - 30 * s, chediBaseY - 22 * s, 60 * s, 10 * s);
    ctx.fillRect(cx - 22 * s, chediBaseY - 31 * s, 44 * s, 9 * s);
    ctx.fillStyle = "rgba(74, 42, 12, 0.34)";
    ctx.fillRect(cx - 38 * s, chediBaseY - 12 * s, 76 * s, 1.4 * s);
    ctx.fillRect(cx - 30 * s, chediBaseY - 22 * s, 60 * s, 1.4 * s);

    // Lotus molding & 3D shaded bell dome
    const drawBell = () => {
      ctx.beginPath();
      ctx.moveTo(cx - 20 * s, chediBaseY - 31 * s);
      ctx.bezierCurveTo(cx - 23 * s, chediBaseY - 50 * s, cx - 16 * s, chediBaseY - 64 * s, cx - 9 * s, chediBaseY - 72 * s);
      ctx.lineTo(cx + 9 * s, chediBaseY - 72 * s);
      ctx.bezierCurveTo(cx + 16 * s, chediBaseY - 64 * s, cx + 23 * s, chediBaseY - 50 * s, cx + 20 * s, chediBaseY - 31 * s);
      ctx.closePath();
    };
    ctx.save();
    drawBell();
    ctx.fillStyle = cGrad;
    ctx.fill();
    ctx.clip();
    const bellShade = ctx.createLinearGradient(cx - 24 * s, 0, cx + 24 * s, 0);
    bellShade.addColorStop(0.0, "rgba(56, 30, 8, 0.36)");
    bellShade.addColorStop(0.45, "rgba(255, 248, 212, 0.24)");
    bellShade.addColorStop(1.0, "rgba(56, 30, 8, 0.34)");
    ctx.fillStyle = bellShade;
    ctx.fillRect(cx - 26 * s, chediBaseY - 76 * s, 52 * s, 48 * s);
    ctx.restore();

    // Square Banlang
    ctx.fillStyle = cGrad;
    ctx.fillRect(cx - 9.5 * s, chediBaseY - 80 * s, 19 * s, 8 * s);

    // Ringed spire (ปล้องไฉน)
    ctx.beginPath();
    ctx.moveTo(cx - 7.5 * s, chediBaseY - 80 * s);
    ctx.lineTo(cx, chediBaseY - 118 * s);
    ctx.lineTo(cx + 7.5 * s, chediBaseY - 80 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(84, 48, 12, 0.34)";
    for (let r = 1; r <= 5; r++) {
      const ry = chediBaseY - 80 * s - r * 5.8 * s;
      const rw = 7.5 * s * (1 - r * 0.145);
      ctx.fillRect(cx - rw, ry, rw * 2, 1.3 * s);
    }

    // Golden ฉัตร finial
    ctx.strokeStyle = "#fff5d2";
    ctx.lineWidth = Math.max(1.0, 1.6 * s);
    ctx.beginPath();
    ctx.moveTo(cx, chediBaseY - 117 * s);
    ctx.lineTo(cx, chediBaseY - 130 * s);
    ctx.stroke();

    // Authentic 3-Tier Lanna Viharn spaced cleanly apart from Chedi
    const vx = cx + 76 * s;
    const vBaseY = baseY - 7 * s;
    ctx.fillStyle = "#261912";
    ctx.fillRect(vx - 26 * s, vBaseY - 22 * s, 52 * s, 22 * s);

    // Dark carved teak columns framing warm glowing sanctuary doorway
    ctx.fillStyle = "rgba(255, 214, 134, 0.78)";
    ctx.fillRect(vx - 16 * s, vBaseY - 15 * s, 32 * s, 14 * s);
    ctx.fillStyle = "#24160e";
    for (let c = -2; c <= 2; c++) {
      ctx.fillRect(vx + c * 7.8 * s - 1.3 * s, vBaseY - 16 * s, 2.6 * s, 16 * s);
    }

    const roofGrad = ctx.createLinearGradient(vx, vBaseY - 58 * s, vx, vBaseY - 16 * s);
    roofGrad.addColorStop(0, "#f5be50");
    roofGrad.addColorStop(0.55, "#b87a2c");
    roofGrad.addColorStop(1, "#5c3414");
    ctx.fillStyle = roofGrad;

    // Tier 1 (lowest wide sweeping Lanna eaves)
    ctx.beginPath();
    ctx.moveTo(vx - 34 * s, vBaseY - 18 * s);
    ctx.quadraticCurveTo(vx - 15 * s, vBaseY - 29 * s, vx, vBaseY - 36 * s);
    ctx.quadraticCurveTo(vx + 15 * s, vBaseY - 29 * s, vx + 34 * s, vBaseY - 18 * s);
    ctx.closePath();
    ctx.fill();
    // Tier 2 (middle sweeping tier)
    ctx.beginPath();
    ctx.moveTo(vx - 26 * s, vBaseY - 28 * s);
    ctx.quadraticCurveTo(vx - 11 * s, vBaseY - 39 * s, vx, vBaseY - 46 * s);
    ctx.quadraticCurveTo(vx + 11 * s, vBaseY - 39 * s, vx + 26 * s, vBaseY - 28 * s);
    ctx.closePath();
    ctx.fill();
    // Tier 3 (upper steep crest)
    ctx.beginPath();
    ctx.moveTo(vx - 18 * s, vBaseY - 39 * s);
    ctx.quadraticCurveTo(vx - 7 * s, vBaseY - 49 * s, vx, vBaseY - 58 * s);
    ctx.quadraticCurveTo(vx + 7 * s, vBaseY - 49 * s, vx + 18 * s, vBaseY - 39 * s);
    ctx.closePath();
    ctx.fill();

    // Delicate golden ป้านลม / ช่อฟ้า edge highlights
    ctx.strokeStyle = "#ffe8a8";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(vx - 18 * s, vBaseY - 39 * s);
    ctx.quadraticCurveTo(vx - 7 * s, vBaseY - 49 * s, vx, vBaseY - 58 * s);
    ctx.quadraticCurveTo(vx + 7 * s, vBaseY - 49 * s, vx + 18 * s, vBaseY - 39 * s);
    ctx.stroke();

    // Subtle warm courtyard paper lanterns flanking doorway
    for (const lx of [vx - 21 * s, vx + 21 * s]) {
      ctx.fillStyle = "rgba(255, 224, 150, 0.90)";
      ctx.beginPath();
      ctx.arc(lx, vBaseY - 12 * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawLanternBridge(
    ctx: CanvasRenderingContext2D,
    startX: number,
    endX: number,
    baseY: number,
    s: number,
    rng: () => number
  ): void {
    const span = Math.max(120, endX - startX);
    const deckY = baseY - 22 * s;
    const arches = 4;
    const archW = span / arches;

    // Grounded left riverbank stone abutment + sloping approach ramp
    ctx.fillStyle = "#16192a";
    ctx.beginPath();
    ctx.moveTo(startX - 30 * s, baseY);
    ctx.quadraticCurveTo(startX - 10 * s, deckY + 2 * s, startX + 2, deckY);
    ctx.lineTo(startX + 2, baseY);
    ctx.closePath();
    ctx.fill();
    this.drawGardenTrees(ctx, startX - 24 * s, baseY - 3 * s, s * 0.9, rng);

    const bGrad = ctx.createLinearGradient(0, deckY, 0, baseY);
    bGrad.addColorStop(0, "#24293d");
    bGrad.addColorStop(1, "#0d1120");
    ctx.fillStyle = bGrad;
    ctx.fillRect(startX, deckY, span, baseY - deckY);

    ctx.fillStyle = "rgba(255, 224, 154, 0.24)";
    ctx.fillRect(startX, deckY, span, Math.max(1.5, 2.0 * s));

    // Crisp illuminated stone arch soffits (no oversized hazy yellow semicircles)
    for (let i = 0; i < arches; i++) {
      const ax = startX + (i + 0.5) * archW;
      const rx = archW * 0.38;
      const ry = 14 * s;

      // Dark arch opening
      ctx.fillStyle = "#080b16";
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 1, rx, ry, 0, Math.PI, 0);
      ctx.fill();

      // Crisp warm architectural soffit rim along arch underside
      ctx.strokeStyle = "rgba(255, 210, 134, 0.58)";
      ctx.lineWidth = Math.max(1.2, 1.8 * s);
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 1, rx, ry, 0, Math.PI, 0);
      ctx.stroke();

      // Subtle inner warm stone lip reflection
      ctx.strokeStyle = "rgba(255, 178, 86, 0.22)";
      ctx.lineWidth = Math.max(1.8, 3.2 * s);
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 1, rx + 1.5 * s, ry + 1.5 * s, 0, Math.PI, 0);
      ctx.stroke();
    }

    // Fine balustrade rail posts across deck
    ctx.strokeStyle = "rgba(52, 46, 40, 0.72)";
    ctx.lineWidth = Math.max(0.7, 0.9 * s);
    for (let bx = startX + 12 * s; bx < endX; bx += 16 * s) {
      ctx.beginPath();
      ctx.moveTo(bx, deckY);
      ctx.lineTo(bx, deckY - 3.5 * s);
      ctx.stroke();
    }

    // Vertical lantern posts at EVERY pier (i = 0..arches)
    const postTopY = deckY - 14 * s;
    ctx.strokeStyle = "#342b24";
    ctx.lineWidth = Math.max(1.4, 2.0 * s);
    for (let i = 0; i <= arches; i++) {
      const px = startX + i * archW;
      ctx.beginPath();
      ctx.moveTo(px, deckY);
      ctx.lineTo(px, postTopY);
      ctx.stroke();

      const pg = ctx.createRadialGradient(px, postTopY, 0, px, postTopY, 6.2 * s);
      pg.addColorStop(0, "rgba(255, 232, 168, 0.88)");
      pg.addColorStop(1, "rgba(255, 178, 72, 0)");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, postTopY, 6.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hanging catenary garlands with exact quadratic Bezier lantern placement
    const garlandY0 = deckY - 12 * s;
    const ctrlY = deckY - 3 * s;
    ctx.strokeStyle = "rgba(255, 206, 122, 0.36)";
    ctx.lineWidth = 1;
    const lanternsPerArch = 5;
    for (let a = 0; a < arches; a++) {
      const x0 = startX + a * archW;
      const x1 = startX + (a + 1) * archW;
      ctx.beginPath();
      ctx.moveTo(x0, garlandY0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, ctrlY, x1, garlandY0);
      ctx.stroke();

      for (let k = 1; k < lanternsPerArch; k++) {
        const t = k / lanternsPerArch;
        const lx = x0 + (x1 - x0) * t;
        const ly = garlandY0 + 2 * t * (1 - t) * (ctrlY - garlandY0);
        this.bridgeLanterns.push({
          x: lx,
          y: ly + 2.5,
          phase: rng() * Math.PI * 2,
          warm: rng() < 0.72
        });
      }
    }
  }

  private drawYiPengLantern(
    ctx: CanvasRenderingContext2D,
    lx: number,
    ly: number,
    r: number,
    alpha: number,
    flick: number
  ): void {
    const haloR = r * 4.4;
    const halo = ctx.createRadialGradient(lx, ly, 0, lx, ly, haloR);
    halo.addColorStop(0, `rgba(255, 224, 146, ${(alpha * 0.85).toFixed(3)})`);
    halo.addColorStop(0.42, `rgba(255, 146, 48, ${(alpha * 0.26).toFixed(3)})`);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(lx, ly);
    const bodyGrad = ctx.createLinearGradient(0, -r, 0, r * 0.9);
    bodyGrad.addColorStop(0, `rgba(255, 184, 88, ${(alpha * 0.94).toFixed(3)})`);
    bodyGrad.addColorStop(0.68, `rgba(255, 232, 162, ${(alpha * 0.96).toFixed(3)})`);
    bodyGrad.addColorStop(1, `rgba(255, 250, 224, ${(alpha * 0.98).toFixed(3)})`);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.44, -r * 0.88);
    ctx.quadraticCurveTo(0, -r * 1.18, r * 0.44, -r * 0.88);
    ctx.bezierCurveTo(r * 0.86, -r * 0.36, r * 0.72, r * 0.44, r * 0.38, r * 0.82);
    ctx.lineTo(-r * 0.38, r * 0.82);
    ctx.bezierCurveTo(-r * 0.72, r * 0.44, -r * 0.86, -r * 0.36, -r * 0.44, -r * 0.88);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(92, 52, 18, ${(alpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.6, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(-r * 0.38, r * 0.82);
    ctx.lineTo(r * 0.38, r * 0.82);
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 255, 244, ${(alpha * flick).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, r * 0.48, Math.max(0.8, r * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, timeSec, parallaxX, skyFlash, skyFlashRgb } = sc;

    // 1. Yi Peng Sky Lantern River BEHIND mountains, temple & bridge
    const skyPx = parallaxX * 0.42;
    const loopH = this.horizonY + 40;
    for (const l of this.skyLanterns) {
      const wrappedY = (((l.y - l.vy * timeSec) % loopH) + loopH) % loopH - 22;
      if (wrappedY > this.horizonY - 12 || wrappedY < -20) continue;

      const bottomFade = clamp((this.horizonY - 14 - wrappedY) / 48, 0, 1);
      const topFade = clamp((wrappedY - this.horizonY * 0.08) / (this.horizonY * 0.16), 0, 1);
      const heightFade = bottomFade * topFade;
      if (heightFade <= 0.03) continue;

      const lx = l.x + Math.sin(timeSec * 0.55 + l.phase) * l.driftAmp + skyPx * l.depth;
      const flick = 0.82 + 0.18 * Math.sin(timeSec * l.flicker + l.phase);
      const r = 2.8 + l.depth * 4.4;
      const alpha = (0.34 + l.depth * 0.56) * flick * heightFade;

      this.drawYiPengLantern(ctx, lx, wrappedY, r, alpha, flick);
    }

    // 2. Cached 3-layer Doi Suthep mountain, Lanna temple & arched Ping River bridge
    const px = parallaxX * 0.30;
    ctx.save();
    ctx.translate(px, 0);
    ctx.drawImage(this.horizonCache, -PAD_X, 0, this.width + PAD_X * 2, this.horizonY);

    // Subtle twinkling Chiang Mai city-edge lights along mountain foothills
    for (const c of this.foothillLights) {
      const tw = 0.55 + 0.45 * Math.sin(timeSec * 1.8 + c.phase);
      ctx.fillStyle = `rgba(255, 214, 146, ${(0.56 * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp gilded Wat Phra That Doi Suthep beacon high on the mountain ridge
    const dFlick = 0.80 + 0.20 * Math.sin(timeSec * 2.1);
    const dg = ctx.createRadialGradient(
      this.doiSuthepX,
      this.doiSuthepY,
      0,
      this.doiSuthepX,
      this.doiSuthepY,
      16 * this.templeScale
    );
    dg.addColorStop(0, `rgba(255, 238, 168, ${(0.92 * dFlick).toFixed(3)})`);
    dg.addColorStop(0.35, `rgba(255, 182, 68, ${(0.34 * dFlick).toFixed(3)})`);
    dg.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(this.doiSuthepX, this.doiSuthepY, 16 * this.templeScale, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dynamic firework light bounce across the gilded Lanna Chedi
    if (skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(
        this.templeX,
        this.horizonY - 68 * this.templeScale,
        6,
        this.templeX,
        this.horizonY - 68 * this.templeScale,
        96 * this.templeScale
      );
      fg.addColorStop(0, `rgba(${skyFlashRgb}, ${(skyFlash * 0.16).toFixed(3)})`);
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(this.templeX, this.horizonY - 68 * this.templeScale, 96 * this.templeScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Moving vehicle headlights & red taillights across Ping River bridge
    const bridgeSpan = Math.max(80, this.width + PAD_X - this.bridgeStartX);
    for (const c of this.bridgeCars) {
      const u = (((c.u + timeSec * c.speed * c.dir) % 1) + 1) % 1;
      const cx = this.bridgeStartX + u * bridgeSpan;
      ctx.fillStyle = c.dir > 0 ? "rgba(255, 248, 214, 0.85)" : "rgba(255, 92, 92, 0.82)";
      ctx.beginPath();
      ctx.arc(cx, this.bridgeDeckY - 1.5, 1.15 * this.templeScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twinkling Lanna bridge paper lanterns hanging directly from garland cord
    for (const l of this.bridgeLanterns) {
      const f = 0.80 + 0.20 * Math.sin(timeSec * 2.4 + l.phase);
      const sway = Math.sin(timeSec * 1.4 + l.phase) * 0.6;
      const lx = l.x + sway;
      const g = ctx.createRadialGradient(lx, l.y, 0, lx, l.y, 7.5);
      g.addColorStop(
        0,
        l.warm
          ? `rgba(255, 212, 122, ${(0.88 * f).toFixed(3)})`
          : `rgba(255, 126, 154, ${(0.82 * f).toFixed(3)})`
      );
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, l.y, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = l.warm ? "rgba(255, 236, 174, 0.96)" : "rgba(255, 168, 192, 0.94)";
      ctx.beginPath();
      ctx.arc(lx, l.y, 1.65, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, height, horizonY, timeSec, parallaxX } = sc;
    const waterH = Math.max(1, height - horizonY);
    const px = parallaxX * 0.52;

    for (const k of this.krathongs) {
      const span = this.width + 80;
      const kx = (((k.x + k.speed * timeSec + 40) % span) + span) % span - 40 + px * (0.4 + k.depth * 0.6);
      const bob = Math.sin(timeSec * 1.6 + k.phase) * 1.1;
      const ky = horizonY + k.depth * waterH * 0.72 + bob;
      const s = k.scale * (0.64 + k.depth * 0.95);
      const flick = 0.82 + 0.18 * Math.sin(timeSec * 7.2 + k.phase);

      ctx.save();
      ctx.translate(kx, ky);
      ctx.scale(s, s);

      // Elongated shimmering golden candle reflection directly beneath krathong
      const vRefl = ctx.createLinearGradient(0, 3, 0, 22);
      vRefl.addColorStop(0, `rgba(255, 206, 112, ${(0.36 * flick).toFixed(3)})`);
      vRefl.addColorStop(0.55, `rgba(255, 146, 52, ${(0.14 * flick).toFixed(3)})`);
      vRefl.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = vRefl;
      ctx.beginPath();
      ctx.ellipse(0, 10, 6.5, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Intimate soft water glow
      const glow = ctx.createRadialGradient(0, 2, 1, 0, 2, 22);
      glow.addColorStop(0, `rgba(255, 206, 112, ${(0.40 * flick).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(255, 146, 52, ${(0.12 * flick).toFixed(3)})`);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 3, 22, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dark water-contact shadow
      ctx.fillStyle = "rgba(2, 6, 14, 0.62)";
      ctx.beginPath();
      ctx.ellipse(0, 3.8, 11.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dark-emerald folded banana-leaf (ใบตอง) base
      ctx.fillStyle = "#162d1c";
      ctx.beginPath();
      ctx.ellipse(0, 2, 10.2, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(62, 112, 74, 0.42)";
      ctx.lineWidth = 0.7;
      ctx.stroke();

      // Muted moonlight-tinted lotus petals
      ctx.fillStyle = k.petalColor;
      ctx.beginPath();
      ctx.ellipse(-5, 0, 3.8, 2.0, -0.35, 0, Math.PI * 2);
      ctx.ellipse(5, 0, 3.8, 2.0, 0.35, 0, Math.PI * 2);
      ctx.ellipse(0, -1, 4.2, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny warm glowing incense embers (ธูป)
      ctx.fillStyle = "#ff7840";
      ctx.beginPath();
      ctx.arc(-2.6, -5.2, 0.65, 0, Math.PI * 2);
      ctx.arc(2.5, -5.0, 0.65, 0, Math.PI * 2);
      ctx.fill();

      // Multi-layered warm flickering candle flame
      ctx.fillStyle = "rgba(255, 168, 52, 0.9)";
      ctx.beginPath();
      ctx.ellipse(0, -4.6, 1.8 * flick, 3.6 * flick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fffbe8";
      ctx.beginPath();
      ctx.ellipse(0, -4.2, 0.95 * flick, 2.1 * flick, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const out: WaterLightSource[] = [];
    const px = sc.parallaxX * 0.30;

    out.push({
      x: this.templeX + 18 * this.templeScale + px,
      rgb: "255, 198, 98",
      intensity: 0.78,
      spread: 94 * this.templeScale,
      reach: 0.78
    });

    out.push({
      x: this.width * 0.76 + px,
      rgb: "255, 188, 102",
      intensity: 0.48,
      spread: 118 * this.templeScale,
      reach: 0.58
    });

    const kPx = sc.parallaxX * 0.52;
    for (const k of this.krathongs) {
      const span = this.width + 80;
      const kx = (((k.x + k.speed * sc.timeSec + 40) % span) + span) % span - 40 + kPx * (0.4 + k.depth * 0.6);
      out.push({
        x: kx,
        rgb: "255, 200, 108",
        intensity: 0.28,
        spread: 16 * k.scale,
        reach: 0.30,
        startDepth: k.depth
      });
    }

    const skyPx = sc.parallaxX * 0.42;
    const loopH = this.horizonY + 40;
    let added = 0;
    for (const l of this.skyLanterns) {
      if (l.depth < 0.78 || added >= 7) continue;
      const wrappedY = (((l.y - l.vy * sc.timeSec) % loopH) + loopH) % loopH - 22;
      if (wrappedY > this.horizonY * 0.45 && wrappedY < this.horizonY - 14) {
        const lx = l.x + Math.sin(sc.timeSec * 0.55 + l.phase) * l.driftAmp + skyPx * l.depth;
        out.push({
          x: lx,
          rgb: "255, 198, 102",
          intensity: 0.14 * l.depth,
          spread: 24,
          reach: 0.46
        });
        added++;
      }
    }

    return out;
  }
}
