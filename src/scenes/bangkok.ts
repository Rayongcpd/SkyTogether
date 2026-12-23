import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface RooftopBeacon {
  x: number;
  y: number;
  phase: number;
  color: string;
}

interface CruiseBoat {
  x: number;
  depth: number;
  scale: number;
  speed: number;
  dir: 1 | -1;
  phase: number;
  kind: "cruise" | "longtail";
  accentRgb: string;
}

interface SkylineLightCluster {
  x: number;
  rgb: string;
  intensity: number;
  spread: number;
}

export class BangkokScene implements SceneModule {
  public readonly id = "bangkok" as const;

  private horizonCache = document.createElement("canvas");
  private beacons: RooftopBeacon[] = [];
  private boats: CruiseBoat[] = [];
  private lightClusters: SkylineLightCluster[] = [];
  private watArunX = 360;
  private watArunScale = 1;
  private ramaX = 120;
  private width = 1280;
  private horizonY = 490;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.width = width;
    this.horizonY = horizonY;

    const isMobile = width < 640;
    const rng = makeSeededRandom(10200);
    this.watArunX = width * (isMobile ? 0.30 : 0.28);
    this.watArunScale = clamp(Math.min(width / 1280, height / 760), isMobile ? 0.60 : 0.72, 1.18);
    this.ramaX = width * (isMobile ? 0.09 : 0.11);

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const hctx = this.horizonCache.getContext("2d");

    this.beacons = [];
    this.lightClusters = [];

    if (hctx) {
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, width, horizonY);

      // Subtle atmospheric golden urban mist along Chao Phraya riverbanks
      const mist = hctx.createLinearGradient(0, horizonY - 58, 0, horizonY);
      mist.addColorStop(0, "rgba(255, 196, 118, 0)");
      mist.addColorStop(1, "rgba(255, 182, 92, 0.14)");
      hctx.fillStyle = mist;
      hctx.fillRect(0, horizonY - 58, width, 58);

      // 1. Far-left Rama VIII Asymmetric Cable-Stayed Bridge
      this.drawRamaVIII(hctx, this.ramaX, horizonY, this.watArunScale * 0.92, isMobile);

      // 2. Right-side Chao Phraya / ICONSIAM Modern Skyline
      this.drawSkyline(hctx, width, horizonY, isMobile, rng);

      // 3. Low distant embankment wall behind temple & skyline
      const bankGrad = hctx.createLinearGradient(0, horizonY - 12, 0, horizonY);
      bankGrad.addColorStop(0, "#121628");
      bankGrad.addColorStop(1, "#060912");
      hctx.fillStyle = bankGrad;
      hctx.fillRect(0, horizonY - 10, width, 10);

      // Embankment warm promenade lamps
      const lampStep = isMobile ? 28 : 26;
      for (let lx = 8; lx < width; lx += lampStep) {
        const lg = hctx.createRadialGradient(lx, horizonY - 9, 0, lx, horizonY - 9, 6);
        lg.addColorStop(0, "rgba(255, 224, 146, 0.85)");
        lg.addColorStop(1, "rgba(255, 180, 72, 0)");
        hctx.fillStyle = lg;
        hctx.beginPath();
        hctx.arc(lx, horizonY - 9, 6, 0, Math.PI * 2);
        hctx.fill();
      }

