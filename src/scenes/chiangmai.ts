import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, fbm1D, makeSeededRandom } from "../engine/noise";

interface SkyLanternItem {
  x: number;
  y: number;
  vy: number;
  driftAmp: number;
  phase: number;
  depth: number; // 0.35 (distant) .. 1.0 (near)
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

export class ChiangMaiScene implements SceneModule {
  public readonly id = "chiangmai" as const;

  private horizonCache = document.createElement("canvas");
  private skyLanterns: SkyLanternItem[] = [];
  private krathongs: FloatingKrathong[] = [];
  private bridgeLanterns: BridgeLantern[] = [];
  private doiSuthepX = 280;
  private doiSuthepY = 300;
  private templeX = 200;
  private templeScale = 1;
  private width = 1280;
  private horizonY = 490;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.width = width;
    this.horizonY = horizonY;

    const isMobile = width < 640;
    const rng = makeSeededRandom(50000);
    this.templeX = width * (isMobile ? 0.22 : 0.19);
    this.templeScale = clamp(Math.min(width / 1280, height / 760), isMobile ? 0.62 : 0.76, 1.18);

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const hctx = this.horizonCache.getContext("2d");

    this.bridgeLanterns = [];

    if (hctx) {
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, width, horizonY);

      // 1. Distant Doi Suthep Mountain Ridge
      const steps = 110;
      const ridgePts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;
        const doiMask = Math.exp(-Math.pow((u - 0.28) / 0.26, 2)) * 108;
        const sideRidge =
          Math.exp(-Math.pow((u - 0.04) / 0.16, 2)) * 52 +
          Math.exp(-Math.pow((u - 0.66) / 0.22, 2)) * 48 +
          Math.exp(-Math.pow((u - 0.94) / 0.18, 2)) * 62;
        const detail = fbm1D(u * 8.0, 4, 519) * 28;
        const y = horizonY - clamp((doiMask + sideRidge + detail) * this.templeScale, 12, horizonY * 0.44);
        ridgePts.push({ x, y });
      }

      // Far misty ridge
      const mGrad = hctx.createLinearGradient(0, horizonY - 165 * this.templeScale, 0, horizonY);
      mGrad.addColorStop(0, "#141d36");
      mGrad.addColorStop(0.58, "#0c1326");
      mGrad.addColorStop(1, "#070b18");
      hctx.fillStyle = mGrad;
      hctx.beginPath();
      hctx.moveTo(0, horizonY);
      for (const p of ridgePts) hctx.lineTo(p.x, p.y);
      hctx.lineTo(width, horizonY);
      hctx.closePath();
      hctx.fill();

      // Store Doi Suthep golden hilltop temple dot position
      const doiSample = ridgePts[Math.round(steps * 0.30)];
      this.doiSuthepX = doiSample.x;
      this.doiSuthepY = doiSample.y + 8 * this.templeScale;

      // Soft warm valley haze over Ping River
      const haze = hctx.createLinearGradient(0, horizonY - 64, 0, horizonY);
      haze.addColorStop(0, "rgba(255, 178, 88, 0)");
      haze.addColorStop(1, "rgba(255, 168, 72, 0.16)");
      hctx.fillStyle = haze;
      hctx.fillRect(0, horizonY - 64, width, 64);

      // 2. Tree-lined Ping River banks
      hctx.fillStyle = "#080c17";
      hctx.beginPath();
      hctx.moveTo(0, horizonY);
      for (let i = 0; i <= 70; i++) {
        const u = i / 70;
        const th = 9 + Math.sin(u * 42) * 3 + fbm1D(u * 18, 3, 711) * 14;
        hctx.lineTo(u * width, horizonY - th * this.templeScale);
      }
      hctx.lineTo(width, horizonY);
      hctx.closePath();
      hctx.fill();

      // 3. Lanna-style Riverside Chedi & Tiered Viharn on Left Bank
      this.drawLannaTemple(hctx, this.templeX, horizonY - 4, this.templeScale);

