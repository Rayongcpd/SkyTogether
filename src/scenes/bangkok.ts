import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface RooftopBeacon {
  x: number;
  y: number;
  phase: number;
  color: string;
}

interface BridgeVehicle {
  u: number;
  speed: number;
  dir: 1 | -1;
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

const PAD_X = 32;

export class BangkokScene implements SceneModule {
  public readonly id = "bangkok" as const;

  private horizonCache = document.createElement("canvas");
  private beacons: RooftopBeacon[] = [];
  private bridgeCars: BridgeVehicle[] = [];
  private boats: CruiseBoat[] = [];
  private lightClusters: SkylineLightCluster[] = [];
  private watArunX = 380;
  private watArunScale = 1;
  private ramaX = 110;
  private ramaDeckY = 460;
  private ramaEndX = 240;
  private hasRamaBridge = true;
  private width = 1280;
  private horizonY = 490;

  init(width: number, height: number, horizonY: number, dpr: number, quality: QualityLevel): void {
    this.width = width;
    this.horizonY = horizonY;

    const isMobile = width < 640;
    const rng = makeSeededRandom(10200);
    this.hasRamaBridge = !isMobile;

    if (isMobile) {
      this.watArunX = width * 0.29;
      this.watArunScale = clamp(width / 720, 0.50, 0.62);
    } else {
      this.watArunX = width * 0.30;
      this.watArunScale = clamp(Math.min(width / 1280, height / 760), 0.72, 1.12);
      this.ramaX = width * 0.085;
      const rs = this.watArunScale * 0.78;
      this.ramaDeckY = horizonY + 1 - 22 * rs;
      this.ramaEndX = Math.min(
        this.ramaX + 148 * this.watArunScale,
        this.watArunX - 134 * this.watArunScale
      );
    }

    const cacheW = width + PAD_X * 2;
    this.horizonCache.width = Math.max(1, Math.floor(cacheW * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const hctx = this.horizonCache.getContext("2d");

    this.beacons = [];
    this.lightClusters = [];
    this.bridgeCars = [];

    if (hctx) {
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, cacheW, horizonY);
      hctx.save();
      hctx.translate(PAD_X, 0);

      // Subtle atmospheric golden urban haze along Chao Phraya riverbanks
      const mist = hctx.createLinearGradient(0, horizonY - 76, 0, horizonY);
      mist.addColorStop(0, "rgba(255, 196, 118, 0)");
      mist.addColorStop(0.65, "rgba(255, 178, 92, 0.06)");
      mist.addColorStop(1, "rgba(255, 182, 92, 0.14)");
      hctx.fillStyle = mist;
      hctx.fillRect(-PAD_X, horizonY - 76, cacheW, 76);

      // 1. Far-left Rama VIII Asymmetric Cable-Stayed Bridge (desktop/tablet only)
      if (this.hasRamaBridge) {
        this.drawRamaVIII(hctx, this.ramaX, this.ramaEndX, horizonY + 1, this.watArunScale * 0.78);
        for (let i = 0; i < 7; i++) {
          this.bridgeCars.push({
            u: rng(),
            speed: 0.045 + rng() * 0.032,
            dir: i % 2 === 0 ? 1 : -1
          });
        }
      }

      // 2. Right-side 3-layer Chao Phraya Skyline with iconic Bangkok landmarks
      const skylineStartX = isMobile
        ? Math.max(width * 0.56, this.watArunX + 124 * this.watArunScale)
        : Math.max(width * 0.48, this.watArunX + 170 * this.watArunScale);
      this.drawSkyline(hctx, skylineStartX, width + PAD_X, horizonY + 1, isMobile, rng);

      // 3. Natural dark Chao Phraya river embankment wall + fine-post riverside streetlamps
      const bankGrad = hctx.createLinearGradient(0, horizonY - 9, 0, horizonY + 2);
      bankGrad.addColorStop(0, "#141a2e");
      bankGrad.addColorStop(0.55, "#0b101f");
      bankGrad.addColorStop(1, "#04060e");
      hctx.fillStyle = bankGrad;
      hctx.fillRect(-PAD_X, horizonY - 7, cacheW, 9);

      // Fine riverside stone coping edge
      hctx.fillStyle = "rgba(182, 200, 224, 0.08)";
      hctx.fillRect(-PAD_X, horizonY - 7, cacheW, 1);

      // Delicate, crisp riverside streetlamps with thin poles clustered organically along promenade
      const lampClusters = [
        { start: skylineStartX + 10, end: width + PAD_X - 10, minGap: 36, maxGap: 68 },
        { start: this.watArunX - 122 * this.watArunScale, end: this.watArunX - 100 * this.watArunScale, minGap: 14, maxGap: 20 },
        { start: this.watArunX + 100 * this.watArunScale, end: this.watArunX + 124 * this.watArunScale, minGap: 14, maxGap: 20 }
      ];
      for (const cluster of lampClusters) {
        let lx = cluster.start;
        while (lx < cluster.end) {
          if (rng() < 0.78) {
            // Fine dark lamppost pole
            hctx.fillStyle = "rgba(28, 34, 48, 0.85)";
            hctx.fillRect(lx - 0.5, horizonY - 12, 1, 5);
            const intensity = 0.52 + rng() * 0.34;
            const r = 3.2 + rng() * 2.0;
            const lg = hctx.createRadialGradient(lx, horizonY - 12, 0, lx, horizonY - 12, r);
            lg.addColorStop(0, `rgba(255, 228, 162, ${intensity.toFixed(2)})`);
            lg.addColorStop(1, "rgba(255, 178, 72, 0)");
            hctx.fillStyle = lg;
            hctx.beginPath();
            hctx.arc(lx, horizonY - 12, r, 0, Math.PI * 2);
            hctx.fill();
            hctx.fillStyle = "rgba(255, 248, 224, 0.88)";
            hctx.beginPath();
            hctx.arc(lx, horizonY - 12, 0.85, 0, Math.PI * 2);
            hctx.fill();
          }
          lx += cluster.minGap + rng() * (cluster.maxGap - cluster.minGap);
        }
      }

      // 4. Hero Phra Prang Wat Arun (authentic porcelain-ivory redented silhouette)
      this.drawWatArun(hctx, this.watArunX, horizonY + 1, this.watArunScale, rng);

      hctx.restore();
    }

    // 5. Animated river traffic: kept strictly in depth 0.14..0.34
    const cruiseCount = quality === "low" ? 2 : isMobile ? 2 : 3;
    const accents = ["255, 206, 118", "255, 162, 192", "118, 220, 255"];
    this.boats = [];
    for (let i = 0; i < cruiseCount; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const depth = 0.14 + (i / (cruiseCount - 1)) * 0.18;
      this.boats.push({
        x: width * (0.14 + i * (0.68 / Math.max(1, cruiseCount - 1))) + (rng() - 0.5) * 40,
        depth,
        scale: (isMobile ? 0.62 : 0.72) * (0.55 + depth * 1.15),
        speed: (14 + depth * 28) * (isMobile ? 0.72 : 1),
        dir,
        phase: rng() * Math.PI * 2,
        kind: "cruise",
        accentRgb: accents[i % accents.length]
      });
    }

    const longtailCount = isMobile ? 1 : 2;
    for (let i = 0; i < longtailCount; i++) {
      const depth = isMobile ? 0.28 : i === 0 ? 0.20 : 0.34;
      this.boats.push({
        x: width * (0.36 + i * 0.34),
        depth,
        scale: (isMobile ? 0.64 : 0.76) * (0.55 + depth * 1.05),
        speed: (22 + depth * 26) * (isMobile ? 0.72 : 1),
        dir: i % 2 === 0 ? -1 : 1,
        phase: rng() * Math.PI * 2,
        kind: "longtail",
        accentRgb: "255, 202, 108"
      });
    }
  }

  private drawRamaVIII(
    ctx: CanvasRenderingContext2D,
    px: number,
    bridgeEndX: number,
    baseY: number,
    s: number
  ): void {
    const pylonH = 128 * s;
    const deckY = baseY - 22 * s;
    const leftEdge = -PAD_X - 4;
    const rightSpan = Math.max(48 * s, bridgeEndX - px - 18 * s);
    const leftSpan = Math.max(40 * s, px - leftEdge);

    // Subtle distant atmospheric golden glow behind pylon
    const glow = ctx.createRadialGradient(px, baseY - pylonH * 0.62, 4 * s, px, baseY - pylonH * 0.62, 74 * s);
    glow.addColorStop(0, "rgba(255, 206, 118, 0.20)");
    glow.addColorStop(1, "rgba(255, 168, 64, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, baseY - pylonH * 0.62, 74 * s, 0, Math.PI * 2);
    ctx.fill();

    // Glowing golden stay cables fanning forward to grounded deck
    ctx.save();
    ctx.strokeStyle = "rgba(255, 218, 132, 0.50)";
    ctx.lineWidth = Math.max(0.65, 0.92 * s);
    const cables = 11;
    for (let i = 0; i < cables; i++) {
      const t = i / (cables - 1);
      const anchorY = baseY - pylonH * (0.46 + t * 0.46);
      const deckX = px + rightSpan * (0.14 + t * 0.82);
      ctx.beginPath();
      ctx.moveTo(px + 2 * s, anchorY);
      ctx.lineTo(deckX, deckY);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255, 206, 112, 0.36)";
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const anchorY = baseY - pylonH * (0.56 + t * 0.36);
      const deckX = px - leftSpan * (0.28 + t * 0.66);
      ctx.beginPath();
      ctx.moveTo(px - 2 * s, anchorY);
      ctx.lineTo(deckX, deckY);
      ctx.stroke();
    }
    ctx.restore();

    // Asymmetric inverted-Y golden pylon anchored solidly in the river
    const pylonGrad = ctx.createLinearGradient(px - 10 * s, baseY - pylonH, px + 10 * s, baseY);
    pylonGrad.addColorStop(0, "#fff5d2");
    pylonGrad.addColorStop(0.5, "#e6b458");
    pylonGrad.addColorStop(1, "#5c3d18");
    ctx.strokeStyle = pylonGrad;
    ctx.lineWidth = Math.max(2.4, 4.8 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px - 14 * s, baseY);
    ctx.lineTo(px - 2 * s, baseY - pylonH * 0.56);
    ctx.lineTo(px, baseY - pylonH);
    ctx.moveTo(px + 12 * s, baseY);
    ctx.lineTo(px + 2 * s, baseY - pylonH * 0.56);
    ctx.stroke();

    // Pylon foundation footing in water
    ctx.fillStyle = "#141928";
    ctx.fillRect(px - 20 * s, baseY - 7 * s, 40 * s, 8 * s);

    // Bridge deck continuing smoothly off left edge, sloping down to grounded right abutment
    const rampStart = px + rightSpan;
    ctx.fillStyle = "#171c2e";
    ctx.beginPath();
    ctx.moveTo(leftEdge, deckY);
    ctx.lineTo(rampStart, deckY);
    ctx.quadraticCurveTo(rampStart + 14 * s, deckY + 2 * s, bridgeEndX, baseY - 5 * s);
    ctx.lineTo(bridgeEndX, baseY);
    ctx.lineTo(rampStart, baseY);
    ctx.lineTo(rampStart, deckY + 4.5 * s);
    ctx.lineTo(leftEdge, deckY + 4.5 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#131726";
    ctx.fillRect(px + rightSpan * 0.45 - 2.5 * s, deckY + 3 * s, 5 * s, baseY - deckY);
    ctx.fillRect(rampStart - 4 * s, deckY + 3 * s, 8 * s, baseY - deckY);

    ctx.strokeStyle = "rgba(255, 214, 128, 0.56)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(leftEdge, deckY);
    ctx.lineTo(rampStart, deckY);
    ctx.quadraticCurveTo(rampStart + 14 * s, deckY + 2 * s, bridgeEndX, baseY - 5 * s);
    ctx.stroke();

    this.beacons.push({ x: px, y: baseY - pylonH - 2 * s, phase: 0.4, color: "#ff5566" });
    this.lightClusters.push({ x: px, rgb: "255, 198, 108", intensity: 0.36, spread: 44 * s });
  }

  private drawSkyline(
    ctx: CanvasRenderingContext2D,
    startX: number,
    endX: number,
    baseY: number,
    isMobile: boolean,
    rng: () => number
  ): void {
    const s = this.watArunScale;
    const span = Math.max(120, endX - startX);

    // Layer 1: Distant low-contrast misty midtown skyscraper silhouettes (zero stark black gaps!)
    const bgCount = isMobile ? 16 : 28;
    const bgStep = span / bgCount;
    for (let i = 0; i < bgCount; i++) {
      const bx = startX + i * bgStep + (rng() - 0.5) * bgStep * 0.3;
      const bw = bgStep * (0.95 + rng() * 0.65);
      const bh = (28 + rng() * 78) * s;
      const bgGrad = ctx.createLinearGradient(bx, baseY - bh, bx, baseY);
      bgGrad.addColorStop(0, "rgba(24, 34, 58, 0.62)");
      bgGrad.addColorStop(1, "rgba(12, 18, 34, 0.85)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(bx, baseY - bh, bw, bh);
    }

    // Layer 2: Foreground riverfront mid-rise towers
    const count = isMobile ? 13 : 22;
    const step = span / count;
    for (let i = 0; i < count; i++) {
      const bx = startX + i * step + (rng() - 0.5) * step * 0.22;
      const bw = step * (0.82 + rng() * 0.52);
      const bh = (34 + rng() * 64) * s;
      const by = baseY - bh;

      const grad = ctx.createLinearGradient(bx, by, bx, baseY);
      grad.addColorStop(0, "#161e34");
      grad.addColorStop(0.7, "#0e1324");
      grad.addColorStop(1, "#080b15");
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);

      this.drawWindowGrid(ctx, bx + 2, by + 5, bw - 4, bh - 12, 0.26, rng);
    }

    // Layer 3: Hero Landmarks
    // Landmark 1: State Tower / Lebua (fluted classical tower + colonnade under gilded dome)
    const stateX = startX + span * (isMobile ? 0.20 : 0.17);
    const stateW = (isMobile ? 28 : 42) * s;
    const stateH = (isMobile ? 104 : 138) * s;
    const stateY = baseY - stateH;
    const stGrad = ctx.createLinearGradient(stateX - stateW * 0.5, stateY, stateX + stateW * 0.5, baseY);
    stGrad.addColorStop(0, "#272e46");
    stGrad.addColorStop(0.5, "#141a2c");
    stGrad.addColorStop(1, "#0c1020");
    ctx.fillStyle = stGrad;
    ctx.fillRect(stateX - stateW * 0.5, stateY, stateW, stateH);

    // Fluted upper colonnade arches glowing under the Sky Bar dome
    ctx.fillStyle = "rgba(255, 224, 150, 0.52)";
    const archCols = 5;
    for (let c = 0; c < archCols; c++) {
      const ax = stateX - stateW * 0.4 + c * (stateW * 0.8 / (archCols - 1));
      ctx.fillRect(ax - 1.5 * s, stateY + 3 * s, 3 * s, 9 * s);
    }
    ctx.fillStyle = "#2b3046";
    ctx.fillRect(stateX - stateW * 0.56, stateY - 4 * s, stateW * 1.12, 5.5 * s);
    const domeGlow = ctx.createRadialGradient(stateX, stateY - 12 * s, 2 * s, stateX, stateY - 12 * s, 24 * s);
    domeGlow.addColorStop(0, "rgba(255, 232, 162, 0.58)");
    domeGlow.addColorStop(1, "rgba(255, 186, 72, 0)");
    ctx.fillStyle = domeGlow;
    ctx.beginPath();
    ctx.arc(stateX, stateY - 12 * s, 24 * s, 0, Math.PI * 2);
    ctx.fill();
    const domeGrad = ctx.createLinearGradient(stateX - 10 * s, stateY - 22 * s, stateX + 10 * s, stateY - 4 * s);
    domeGrad.addColorStop(0, "#fff5cc");
    domeGrad.addColorStop(0.55, "#e6a83c");
    domeGrad.addColorStop(1, "#6b4314");
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(stateX, stateY - 4 * s, stateW * 0.25, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    this.drawWindowGrid(ctx, stateX - stateW * 0.5, stateY + 15 * s, stateW, stateH - 22 * s, 0.38, rng);
    this.lightClusters.push({ x: stateX, rgb: "255, 206, 118", intensity: 0.38, spread: 44 * s });

    // Landmark 2: ICONSIAM multi-level glass atrium + Magnolias Waterfront tapered tower
    const iconX = startX + span * (isMobile ? 0.50 : 0.46);
    const magW = (isMobile ? 26 : 38) * s;
    const magH = (isMobile ? 132 : 178) * s;
    const magY = baseY - magH;
    const magGrad = ctx.createLinearGradient(iconX - magW * 0.5, magY, iconX + magW * 0.5, baseY);
    magGrad.addColorStop(0, "#233050");
    magGrad.addColorStop(0.55, "#141b30");
    magGrad.addColorStop(1, "#090d1a");
    ctx.fillStyle = magGrad;
    ctx.beginPath();
    ctx.moveTo(iconX - magW * 0.5, baseY);
    ctx.lineTo(iconX - magW * 0.46, magY + 24 * s);
    ctx.lineTo(iconX - magW * 0.14, magY);
    ctx.lineTo(iconX + magW * 0.14, magY);
    ctx.lineTo(iconX + magW * 0.46, magY + 24 * s);
    ctx.lineTo(iconX + magW * 0.5, baseY);
    ctx.closePath();
    ctx.fill();

    // Sleek vertical champagne-gold architectural LED rib
    ctx.strokeStyle = "rgba(255, 232, 178, 0.62)";
    ctx.lineWidth = Math.max(0.9, 1.4 * s);
    ctx.beginPath();
    ctx.moveTo(iconX, magY + 2 * s);
    ctx.lineTo(iconX, magY + magH * 0.56);
    ctx.stroke();

    ctx.strokeStyle = "#e8eef8";
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.beginPath();
    ctx.moveTo(iconX, magY);
    ctx.lineTo(iconX, magY - 22 * s);
    ctx.stroke();
    this.beacons.push({ x: iconX, y: magY - 22 * s, phase: 1.4, color: "#ff4f64" });
    this.drawWindowGrid(ctx, iconX - magW * 0.42, magY + 28 * s, magW * 0.84, magH - 42 * s, 0.42, rng);

    // Multi-level warm illuminated ICONSIAM riverside glass atrium facade
    const podW = (isMobile ? 76 : 122) * s;
    const podH = 26 * s;
    const podGrad = ctx.createLinearGradient(iconX, baseY - podH, iconX, baseY);
    podGrad.addColorStop(0, "rgba(255, 230, 166, 0.48)");
    podGrad.addColorStop(0.55, "rgba(44, 46, 62, 0.88)");
    podGrad.addColorStop(1, "rgba(16, 20, 34, 0.96)");
    ctx.fillStyle = podGrad;
    ctx.fillRect(iconX - podW * 0.5, baseY - podH, podW, podH);
    // Vertical glass curtain-wall mullions
    ctx.strokeStyle = "rgba(255, 232, 172, 0.28)";
    ctx.lineWidth = Math.max(0.6, 0.85 * s);
    for (let mx = iconX - podW * 0.45; mx <= iconX + podW * 0.45; mx += 9 * s) {
      ctx.beginPath();
      ctx.moveTo(mx, baseY - podH + 2);
      ctx.lineTo(mx, baseY - 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255, 240, 198, 0.72)";
    ctx.fillRect(iconX - podW * 0.5, baseY - podH, podW, 2);
    ctx.fillStyle = "rgba(255, 214, 134, 0.42)";
    ctx.fillRect(iconX - podW * 0.48, baseY - podH * 0.5, podW * 0.96, 1.4);
    this.lightClusters.push({ x: iconX, rgb: "255, 212, 132", intensity: 0.52, spread: 68 * s });

    // Landmark 3: King Power Mahanakhon (sharp 3D pixelated spiral cutout tower)
    const mahaX = startX + span * (isMobile ? 0.80 : 0.75);
    const mahaW = (isMobile ? 30 : 44) * s;
    const mahaH = (isMobile ? 124 : 168) * s;
    const mahaY = baseY - mahaH;
    const mahaGrad = ctx.createLinearGradient(mahaX - mahaW * 0.5, mahaY, mahaX + mahaW * 0.5, baseY);
    mahaGrad.addColorStop(0, "#202e52");
    mahaGrad.addColorStop(1, "#0b1020");
    ctx.fillStyle = mahaGrad;
    ctx.fillRect(mahaX - mahaW * 0.5, mahaY, mahaW, mahaH);
    const cutouts = [
      { y: 0.14, side: 1, w: 0.34, h: 0.08 },
      { y: 0.24, side: 1, w: 0.22, h: 0.06 },
      { y: 0.34, side: -1, w: 0.28, h: 0.08 },
      { y: 0.44, side: -1, w: 0.38, h: 0.07 },
      { y: 0.56, side: 1, w: 0.32, h: 0.07 },
      { y: 0.66, side: 1, w: 0.22, h: 0.06 },
      { y: 0.74, side: -1, w: 0.26, h: 0.05 }
    ];
    for (const c of cutouts) {
      const cy = mahaY + c.y * mahaH;
      const ch = c.h * mahaH;
      const cw = c.w * mahaW;
      const cx = c.side > 0 ? mahaX + mahaW * 0.5 - cw : mahaX - mahaW * 0.5;
      ctx.fillStyle = "#0e1528";
      ctx.fillRect(cx, cy, cw, ch);
      // Warm-cool architectural inner edge rim lighting
      ctx.fillStyle = "rgba(132, 206, 255, 0.64)";
      ctx.fillRect(cx, cy + ch - 1.5, cw, 1.5);
      ctx.fillStyle = "rgba(255, 224, 166, 0.32)";
      ctx.fillRect(c.side > 0 ? cx : cx + cw - 1.2, cy, 1.2, ch);
    }
    this.drawWindowGrid(ctx, mahaX - mahaW * 0.44, mahaY + 6 * s, mahaW * 0.88, mahaH - 14 * s, 0.30, rng);
    ctx.fillStyle = "rgba(156, 218, 255, 0.76)";
    ctx.fillRect(mahaX - mahaW * 0.48, mahaY, mahaW * 0.96, 2.2);
    this.beacons.push({ x: mahaX, y: mahaY - 4 * s, phase: 2.8, color: "#ff5a6b" });
    this.lightClusters.push({ x: mahaX, rgb: "136, 198, 255", intensity: 0.36, spread: 48 * s });
  }

  private drawWindowGrid(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    density: number,
    rng: () => number
  ): void {
    const cols = Math.max(2, Math.floor(w / 5.5));
    const rows = Math.max(3, Math.floor(h / 7.5));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rng() > density) continue;
        const warm = rng() < 0.74;
        const alpha = 0.25 + rng() * 0.48;
        ctx.fillStyle = warm
          ? `rgba(255, 222, 148, ${alpha.toFixed(2)})`
          : `rgba(176, 220, 255, ${alpha.toFixed(2)})`;
        ctx.fillRect(x + 1.5 + c * ((w - 3) / cols), y + r * 7.2, 2.1, 2.8);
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
    // True ivory-porcelain & warm-amber Wat Arun architectural palette
    const grad = ctx.createLinearGradient(cx - w * 0.5, baseY - h, cx + w * 0.5, baseY);
    grad.addColorStop(0.0, "#fffaf0");
    grad.addColorStop(0.28, "#efe1c4");
    grad.addColorStop(0.65, "#c4a36e");
    grad.addColorStop(1.0, "#543c20");

    // Stepped lower terrace plinth with gallery trim
    ctx.fillStyle = grad;
    ctx.fillRect(cx - w * 0.58, baseY - h * 0.13, w * 1.16, h * 0.13);
    ctx.fillRect(cx - w * 0.49, baseY - h * 0.23, w * 0.98, h * 0.10);
    ctx.fillStyle = "rgba(74, 48, 22, 0.36)";
    ctx.fillRect(cx - w * 0.58, baseY - h * 0.13, w * 1.16, Math.max(1.2, 1.8 * s));
    ctx.fillRect(cx - w * 0.49, baseY - h * 0.23, w * 0.98, Math.max(1.0, 1.5 * s));

    // Authentic serrated redented lotus-bud / corncob body (ย่อมุมไม้สิบสอง / กลีบขนุน)
    const tiers = 10;
    const bodyStart = 0.22;
    const bodyEnd = 0.87;
    const buildSerratedProfile = () => {
      ctx.beginPath();
      // Left ascending stepped profile
      for (let i = 0; i <= tiers; i++) {
        const u = i / tiers;
        const y0 = baseY - h * (bodyStart + u * (bodyEnd - bodyStart));
        const envelope = 0.46 * Math.pow(1 - u * 0.92, 0.72) + 0.04;
        const halfW = w * envelope;
        const notch = i < tiers ? w * 0.032 * (1 - u * 0.5) : 0;
        if (i === 0) {
          ctx.moveTo(cx - halfW, y0);
        } else {
          ctx.lineTo(cx - halfW, y0);
        }
        if (i < tiers) {
          const yMid = baseY - h * (bodyStart + (u + 0.5 / tiers) * (bodyEnd - bodyStart));
          ctx.lineTo(cx - (halfW - notch), yMid);
        }
      }
      // Curved lotus crown top
      ctx.quadraticCurveTo(cx, baseY - h * 0.91, cx + w * 0.08, baseY - h * bodyEnd);
      // Right descending stepped profile
      for (let i = tiers - 1; i >= 0; i--) {
        const u = i / tiers;
        const y0 = baseY - h * (bodyStart + u * (bodyEnd - bodyStart));
        const envelope = 0.46 * Math.pow(1 - u * 0.92, 0.72) + 0.04;
        const halfW = w * envelope;
        const notch = w * 0.032 * (1 - u * 0.5);
        const yMid = baseY - h * (bodyStart + (u + 0.5 / tiers) * (bodyEnd - bodyStart));
        ctx.lineTo(cx + (halfW - notch), yMid);
        ctx.lineTo(cx + halfW, y0);
      }
      ctx.closePath();
    };

    ctx.save();
    buildSerratedProfile();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.clip();

    // 3D cylindrical uplight-vs-shadow shading clipped inside tower
    const shade = ctx.createLinearGradient(cx - w * 0.48, baseY - h * 0.5, cx + w * 0.48, baseY - h * 0.5);
    shade.addColorStop(0.0, "rgba(48, 30, 12, 0.36)");
    shade.addColorStop(0.38, "rgba(255, 250, 236, 0.24)");
    shade.addColorStop(0.62, "rgba(255, 246, 224, 0.14)");
    shade.addColorStop(1.0, "rgba(52, 32, 14, 0.38)");
    ctx.fillStyle = shade;
    ctx.fillRect(cx - w * 0.6, baseY - h, w * 1.2, h);

    // Subtle porcelain-relief horizontal cornices across each tier
    ctx.fillStyle = "rgba(92, 62, 28, 0.28)";
    for (let i = 1; i < tiers; i++) {
      const u = i / tiers;
      const ty = baseY - h * (bodyStart + u * (bodyEnd - bodyStart));
      ctx.fillRect(cx - w * 0.6, ty, w * 1.2, Math.max(1.0, 1.5 * s));
    }

    // Recessed dark cardinal guardian archway niches (ซุ้มคูหา) with warm interior glow
    const nicheSpecs = [
      { yf: 0.31, nw: 0.22, nh: 0.11 },
      { yf: 0.53, nw: 0.15, nh: 0.085 }
    ];
    for (const ns of nicheSpecs) {
      const ny = baseY - h * ns.yf;
      const nw = w * ns.nw;
      const nh = h * ns.nh;
      ctx.fillStyle = "rgba(38, 24, 10, 0.62)";
      ctx.beginPath();
      ctx.moveTo(cx - nw * 0.5, ny);
      ctx.lineTo(cx - nw * 0.5, ny - nh * 0.62);
      ctx.quadraticCurveTo(cx, ny - nh * 1.18, cx + nw * 0.5, ny - nh * 0.62);
      ctx.lineTo(cx + nw * 0.5, ny);
      ctx.closePath();
      ctx.fill();
      // Warm glowing interior lamp inside sanctuary niche
      const ng = ctx.createRadialGradient(cx, ny - nh * 0.35, 0.5, cx, ny - nh * 0.35, nw * 0.65);
      ng.addColorStop(0, "rgba(255, 232, 162, 0.92)");
      ng.addColorStop(1, "rgba(255, 168, 56, 0)");
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(cx, ny - nh * 0.35, nw * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Ornate gilded นภศูล trident spire crown
    ctx.strokeStyle = "#fff5d6";
    ctx.lineWidth = Math.max(1.1, 1.8 * s);
    ctx.beginPath();
    ctx.moveTo(cx, baseY - h * 0.87);
    ctx.lineTo(cx, baseY - h);
    ctx.stroke();
    // Subtle cross-prongs of the Nophasoon trident
    const prongY = baseY - h * 0.945;
    ctx.lineWidth = Math.max(0.8, 1.1 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 3.2 * s, prongY);
    ctx.quadraticCurveTo(cx, prongY + 2.2 * s, cx + 3.2 * s, prongY);
    ctx.stroke();
  }

  private drawGablePavilion(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    w: number,
    h: number
  ): void {
    const wallH = h * 0.44;
    const roofGrad = ctx.createLinearGradient(cx, baseY - h, cx, baseY - wallH);
    roofGrad.addColorStop(0, "#f5d792");
    roofGrad.addColorStop(1, "#724e24");

    ctx.fillStyle = "#362718";
    ctx.fillRect(cx - w * 0.42, baseY - wallH, w * 0.84, wallH);

    ctx.fillStyle = "rgba(255, 220, 146, 0.72)";
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(cx + i * w * 0.22 - w * 0.045, baseY - wallH * 0.72, w * 0.09, wallH * 0.68);
    }

    // Two-tiered sweeping Thai roof (ช่อฟ้า-ใบระกา)
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.60, baseY - wallH);
    ctx.quadraticCurveTo(cx - w * 0.26, baseY - h * 0.64, cx, baseY - h * 0.76);
    ctx.quadraticCurveTo(cx + w * 0.26, baseY - h * 0.64, cx + w * 0.60, baseY - wallH);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - w * 0.42, baseY - h * 0.62);
    ctx.quadraticCurveTo(cx - w * 0.16, baseY - h * 0.82, cx, baseY - h);
    ctx.quadraticCurveTo(cx + w * 0.16, baseY - h * 0.82, cx + w * 0.42, baseY - h * 0.62);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#ffebc0";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.42, baseY - h * 0.62);
    ctx.quadraticCurveTo(cx - w * 0.16, baseY - h * 0.82, cx, baseY - h - 4);
    ctx.quadraticCurveTo(cx + w * 0.16, baseY - h * 0.82, cx + w * 0.42, baseY - h * 0.62);
    ctx.stroke();
  }

  private drawGardenTrees(ctx: CanvasRenderingContext2D, x: number, baseY: number, s: number, rng: () => number): void {
    ctx.fillStyle = "#0a111a";
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * 11 * s;
      const r = (9 + rng() * 6) * s;
      ctx.beginPath();
      ctx.arc(x + ox, baseY - r * 0.68, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWatArun(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    s: number,
    rng: () => number
  ): void {
    // Rich ivory-amber architectural floodlight aura behind Wat Arun
    const aura = ctx.createRadialGradient(cx, baseY - 82 * s, 12 * s, cx, baseY - 82 * s, 168 * s);
    aura.addColorStop(0.0, "rgba(255, 232, 168, 0.36)");
    aura.addColorStop(0.45, "rgba(255, 178, 86, 0.13)");
    aura.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, baseY - 82 * s, 168 * s, 0, Math.PI * 2);
    ctx.fill();

    // Upward architectural floodlight beams
    const beam = (bx: number, tx: number, w: number, a: number) => {
      const bg = ctx.createLinearGradient(bx, baseY - 8 * s, tx, baseY - 200 * s);
      bg.addColorStop(0, `rgba(255, 238, 184, ${a})`);
      bg.addColorStop(1, "rgba(255, 214, 134, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 5 * s, baseY - 8 * s);
      ctx.lineTo(tx - w * s, baseY - 196 * s);
      ctx.lineTo(tx + w * s, baseY - 196 * s);
      ctx.lineTo(bx + 5 * s, baseY - 8 * s);
      ctx.closePath();
      ctx.fill();
    };
    beam(cx - 60 * s, cx - 12 * s, 28, 0.09);
    beam(cx + 60 * s, cx + 12 * s, 28, 0.09);

    this.drawGardenTrees(ctx, cx - 122 * s, baseY - 6 * s, s, rng);
    this.drawGardenTrees(ctx, cx + 122 * s, baseY - 6 * s, s, rng);

    // Stepped stone riverside pier / terrace base anchored flush at waterline
    const baseGrad = ctx.createLinearGradient(cx, baseY - 16 * s, cx, baseY);
    baseGrad.addColorStop(0, "#c89d58");
    baseGrad.addColorStop(0.55, "#664622");
    baseGrad.addColorStop(1, "#181414");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(cx - 120 * s, baseY - 13 * s, 240 * s, 13 * s);

    // Subtle wooden riverside pier pilings along Wat Arun front
    ctx.fillStyle = "#16110e";
    for (let px = cx - 108 * s; px <= cx + 108 * s; px += 22 * s) {
      ctx.fillRect(px - 1.4 * s, baseY - 6 * s, 2.8 * s, 7 * s);
    }

    // Subtle waterline contact shadow
    ctx.fillStyle = "rgba(6, 5, 10, 0.84)";
    ctx.fillRect(cx - 124 * s, baseY - 2.5 * s, 248 * s, 3.5 * s);

    // Delicate gallery lights across terrace edge
    for (let lx = cx - 96 * s; lx <= cx + 96 * s; lx += 32 * s) {
      ctx.fillStyle = "rgba(255, 232, 166, 0.72)";
      ctx.beginPath();
      ctx.arc(lx, baseY - 12.5 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flanking Ordination / Mondop pavilions
    this.drawGablePavilion(ctx, cx - 102 * s, baseY - 12 * s, 40 * s, 34 * s);
    this.drawGablePavilion(ctx, cx + 102 * s, baseY - 12 * s, 40 * s, 34 * s);

    // Four satellite prangs framing the hero tower cleanly
    this.drawPrangTower(ctx, cx - 70 * s, baseY - 12 * s, 25 * s, 84 * s, s * 0.82);
    this.drawPrangTower(ctx, cx + 70 * s, baseY - 12 * s, 25 * s, 84 * s, s * 0.82);
    this.drawPrangTower(ctx, cx - 38 * s, baseY - 13 * s, 22 * s, 68 * s, s * 0.72);
    this.drawPrangTower(ctx, cx + 38 * s, baseY - 13 * s, 22 * s, 68 * s, s * 0.72);

    // Hero central Phra Prang
    this.drawPrangTower(ctx, cx, baseY - 13 * s, 54 * s, 178 * s, s);

    this.lightClusters.push({
      x: cx,
      rgb: "255, 212, 134",
      intensity: 0.90,
      spread: clamp(120 * s, 72, 148)
    });
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, timeSec, parallaxX, skyFlash, skyFlashRgb } = sc;
    const px = parallaxX * 0.35;

    ctx.save();
    ctx.translate(px, 0);
    ctx.drawImage(this.horizonCache, -PAD_X, 0, this.width + PAD_X * 2, this.horizonY);

    // Subtle pulsing warm glow over Wat Arun crown
    const pulse = 0.86 + 0.14 * Math.sin(timeSec * 1.4);
    const crownY = this.horizonY - 118 * this.watArunScale;
    const halo = ctx.createRadialGradient(
      this.watArunX,
      crownY,
      0,
      this.watArunX,
      crownY,
      108 * this.watArunScale
    );
    halo.addColorStop(0, `rgba(255, 236, 178, ${(0.12 * pulse).toFixed(3)})`);
    halo.addColorStop(1, "rgba(255, 198, 96, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(this.watArunX, crownY, 108 * this.watArunScale, 0, Math.PI * 2);
    ctx.fill();

    // Dynamic firework bounce illumination across Wat Arun porcelain spire & horizon
    if (skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const bounce = ctx.createRadialGradient(
        this.watArunX,
        this.horizonY - 88 * this.watArunScale,
        8,
        this.watArunX,
        this.horizonY - 88 * this.watArunScale,
        120 * this.watArunScale
      );
      bounce.addColorStop(0, `rgba(${skyFlashRgb}, ${(skyFlash * 0.18).toFixed(3)})`);
      bounce.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = bounce;
      ctx.beginPath();
      ctx.arc(this.watArunX, this.horizonY - 88 * this.watArunScale, 120 * this.watArunScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const wash = ctx.createLinearGradient(0, this.horizonY - 120, 0, this.horizonY);
      wash.addColorStop(0, `rgba(${skyFlashRgb}, 0)`);
      wash.addColorStop(1, `rgba(${skyFlashRgb}, ${(skyFlash * 0.08).toFixed(3)})`);
      ctx.fillStyle = wash;
      ctx.fillRect(-PAD_X, this.horizonY - 120, this.width + PAD_X * 2, 120);
    }

    // Moving vehicle headlights & red taillights gliding across Rama VIII Bridge
    if (this.hasRamaBridge) {
      const startX = -PAD_X;
      const span = Math.max(80, this.ramaEndX - startX - 18 * this.watArunScale);
      for (const c of this.bridgeCars) {
        const u = (((c.u + timeSec * c.speed * c.dir) % 1) + 1) % 1;
        const cx = startX + u * span;
        ctx.fillStyle = c.dir > 0 ? "rgba(255, 248, 214, 0.85)" : "rgba(255, 92, 92, 0.82)";
        ctx.beginPath();
        ctx.arc(cx, this.ramaDeckY - 1, 1.1 * this.watArunScale, 0, Math.PI * 2);
        ctx.fill();
      }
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
      const bob = Math.sin(timeSec * 1.9 + b.phase) * 1.3;
      const by = horizonY + b.depth * waterH * 0.72 + bob;
      const s = b.scale;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(b.dir * s, s);

      if (b.kind === "cruise") {
        // Soft reflected warm cabin/hull shimmer trail beneath waterline
        const refl = ctx.createLinearGradient(0, 4, 0, 26);
        refl.addColorStop(0, `rgba(${b.accentRgb}, 0.30)`);
        refl.addColorStop(0.55, "rgba(255, 206, 118, 0.12)");
        refl.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = refl;
        ctx.beginPath();
        ctx.ellipse(0, 13, 40, 11, 0, 0, Math.PI * 2);
        ctx.fill();

        // Delicate V-wake shimmer ripples
        ctx.strokeStyle = "rgba(218, 232, 250, 0.22)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-36, 3);
        ctx.quadraticCurveTo(-68, 7, -98, 9);
        ctx.moveTo(-36, 2);
        ctx.quadraticCurveTo(-64, 0, -90, -1);
        ctx.stroke();

        // Forward headlight beam over the river
        const beam = ctx.createLinearGradient(36, -6, 80, -2);
        beam.addColorStop(0, "rgba(255, 248, 220, 0.30)");
        beam.addColorStop(1, "rgba(255, 248, 220, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(36, -6);
        ctx.lineTo(80, -11);
        ctx.lineTo(80, 3);
        ctx.closePath();
        ctx.fill();

        // Hull with subtle light gunwale rim
        ctx.fillStyle = "#161d30";
        ctx.beginPath();
        ctx.moveTo(-36, -2);
        ctx.lineTo(32, -2);
        ctx.lineTo(42, -9);
        ctx.lineTo(36, 4);
        ctx.lineTo(-32, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(200, 218, 244, 0.34)";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(-35, -2);
        ctx.lineTo(32, -2);
        ctx.lineTo(41, -8);
        ctx.stroke();

        // Lower & upper lit decks
        ctx.fillStyle = "#202840";
        ctx.fillRect(-30, -13, 56, 11);
        ctx.fillRect(-24, -21, 42, 8);

        ctx.fillStyle = "rgba(255, 232, 166, 0.90)";
        for (let wx = -26; wx <= 20; wx += 7) {
          ctx.fillRect(wx, -11, 4.5, 5);
        }
        for (let wx = -20; wx <= 12; wx += 6.5) {
          ctx.fillRect(wx, -19, 4, 4);
        }

        ctx.strokeStyle = `rgba(${b.accentRgb}, 0.95)`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-25, -21.5);
        ctx.lineTo(19, -21.5);
        ctx.stroke();

        ctx.fillStyle = "#fff8dd";
        ctx.beginPath();
        ctx.arc(38, -7, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255, 214, 134, 0.24)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-18, 2);
        ctx.lineTo(-38, 4.5);
        ctx.stroke();

        ctx.fillStyle = "#1a141c";
        ctx.beginPath();
        ctx.moveTo(-18, -1);
        ctx.lineTo(14, -1);
        ctx.lineTo(22, -7);
        ctx.lineTo(15, 3);
        ctx.lineTo(-14, 3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 216, 154, 0.25)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-17, -1);
        ctx.lineTo(14, -1);
        ctx.lineTo(21, -6.5);
        ctx.stroke();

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
        intensity: b.kind === "cruise" ? 0.56 : 0.26,
        spread: b.kind === "cruise" ? 42 * b.scale : 18 * b.scale,
        reach: 0.38,
        startDepth: b.depth
      });
    }

    return out;
  }
}