      // 4. Hero Phra Prang Wat Arun (Temple of Dawn)
      this.drawWatArun(hctx, this.watArunX, horizonY - 6, this.watArunScale);
    }

    // 5. Animated river traffic: Chao Phraya dinner cruises + longtail boats
    const cruiseCount = quality === "low" ? 2 : isMobile ? 2 : 3;
    const accents = ["255, 206, 118", "255, 152, 186", "112, 218, 255"];
    this.boats = [];
    for (let i = 0; i < cruiseCount; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      this.boats.push({
        x: width * (0.2 + i * (0.65 / Math.max(1, cruiseCount - 1))) + (rng() - 0.5) * 60,
        depth: 0.16 + i * 0.12 + rng() * 0.04,
        scale: (isMobile ? 0.68 : 0.88) + i * 0.12,
        speed: (14 + rng() * 9) * (isMobile ? 0.75 : 1),
        dir,
        phase: rng() * Math.PI * 2,
        kind: "cruise",
        accentRgb: accents[i % accents.length]
      });
    }

    const longtailCount = isMobile ? 1 : 2;
    for (let i = 0; i < longtailCount; i++) {
      this.boats.push({
        x: width * (0.34 + i * 0.36),
        depth: 0.28 + i * 0.16,
        scale: isMobile ? 0.66 : 0.82,
        speed: (24 + rng() * 10) * (isMobile ? 0.75 : 1),
        dir: i % 2 === 0 ? -1 : 1,
        phase: rng() * Math.PI * 2,
        kind: "longtail",
        accentRgb: "255, 198, 98"
      });
    }
  }

  private drawRamaVIII(
    ctx: CanvasRenderingContext2D,
    px: number,
    baseY: number,
    s: number,
    isMobile: boolean
  ): void {
    const pylonH = 122 * s;
    const deckY = baseY - 24 * s;
    const spanRight = (isMobile ? 120 : 195) * s;
    const spanLeft = (isMobile ? 62 : 95) * s;

    // Warm golden glow behind pylon
    const glow = ctx.createRadialGradient(px, baseY - pylonH * 0.62, 4 * s, px, baseY - pylonH * 0.62, 82 * s);
    glow.addColorStop(0, "rgba(255, 206, 118, 0.24)");
    glow.addColorStop(1, "rgba(255, 168, 64, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, baseY - pylonH * 0.62, 82 * s, 0, Math.PI * 2);
    ctx.fill();

    // Glowing golden stay cables (fanning mainly toward main river span)
    ctx.save();
    ctx.strokeStyle = "rgba(255, 218, 132, 0.56)";
    ctx.lineWidth = Math.max(0.7, 1.0 * s);
    const cables = 11;
    for (let i = 0; i < cables; i++) {
      const t = i / (cables - 1);
      const anchorY = baseY - pylonH * (0.48 + t * 0.44);
      const deckX = px + spanRight * (0.16 + t * 0.80);
      ctx.beginPath();
      ctx.moveTo(px + 2 * s, anchorY);
      ctx.lineTo(deckX, deckY);
      ctx.stroke();
    }
    // Backstay cables (tighter bundle to the left)
    ctx.strokeStyle = "rgba(255, 206, 112, 0.40)";
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const anchorY = baseY - pylonH * (0.56 + t * 0.36);
      const deckX = px - spanLeft * (0.55 + t * 0.38);
      ctx.beginPath();
      ctx.moveTo(px - 2 * s, anchorY);
      ctx.lineTo(deckX, deckY);
      ctx.stroke();
    }
    ctx.restore();

    // Asymmetric inverted-Y golden pylon
    const pylonGrad = ctx.createLinearGradient(px - 10 * s, baseY - pylonH, px + 10 * s, baseY);
    pylonGrad.addColorStop(0, "#fff5d2");
    pylonGrad.addColorStop(0.5, "#e6b458");
    pylonGrad.addColorStop(1, "#6b471c");
    ctx.strokeStyle = pylonGrad;
    ctx.lineWidth = Math.max(2.6, 5.2 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - 16 * s, baseY - 6 * s);
    ctx.lineTo(px - 2 * s, baseY - pylonH * 0.56);
    ctx.lineTo(px, baseY - pylonH);
    ctx.moveTo(px + 14 * s, baseY - 6 * s);
    ctx.lineTo(px + 2 * s, baseY - pylonH * 0.56);
    ctx.stroke();

    // Bridge deck & road lamps
    ctx.fillStyle = "#181d30";
    ctx.fillRect(Math.max(0, px - spanLeft), deckY, spanLeft + spanRight, 5 * s);
    ctx.fillStyle = "rgba(255, 214, 128, 0.7)";
    ctx.fillRect(Math.max(0, px - spanLeft), deckY - 1, spanLeft + spanRight, 1.4);

    // Pylon top beacon
    this.beacons.push({ x: px, y: baseY - pylonH - 2 * s, phase: 0.4, color: "#ff5566" });
    this.lightClusters.push({ x: px, rgb: "255, 198, 108", intensity: 0.42, spread: 48 * s });
  }

  private drawSkyline(
    ctx: CanvasRenderingContext2D,
    width: number,
    baseY: number,
    isMobile: boolean,
    rng: () => number
  ): void {
    const startX = width * (isMobile ? 0.52 : 0.47);
    const endX = width * 0.99;
    const count = isMobile ? 11 : 19;
    const step = (endX - startX) / count;

    for (let i = 0; i < count; i++) {
      const bx = startX + i * step + (rng() - 0.5) * step * 0.25;
      const bw = step * (0.68 + rng() * 0.56);
      // Iconic taller towers near right-center (ICONSIAM / Magnolias Waterfront)
      const prominence = Math.exp(-Math.pow((i / count - 0.52) / 0.26, 2));
      const bh = (38 + rng() * 58 + prominence * (isMobile ? 64 : 112)) * this.watArunScale;
      const by = baseY - bh;

      const grad = ctx.createLinearGradient(bx, by, bx, baseY);
      grad.addColorStop(0, "#192038");
      grad.addColorStop(0.65, "#101528");
      grad.addColorStop(1, "#090c18");
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      // Architectural crown styles
      if (i % 4 === 1 && bh > 80 * this.watArunScale) {
        // Tapered crown (like Magnolias Waterfront)
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.14, by);
        ctx.lineTo(bx + bw * 0.5, by - 16 * this.watArunScale);
        ctx.lineTo(bx + bw * 0.86, by);
        ctx.closePath();
        ctx.fill();
        this.beacons.push({
          x: bx + bw * 0.5,
          y: by - 17 * this.watArunScale,
          phase: rng() * Math.PI * 2,
          color: "#ff4f64"
        });
      } else if (i % 5 === 2 && bh > 70 * this.watArunScale) {
        // Illuminated gold/cool rooftop accent band (ICONSIAM vibe)
        ctx.fillStyle = "rgba(255, 224, 152, 0.72)";
        ctx.fillRect(bx + 2, by + 2, bw - 4, 2.5);
        this.beacons.push({
          x: bx + bw * 0.5,
          y: by - 4,
          phase: rng() * Math.PI * 2,
          color: "#ff5a6b"
        });
      }

      // Lit window grid
      const cols = Math.max(2, Math.floor(bw / 6));
      const rows = Math.max(3, Math.floor(bh / 8));
      for (let r = 1; r < rows - 1; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() > 0.34) continue;
          const warm = rng() < 0.72;
          const alpha = 0.28 + rng() * 0.45;
          ctx.fillStyle = warm
            ? `rgba(255, 218, 142, ${alpha.toFixed(2)})`
            : `rgba(170, 216, 255, ${alpha.toFixed(2)})`;
          const wx = bx + 2 + c * ((bw - 4) / cols);
          const wy = by + 6 + r * 7;
          ctx.fillRect(wx, wy, 2.4, 3.0);
        }
      }

      // Subtle glass waterfront glow at tower bases for select buildings
      if (i % 3 === 0) {
        const isWarm = rng() < 0.65;
        this.lightClusters.push({
          x: bx + bw * 0.5,
          rgb: isWarm ? "255, 198, 114" : "136, 198, 255",
          intensity: 0.28 + prominence * 0.20,
          spread: clamp(bw * 1.4, 28, 66)
        });
      }
    }
  }

  private drawPrangTower(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    w: number,
    h: number,
    s: number
  ): void {
    const grad = ctx.createLinearGradient(cx - w * 0.5, baseY - h, cx + w * 0.5, baseY);
    grad.addColorStop(0.0, "#fff8e2");
    grad.addColorStop(0.28, "#f2d69b");
    grad.addColorStop(0.65, "#c9964e");
    grad.addColorStop(1.0, "#5e3e1c");

    ctx.fillStyle = grad;

    // Stepped lower terrace plinth
    ctx.fillRect(cx - w * 0.62, baseY - h * 0.14, w * 1.24, h * 0.14);
    ctx.fillRect(cx - w * 0.50, baseY - h * 0.24, w * 1.0, h * 0.11);

    // Receding Khmer-Thai redented prang body tiers
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const t0 = i / tiers;
      const t1 = (i + 1) / tiers;
      const yBottom = baseY - h * (0.24 + t0 * 0.54);
      const yTop = baseY - h * (0.24 + t1 * 0.54);
      const halfW = w * 0.44 * (1 - Math.pow(t0, 1.35) * 0.64);
      const topHalfW = w * 0.44 * (1 - Math.pow(t1, 1.35) * 0.64);

      ctx.beginPath();
      ctx.moveTo(cx - halfW, yBottom);
      ctx.lineTo(cx - topHalfW, yTop);
      ctx.lineTo(cx + topHalfW, yTop);
      ctx.lineTo(cx + halfW, yBottom);
      ctx.closePath();
      ctx.fill();

      // Delicate horizontal shadow molding accent
      ctx.fillStyle = "rgba(82, 48, 16, 0.34)";
      ctx.fillRect(cx - topHalfW * 1.04, yTop - 1, topHalfW * 2.08, Math.max(1.2, 1.8 * s));
      ctx.fillStyle = grad;
    }

    // Rounded crown & lotus bud (นภศูล)
    const crownBaseY = baseY - h * 0.78;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.15, crownBaseY);
    ctx.quadraticCurveTo(cx - w * 0.13, crownBaseY - h * 0.10, cx, crownBaseY - h * 0.13);
    ctx.quadraticCurveTo(cx + w * 0.13, crownBaseY - h * 0.10, cx + w * 0.15, crownBaseY);
    ctx.closePath();
    ctx.fill();

    // Tall gleaming spire
    ctx.strokeStyle = "#fff3c8";
    ctx.lineWidth = Math.max(1.1, 2.0 * s);
    ctx.beginPath();
    ctx.moveTo(cx, crownBaseY - h * 0.12);
    ctx.lineTo(cx, baseY - h);
    ctx.stroke();

    // Subtle cylindrical lighting highlight on upper dome
    const nicheHighlight = ctx.createLinearGradient(cx - w * 0.3, baseY - h * 0.55, cx + w * 0.3, baseY - h * 0.55);
    nicheHighlight.addColorStop(0, "rgba(62, 34, 12, 0.25)");
    nicheHighlight.addColorStop(0.5, "rgba(255, 248, 214, 0.28)");
    nicheHighlight.addColorStop(1, "rgba(74, 42, 14, 0.26)");
    ctx.fillStyle = nicheHighlight;
    ctx.fillRect(cx - w * 0.26, baseY - h * 0.62, w * 0.52, h * 0.36);

    // Small warm niche lamp dots
    ctx.fillStyle = "rgba(255, 236, 176, 0.85)";
    ctx.beginPath();
    ctx.arc(cx, baseY - h * 0.33, Math.max(1.0, 1.8 * s), 0, Math.PI * 2);
    ctx.arc(cx, baseY - h * 0.48, Math.max(0.8, 1.4 * s), 0, Math.PI * 2);
    ctx.fill();
  }

  private drawGablePavilion(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    w: number,
    h: number
  ): void {
    const wallH = h * 0.48;
    const roofGrad = ctx.createLinearGradient(cx, baseY - h, cx, baseY - wallH);
    roofGrad.addColorStop(0, "#f7cf78");
    roofGrad.addColorStop(1, "#7c5222");

    // Wall base
    ctx.fillStyle = "#3a2c1c";
    ctx.fillRect(cx - w * 0.42, baseY - wallH, w * 0.84, wallH);

    // Golden doors / arched windows
    ctx.fillStyle = "rgba(255, 216, 134, 0.62)";
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(cx + i * w * 0.22 - w * 0.05, baseY - wallH * 0.66, w * 0.10, wallH * 0.62);
    }

    // Multi-tiered Thai roof with sweeping eaves (ช่อฟ้า)
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.58, baseY - wallH);
    ctx.quadraticCurveTo(cx - w * 0.26, baseY - h * 0.72, cx, baseY - h);
    ctx.quadraticCurveTo(cx + w * 0.26, baseY - h * 0.72, cx + w * 0.58, baseY - wallH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#ffe8a6";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.58, baseY - wallH);
    ctx.quadraticCurveTo(cx - w * 0.26, baseY - h * 0.72, cx, baseY - h - 5);
    ctx.quadraticCurveTo(cx + w * 0.26, baseY - h * 0.72, cx + w * 0.58, baseY - wallH);
    ctx.stroke();
  }

  private drawWatArun(ctx: CanvasRenderingContext2D, cx: number, baseY: number, s: number): void {
    // Rich golden architectural aura behind Wat Arun
    const aura = ctx.createRadialGradient(cx, baseY - 84 * s, 12 * s, cx, baseY - 84 * s, 175 * s);
    aura.addColorStop(0.0, "rgba(255, 224, 140, 0.42)");
    aura.addColorStop(0.45, "rgba(255, 168, 62, 0.16)");
    aura.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, baseY - 84 * s, 175 * s, 0, Math.PI * 2);
    ctx.fill();

    // Upward architectural floodlight beams
    const beam = (bx: number, tx: number, w: number, a: number) => {
      const bg = ctx.createLinearGradient(bx, baseY - 6 * s, tx, baseY - 210 * s);
      bg.addColorStop(0, `rgba(255, 232, 164, ${a})`);
      bg.addColorStop(1, "rgba(255, 210, 120, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 5 * s, baseY - 6 * s);
      ctx.lineTo(tx - w * s, baseY - 205 * s);
      ctx.lineTo(tx + w * s, baseY - 205 * s);
      ctx.lineTo(bx + 5 * s, baseY - 6 * s);
      ctx.closePath();
      ctx.fill();
    };
    beam(cx - 56 * s, cx - 12 * s, 30, 0.10);
    beam(cx + 56 * s, cx + 12 * s, 30, 0.10);

    // Wide temple terrace base
    const baseGrad = ctx.createLinearGradient(cx, baseY - 22 * s, cx, baseY + 6 * s);
    baseGrad.addColorStop(0, "#d8a85e");
    baseGrad.addColorStop(1, "#4e3418");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(cx - 118 * s, baseY - 12 * s, 236 * s, 16 * s);

    // Flanking Thai gable pavilions
    this.drawGablePavilion(ctx, cx - 98 * s, baseY - 10 * s, 44 * s, 34 * s);
    this.drawGablePavilion(ctx, cx + 98 * s, baseY - 10 * s, 44 * s, 34 * s);

    // Four smaller satellite prangs framing the hero tower
    this.drawPrangTower(ctx, cx - 64 * s, baseY - 10 * s, 28 * s, 88 * s, s * 0.85);
    this.drawPrangTower(ctx, cx + 64 * s, baseY - 10 * s, 28 * s, 88 * s, s * 0.85);
    this.drawPrangTower(ctx, cx - 34 * s, baseY - 12 * s, 24 * s, 72 * s, s * 0.72);
    this.drawPrangTower(ctx, cx + 34 * s, baseY - 12 * s, 24 * s, 72 * s, s * 0.72);

    // Hero central Phra Prang
    this.drawPrangTower(ctx, cx, baseY - 12 * s, 56 * s, 182 * s, s);

    // Soft riverside reflection anchor
    this.lightClusters.push({
      x: cx,
      rgb: "255, 206, 114",
      intensity: 0.92,
      spread: clamp(110 * s, 68, 138)
    });
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, timeSec, parallaxX, skyFlash, skyFlashRgb } = sc;
    const px = parallaxX * 0.35;

    ctx.save();
    ctx.translate(px, 0);
    ctx.drawImage(this.horizonCache, 0, 0, this.width, this.horizonY);

    // Subtle pulsing warm glow over Wat Arun crown
    const pulse = 0.84 + 0.16 * Math.sin(timeSec * 1.4);
    const crownY = this.horizonY - 120 * this.watArunScale;
    const halo = ctx.createRadialGradient(
      this.watArunX,
      crownY,
      0,
      this.watArunX,
      crownY,
      115 * this.watArunScale
    );
    halo.addColorStop(0, `rgba(255, 232, 162, ${(0.14 * pulse).toFixed(3)})`);
    halo.addColorStop(1, "rgba(255, 198, 96, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(this.watArunX, crownY, 115 * this.watArunScale, 0, Math.PI * 2);
    ctx.fill();

    // Subtle firework flash wash on horizon
    if (skyFlash > 0.08) {
      const wash = ctx.createLinearGradient(0, this.horizonY - 120, 0, this.horizonY);
      wash.addColorStop(0, `rgba(${skyFlashRgb}, 0)`);
      wash.addColorStop(1, `rgba(${skyFlashRgb}, ${(skyFlash * 0.09).toFixed(3)})`);
      ctx.fillStyle = wash;
      ctx.fillRect(-40, this.horizonY - 120, this.width + 80, 120);
    }

    // Blinking rooftop aviation beacons
    for (const b of this.beacons) {
      const on = Math.sin(timeSec * 2.6 + b.phase) > 0.25;
      if (!on) continue;
      const bg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 7);
      bg.addColorStop(0, b.color);
      bg.addColorStop(1, "rgba(255, 80, 100, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe6eb";
      ctx.beginPath();
      ctx.arc(b.x, b.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private updateBoatX(b: CruiseBoat, timeSec: number): number {
    const span = this.width + 240;
    const raw = (b.x + b.dir * b.speed * timeSec + 120) % span;
    const wrapped = raw < 0 ? raw + span : raw;
    return wrapped - 120;
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, height, horizonY, timeSec, parallaxX } = sc;
    const waterH = Math.max(1, height - horizonY);
    const px = parallaxX * 0.55;

    ctx.save();
    for (const b of this.boats) {
      const bx = this.updateBoatX(b, timeSec) + px * (0.4 + b.depth * 0.6);
      const bob = Math.sin(timeSec * 1.9 + b.phase) * 1.4;
      const by = horizonY + waterH * b.depth + bob;
      const s = b.scale;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(b.dir * s, s);

      if (b.kind === "cruise") {
        // Wake shimmer line
        ctx.strokeStyle = "rgba(255, 224, 152, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-42, 3);
        ctx.quadraticCurveTo(-72, 6, -98, 2);
        ctx.stroke();

        // Warm river glow beneath hull
        const glow = ctx.createRadialGradient(0, 2, 2, 0, 2, 48);
        glow.addColorStop(0, `rgba(${b.accentRgb}, 0.28)`);
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 3, 48, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hull
        ctx.fillStyle = "#141a2a";
        ctx.beginPath();
        ctx.moveTo(-36, -3);
        ctx.lineTo(32, -3);
        ctx.lineTo(42, -9);
        ctx.lineTo(36, 4);
        ctx.lineTo(-32, 4);
        ctx.closePath();
        ctx.fill();

        // Lower & upper lit decks
        ctx.fillStyle = "#1e2438";
        ctx.fillRect(-30, -13, 56, 10);
        ctx.fillRect(-24, -21, 42, 8);

        // Warm illuminated cabin windows
        ctx.fillStyle = "rgba(255, 232, 166, 0.92)";
        for (let wx = -26; wx <= 20; wx += 7) {
          ctx.fillRect(wx, -11, 4.5, 5);
        }
        for (let wx = -20; wx <= 12; wx += 6.5) {
          ctx.fillRect(wx, -19, 4, 4);
        }

        // Colored accent LED strip on roofline
        ctx.strokeStyle = `rgba(${b.accentRgb}, 0.95)`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-25, -21.5);
        ctx.lineTo(19, -21.5);
        ctx.stroke();

        // Bow spotlight
        ctx.fillStyle = "#fff8dd";
        ctx.beginPath();
        ctx.arc(38, -7, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Traditional Thai longtail boat
        ctx.strokeStyle = "rgba(255, 214, 134, 0.24)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-18, 2);
        ctx.lineTo(-38, 4);
        ctx.stroke();

        ctx.fillStyle = "#141016";
        ctx.beginPath();
        ctx.moveTo(-18, -1);
        ctx.lineTo(14, -1);
        ctx.lineTo(22, -7);
        ctx.lineTo(15, 3);
        ctx.lineTo(-14, 3);
        ctx.closePath();
        ctx.fill();

        // Warm bow lantern
        const lamp = ctx.createRadialGradient(20, -7, 0, 20, -7, 10);
        lamp.addColorStop(0, "rgba(255, 234, 164, 0.95)");
        lamp.addColorStop(1, "rgba(255, 168, 52, 0)");
        ctx.fillStyle = lamp;
        ctx.beginPath();
        ctx.arc(20, -7, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const out: WaterLightSource[] = [];
    const px = sc.parallaxX * 0.35;

    for (const c of this.lightClusters) {
      out.push({
        x: c.x + px,
        rgb: c.rgb,
        intensity: c.intensity,
        spread: c.spread,
        reach: 0.78
      });
    }

    const boatPx = sc.parallaxX * 0.55;
    for (const b of this.boats) {
      const bx = this.updateBoatX(b, sc.timeSec) + boatPx * (0.4 + b.depth * 0.6);
      out.push({
        x: bx,
        rgb: b.accentRgb,
        intensity: b.kind === "cruise" ? 0.52 : 0.24,
        spread: b.kind === "cruise" ? 42 * b.scale : 18 * b.scale,
        reach: 0.55,
        startDepth: b.depth
      });
    }

    return out;
  }
}