      // 4. Graceful Ping River Bridge with Hanging Lanna Lantern Garlands on Right
      this.drawLanternBridge(hctx, width * (isMobile ? 0.56 : 0.54), width * 0.99, horizonY - 2, this.templeScale, rng);
    }

    // 5. Iconic Yi Peng Sky Lantern River (rising multi-layered golden lanterns!)
    const baseCount = quality === "high" ? (isMobile ? 24 : 42) : quality === "medium" ? (isMobile ? 18 : 28) : (isMobile ? 12 : 18);
    this.skyLanterns = [];
    for (let i = 0; i < baseCount; i++) {
      const depth = 0.34 + Math.pow(rng(), 1.35) * 0.66;
      this.skyLanterns.push({
        x: width * (0.04 + rng() * 0.92),
        y: horizonY * (0.06 + rng() * 0.90),
        vy: 10 + depth * 16 + rng() * 6,
        driftAmp: 10 + depth * 18,
        phase: rng() * Math.PI * 2,
        depth,
        flicker: 2.2 + rng() * 2.8
      });
    }

    // 6. Floating Krathongs drifting gently along Ping River
    const krathongCount = isMobile ? 5 : 9;
    const petals = ["#ff96b4", "#ffe48f", "#ffa46c", "#e8a8ff", "#fff5db"];
    this.krathongs = [];
    for (let i = 0; i < krathongCount; i++) {
      this.krathongs.push({
        x: width * (0.08 + (i / krathongCount) * 0.84 + (rng() - 0.5) * 0.08),
        depth: 0.14 + Math.pow(rng(), 1.15) * 0.44,
        speed: 5 + rng() * 8,
        phase: rng() * Math.PI * 2,
        scale: 0.72 + rng() * 0.46,
        petalColor: petals[i % petals.length]
      });
    }
  }

  private drawLannaTemple(ctx: CanvasRenderingContext2D, cx: number, baseY: number, s: number): void {
    // Golden floodlight aura
    const aura = ctx.createRadialGradient(cx, baseY - 58 * s, 8 * s, cx, baseY - 58 * s, 128 * s);
    aura.addColorStop(0, "rgba(255, 208, 112, 0.38)");
    aura.addColorStop(0.5, "rgba(255, 148, 48, 0.14)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, baseY - 58 * s, 128 * s, 0, Math.PI * 2);
    ctx.fill();

    // Lanna golden chedi
    const cGrad = ctx.createLinearGradient(cx - 22 * s, baseY - 122 * s, cx + 22 * s, baseY);
    cGrad.addColorStop(0, "#fff8d6");
    cGrad.addColorStop(0.32, "#f4bf54");
    cGrad.addColorStop(0.76, "#b46f20");
    cGrad.addColorStop(1, "#4e2d0e");
    ctx.fillStyle = cGrad;

    // Stepped square base
    ctx.fillRect(cx - 42 * s, baseY - 14 * s, 84 * s, 14 * s);
    ctx.fillRect(cx - 33 * s, baseY - 26 * s, 66 * s, 12 * s);
    ctx.fillRect(cx - 24 * s, baseY - 36 * s, 48 * s, 10 * s);

    // Bell dome & slender lotus spire
    ctx.beginPath();
    ctx.moveTo(cx - 22 * s, baseY - 36 * s);
    ctx.bezierCurveTo(cx - 24 * s, baseY - 54 * s, cx - 16 * s, baseY - 68 * s, cx - 8 * s, baseY - 76 * s);
    ctx.lineTo(cx + 8 * s, baseY - 76 * s);
    ctx.bezierCurveTo(cx + 16 * s, baseY - 68 * s, cx + 24 * s, baseY - 54 * s, cx + 22 * s, baseY - 36 * s);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - 8 * s, baseY - 76 * s);
    ctx.lineTo(cx, baseY - 126 * s);
    ctx.lineTo(cx + 8 * s, baseY - 76 * s);
    ctx.closePath();
    ctx.fill();

    // Sweeping tiered Lanna Viharn beside chedi
    const vx = cx + 62 * s;
    ctx.fillStyle = "#2b1d14";
    ctx.fillRect(vx - 30 * s, baseY - 22 * s, 60 * s, 22 * s);
    ctx.fillStyle = "rgba(255, 214, 134, 0.72)";
    ctx.fillRect(vx - 18 * s, baseY - 15 * s, 9 * s, 14 * s);
    ctx.fillRect(vx - 4 * s, baseY - 15 * s, 9 * s, 14 * s);
    ctx.fillRect(vx + 10 * s, baseY - 15 * s, 9 * s, 14 * s);

    const roofGrad = ctx.createLinearGradient(vx, baseY - 52 * s, vx, baseY - 18 * s);
    roofGrad.addColorStop(0, "#f2b84b");
    roofGrad.addColorStop(1, "#6b3e18");
    ctx.fillStyle = roofGrad;
    // Lower sweeping tier
    ctx.beginPath();
    ctx.moveTo(vx - 42 * s, baseY - 19 * s);
    ctx.quadraticCurveTo(vx - 18 * s, baseY - 32 * s, vx, baseY - 40 * s);
    ctx.quadraticCurveTo(vx + 18 * s, baseY - 32 * s, vx + 42 * s, baseY - 19 * s);
    ctx.closePath();
    ctx.fill();
    // Upper tier
    ctx.beginPath();
    ctx.moveTo(vx - 28 * s, baseY - 32 * s);
    ctx.quadraticCurveTo(vx - 10 * s, baseY - 44 * s, vx, baseY - 54 * s);
    ctx.quadraticCurveTo(vx + 10 * s, baseY - 44 * s, vx + 28 * s, baseY - 32 * s);
    ctx.closePath();
    ctx.fill();
  }

  private drawLanternBridge(
    ctx: CanvasRenderingContext2D,
    startX: number,
    endX: number,
    baseY: number,
    s: number,
    rng: () => number
  ): void {
    const span = endX - startX;
    const deckY = baseY - 18 * s;

    // Subtle arched concrete bridge piers
    ctx.fillStyle = "#101422";
    ctx.fillRect(startX, deckY, span, 5 * s);
    const arches = 4;
    for (let i = 0; i <= arches; i++) {
      const px = startX + (span * i) / arches;
      ctx.fillRect(px - 4 * s, deckY, 8 * s, 20 * s);
    }

    // Hanging catenary garlands of colorful Lanna lanterns
    ctx.strokeStyle = "rgba(255, 206, 122, 0.35)";
    ctx.lineWidth = 1;
    const lanternsPerArch = 5;
    for (let a = 0; a < arches; a++) {
      const x0 = startX + (span * a) / arches;
      const x1 = startX + (span * (a + 1)) / arches;
      ctx.beginPath();
      ctx.moveTo(x0, deckY - 12 * s);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, deckY - 3 * s, x1, deckY - 12 * s);
      ctx.stroke();

      // Vertical lantern posts
      ctx.strokeStyle = "#2b2520";
      ctx.beginPath();
      ctx.moveTo(x0, deckY);
      ctx.lineTo(x0, deckY - 14 * s);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 206, 122, 0.35)";
      for (let k = 1; k < lanternsPerArch; k++) {
        const t = k / lanternsPerArch;
        const lx = x0 + (x1 - x0) * t;
        const sag = 4 * t * (1 - t);
        const ly = deckY - 12 * s + sag * 6.5 * s;
        this.bridgeLanterns.push({
          x: lx,
          y: ly + 2,
          phase: rng() * Math.PI * 2,
          warm: rng() < 0.72
        });
      }
    }
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, timeSec, parallaxX } = sc;
    const px = parallaxX * 0.30;

    ctx.save();
    ctx.translate(px, 0);
    ctx.drawImage(this.horizonCache, 0, 0, this.width, this.horizonY);

    // Glowing Wat Phra That Doi Suthep beacon high on the mountain
    const dFlick = 0.78 + 0.22 * Math.sin(timeSec * 2.1);
    const dg = ctx.createRadialGradient(
      this.doiSuthepX,
      this.doiSuthepY,
      0,
      this.doiSuthepX,
      this.doiSuthepY,
      20 * this.templeScale
    );
    dg.addColorStop(0, `rgba(255, 232, 152, ${(0.88 * dFlick).toFixed(3)})`);
    dg.addColorStop(0.35, `rgba(255, 178, 64, ${(0.32 * dFlick).toFixed(3)})`);
    dg.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(this.doiSuthepX, this.doiSuthepY, 20 * this.templeScale, 0, Math.PI * 2);
    ctx.fill();

    // Gently twinkling Lanna bridge lantern garlands
    for (const l of this.bridgeLanterns) {
      const f = 0.78 + 0.22 * Math.sin(timeSec * 2.6 + l.phase);
      const sway = Math.sin(timeSec * 1.4 + l.phase) * 0.8;
      const g = ctx.createRadialGradient(l.x + sway, l.y, 0, l.x + sway, l.y, 8);
      g.addColorStop(0, l.warm ? `rgba(255, 212, 122, ${(0.9 * f).toFixed(3)})` : `rgba(255, 126, 154, ${(0.85 * f).toFixed(3)})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x + sway, l.y, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Yi Peng Sky Lantern River (rising slowly across the night sky behind/around fireworks)
    const skyPx = parallaxX * 0.45;
    for (const l of this.skyLanterns) {
      const wrappedY = ((l.y - l.vy * timeSec) % (this.horizonY + 46) + (this.horizonY + 46)) % (this.horizonY + 46) - 24;
      const lx = l.x + Math.sin(timeSec * 0.55 + l.phase) * l.driftAmp + skyPx * l.depth;
      const flick = 0.78 + 0.22 * Math.sin(timeSec * l.flicker + l.phase);
      const heightFade = clamp(wrappedY / (this.horizonY * 0.16), 0, 1) * clamp((this.horizonY - wrappedY + 12) / 36, 0, 1);
      if (heightFade <= 0.02) continue;

      const r = (2.6 + l.depth * 4.4);
      const haloR = r * 4.6;
      const alpha = (0.34 + l.depth * 0.58) * flick * heightFade;

      const halo = ctx.createRadialGradient(lx, wrappedY, 0, lx, wrappedY, haloR);
      halo.addColorStop(0, `rgba(255, 224, 146, ${(alpha * 0.92).toFixed(3)})`);
      halo.addColorStop(0.42, `rgba(255, 146, 48, ${(alpha * 0.30).toFixed(3)})`);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lx, wrappedY, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glowing rice-paper body
      ctx.fillStyle = `rgba(255, 240, 188, ${(alpha * 0.96).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(lx - r * 0.62, wrappedY - r * 0.85, r * 1.24, r * 1.7, r * 0.42);
      ctx.fill();
    }
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, height, horizonY, timeSec, parallaxX } = sc;
    const waterH = Math.max(1, height - horizonY);
    const px = parallaxX * 0.52;

    for (const k of this.krathongs) {
      const span = this.width + 80;
      const kx = (((k.x + k.speed * timeSec + 40) % span) + span) % span - 40 + px * (0.4 + k.depth * 0.6);
      const bob = Math.sin(timeSec * 1.6 + k.phase) * 1.2;
      const ky = horizonY + waterH * k.depth + bob;
      const s = k.scale * (0.65 + k.depth * 0.85);
      const flick = 0.82 + 0.18 * Math.sin(timeSec * 7.2 + k.phase);

      ctx.save();
      ctx.translate(kx, ky);
      ctx.scale(s, s);

      // Soft warm golden glow on water around krathong
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 26);
      glow.addColorStop(0, `rgba(255, 206, 112, ${(0.44 * flick).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(255, 146, 52, ${(0.14 * flick).toFixed(3)})`);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 2, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Banana-leaf base
      ctx.fillStyle = "#204029";
      ctx.beginPath();
      ctx.ellipse(0, 2, 10.5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lotus petals
      ctx.fillStyle = k.petalColor;
      ctx.beginPath();
      ctx.ellipse(-5, 0, 4, 2.2, -0.35, 0, Math.PI * 2);
      ctx.ellipse(5, 0, 4, 2.2, 0.35, 0, Math.PI * 2);
      ctx.ellipse(0, -1, 4.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flickering candle flame
      ctx.fillStyle = "#fffbe4";
      ctx.beginPath();
      ctx.ellipse(0, -4.5, 1.4 * flick, 3.1 * flick, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const out: WaterLightSource[] = [];
    const px = sc.parallaxX * 0.30;

    // Lanna temple warm reflection
    out.push({
      x: this.templeX + px,
      rgb: "255, 198, 98",
      intensity: 0.78,
      spread: 86 * this.templeScale,
      reach: 0.76
    });

    // Bridge lantern reflections
    out.push({
      x: this.width * 0.76 + px,
      rgb: "255, 184, 96",
      intensity: 0.44,
      spread: 112 * this.templeScale,
      reach: 0.56
    });

    // Floating krathong candle reflections
    const kPx = sc.parallaxX * 0.52;
    for (const k of this.krathongs) {
      const span = this.width + 80;
      const kx = (((k.x + k.speed * sc.timeSec + 40) % span) + span) % span - 40 + kPx * (0.4 + k.depth * 0.6);
      out.push({
        x: kx,
        rgb: "255, 200, 108",
        intensity: 0.28,
        spread: 16 * k.scale,
        reach: 0.34,
        startDepth: k.depth
      });
    }

    // Closest rising sky lanterns shimmering gently on the river
    const skyPx = sc.parallaxX * 0.45;
    let added = 0;
    for (const l of this.skyLanterns) {
      if (l.depth < 0.78 || added >= 8) continue;
      const wrappedY = ((l.y - l.vy * sc.timeSec) % (this.horizonY + 46) + (this.horizonY + 46)) % (this.horizonY + 46) - 24;
      if (wrappedY > this.horizonY * 0.45 && wrappedY < this.horizonY) {
        const lx = l.x + Math.sin(sc.timeSec * 0.55 + l.phase) * l.driftAmp + skyPx * l.depth;
        out.push({
          x: lx,
          rgb: "255, 198, 102",
          intensity: 0.16 * l.depth,
          spread: 24,
          reach: 0.48
        });
        added++;
      }
    }

    return out;
  }
}
