import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "../engine/noise";

interface BridgeCar {
  u: number;
  speed: number;
  dir: 1 | -1;
}

interface HarbourFerry {
  xNorm: number;
  speed: number;
  dir: 1 | -1;
  depth: number;
}

interface TowerBeacon {
  x: number;
  y: number;
  phase: number;
}

export class SydneyScene implements SceneModule {
  public readonly id = "sydney" as const;

  private horizonCache = document.createElement("canvas");
  private cars: BridgeCar[] = [];
  private ferries: HarbourFerry[] = [];
  private beacons: TowerBeacon[] = [];
  private scale = 1;
  private bridgeX = 920;
  private bridgeW = 260;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.60, 1.18);
    this.bridgeX = width * 0.72;
    this.bridgeW = 260 * this.scale;

    const rng = makeSeededRandom(1973);
    this.beacons = [];

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderSydneyHorizon(ctx, width, horizonY, this.scale, rng);
    }

    this.cars = [];
    for (let i = 0; i < 14; i++) {
      this.cars.push({
        u: rng(),
        speed: 0.04 + rng() * 0.035,
        dir: i % 2 === 0 ? 1 : -1
      });
    }

    this.ferries = [
      { xNorm: 0.56, speed: 0.015, dir: -1, depth: 0.25 },
      { xNorm: 0.14, speed: 0.011, dir: 1, depth: 0.15 }
    ];
  }

  private renderSydneyHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;

    // 1. Iconic Sydney Tower Eye drawn BEHIND foreground Circular Quay CBD skyline
    const stX = width * 0.14;
    const stH = 186 * s;
    ctx.strokeStyle = "#26344a";
    ctx.lineWidth = 3.2 * s;
    ctx.beginPath();
    ctx.moveTo(stX, baseY);
    ctx.lineTo(stX, baseY - stH + 22 * s);
    ctx.stroke();
    ctx.fillStyle = "#d89c3c";
    ctx.beginPath();
    ctx.ellipse(stX, baseY - stH + 24 * s, 11 * s, 6.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 232, 162, 0.85)";
    ctx.fillRect(stX - 9 * s, baseY - stH + 23 * s, 18 * s, 2.2 * s);
    ctx.strokeStyle = "#d8e6f8";
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(stX, baseY - stH + 17 * s);
    ctx.lineTo(stX, baseY - stH - 12 * s);
    ctx.stroke();
    this.beacons.push({ x: stX, y: baseY - stH - 12 * s, phase: 0.9 });

    // Dense layered Circular Quay CBD Skyline overlapping in front of Sydney Tower shaft
    const towerCount = width < 640 ? 22 : 34;
    for (let i = 0; i < towerCount; i++) {
      const x = width * (0.0 + (i / towerCount) * 0.48);
      const bw = (24 + rng() * 24) * s;
      const dist = Math.abs(x / width - 0.24) / 0.26;
      const bh = (38 + rng() * 108 * Math.max(0.28, 1 - dist * 0.6)) * s;
      ctx.fillStyle = i % 2 === 0 ? "#091326" : "#060e1d";
      ctx.fillRect(x, baseY - bh, bw, bh);

      // Lit office windows
      const cols = Math.max(3, Math.floor(bw / (5.6 * s)));
      const rows = Math.max(4, Math.floor(bh / (7.5 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.42) {
            ctx.fillStyle = rng() < 0.68 ? "rgba(255, 224, 158, 0.46)" : "rgba(176, 220, 255, 0.40)";
            ctx.fillRect(x + 2.5 * s + c * 5.0 * s, baseY - bh + 5 * s + r * 7.0 * s, 2.0 * s, 2.8 * s);
          }
        }
      }

      if (bh > 94 * s) {
        this.beacons.push({ x: x + bw * 0.5, y: baseY - bh - 2, phase: rng() * Math.PI * 2 });
      }
    }

    // 2. Sydney Harbour Bridge (right)
    const bx = this.bridgeX;
    const bw = this.bridgeW;
    const archR = bw * 0.80;
    const deckY = baseY - 34 * s;
    const lowerCY = baseY + 42 * s;
    const upperCY = baseY + 18 * s;

    // Subtle steel arch illumination
    const archGlow = ctx.createRadialGradient(bx, baseY - 64 * s, 12, bx, baseY - 64 * s, bw * 0.8);
    archGlow.addColorStop(0, "rgba(168, 206, 246, 0.12)");
    archGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = archGlow;
    ctx.beginPath();
    ctx.arc(bx, baseY - 64 * s, bw * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Vertical suspender cables & truss web between upper & lower chords
    const spanStart = Math.PI * 1.18;
    const spanEnd = Math.PI * 1.82;
    const panels = 22;
    ctx.strokeStyle = "rgba(178, 206, 236, 0.30)";
    ctx.lineWidth = Math.max(0.7, 1.0 * s);
    for (let i = 0; i <= panels; i++) {
      const a = spanStart + (i / panels) * (spanEnd - spanStart);
      const ux = bx + Math.cos(a) * archR;
      const uy = upperCY + Math.sin(a) * archR;
      const lx = bx + Math.cos(a) * archR;
      const ly = lowerCY + Math.sin(a) * archR;

      // Vertical hanger cable down to deck
      if (ly < deckY) {
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, deckY);
        ctx.stroke();
      }
      // Truss diagonals
      if (i < panels) {
        const na = spanStart + ((i + 1) / panels) * (spanEnd - spanStart);
        const nux = bx + Math.cos(na) * archR;
        const nuy = upperCY + Math.sin(na) * archR;
        const nlx = bx + Math.cos(na) * archR;
        const nly = lowerCY + Math.sin(na) * archR;
        ctx.beginPath();
        ctx.moveTo(ux, uy);
        ctx.lineTo(nlx, nly);
        ctx.moveTo(lx, ly);
        ctx.lineTo(nux, nuy);
        ctx.stroke();
      }
    }

    // Upper & lower curved steel arch chords
    ctx.strokeStyle = "rgba(210, 228, 250, 0.56)";
    ctx.lineWidth = 3.2 * s;
    ctx.beginPath();
    ctx.arc(bx, upperCY, archR, spanStart, spanEnd);
    ctx.stroke();
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.arc(bx, lowerCY, archR, spanStart, spanEnd);
    ctx.stroke();

    // Grounded Roadway Deck & Stone Approach Viaducts extending into land (ZERO floating bridge!)
    const deckStartX = bx - bw * 1.15;
    const deckEndX = width + 20;
    ctx.fillStyle = "#101a2a";
    ctx.fillRect(deckStartX, deckY - 1.5 * s, deckEndX - deckStartX, 5.5 * s);
    ctx.strokeStyle = "rgba(255, 220, 152, 0.66)";
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(deckStartX, deckY);
    ctx.lineTo(deckEndX, deckY);
    ctx.stroke();

    // Stone approach viaduct piers on left & right sides of pylons
    ctx.fillStyle = "#0a1220";
    for (let px = bx - bw * 1.10; px < bx - bw * 0.62; px += 22 * s) {
      ctx.fillRect(px, deckY + 2 * s, 6 * s, baseY - deckY);
    }
    for (let px = bx + bw * 0.66; px < width + 10; px += 24 * s) {
      ctx.fillRect(px, deckY + 2 * s, 6.5 * s, baseY - deckY);
    }
    // Right shoreline headland (Milsons Point / Kirribilli) anchoring the bridge
    ctx.fillStyle = "#050b16";
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.52, baseY + 2);
    ctx.quadraticCurveTo(bx + bw * 0.85, baseY - 22 * s, width + 20, baseY - 16 * s);
    ctx.lineTo(width + 20, baseY + 2);
    ctx.closePath();
    ctx.fill();
    // Left anchoring abutment behind Opera House
    ctx.fillStyle = "#050c18";
    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.52, baseY + 2);
    ctx.lineTo(bx - bw * 0.58, baseY - 28 * s);
    ctx.lineTo(bx - bw * 1.25, baseY - 18 * s);
    ctx.lineTo(bx - bw * 1.25, baseY + 2);
    ctx.closePath();
    ctx.fill();

    // Monumental granite Art-Deco pylons
    const drawPylon = (px: number) => {
      const pw = 22 * s;
      const ph = 90 * s;
      const pg = ctx.createLinearGradient(px - pw * 0.5, baseY - ph, px + pw * 0.5, baseY);
      pg.addColorStop(0, "#3a455a");
      pg.addColorStop(0.5, "#192232");
      pg.addColorStop(1, "#0a101b");
      ctx.fillStyle = pg;
      ctx.fillRect(px - pw * 0.5, baseY - ph, pw, ph);
      // Warm arched observation windows
      ctx.fillStyle = "rgba(255, 226, 162, 0.62)";
      ctx.fillRect(px - 6 * s, baseY - ph + 16 * s, 3.2 * s, 10 * s);
      ctx.fillRect(px + 2.8 * s, baseY - ph + 16 * s, 3.2 * s, 10 * s);
      this.beacons.push({ x: px, y: baseY - ph - 3, phase: rng() * Math.PI * 2 });
    };
    drawPylon(bx - bw * 0.60);
    drawPylon(bx + bw * 0.60);

    // 3. Sydney Opera House (left-center Bennelong Point)
    const ox = width * 0.29;
    const oGlow = ctx.createRadialGradient(ox, baseY - 36 * s, 8, ox, baseY - 36 * s, 140 * s);
    oGlow.addColorStop(0, "rgba(255, 228, 172, 0.28)");
    oGlow.addColorStop(0.5, "rgba(255, 198, 120, 0.08)");
    oGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = oGlow;
    ctx.beginPath();
    ctx.arc(ox, baseY - 36 * s, 140 * s, 0, Math.PI * 2);
    ctx.fill();

    // Granite stepped podium
    ctx.fillStyle = "#162030";
    ctx.fillRect(ox - 122 * s, baseY - 14 * s, 244 * s, 15 * s);
    ctx.fillStyle = "#222e42";
    ctx.fillRect(ox - 114 * s, baseY - 18 * s, 228 * s, 4 * s);

    // Warm promenade lamps along podium
    for (let i = -5; i <= 5; i++) {
      const lx = ox + i * 21 * s;
      ctx.fillStyle = "rgba(255, 232, 174, 0.85)";
      ctx.beginPath();
      ctx.arc(lx, baseY - 14 * s, 1.4 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Authentic clustered white spherical-vault sails
    const drawSail = (dx: number, w: number, h: number, flip: 1 | -1, litBoost: number) => {
      const sx = ox + dx * s;
      const py = baseY - 16 * s;
      const grad = ctx.createLinearGradient(sx - w * 0.4 * s, py - h * s, sx + w * 0.5 * s, py);
      grad.addColorStop(0.0, litBoost > 0 ? "#fffbf0" : "#f2e6cf");
      grad.addColorStop(0.52, "#e0caa2");
      grad.addColorStop(1.0, "#70604a");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx - w * 0.48 * s * flip, py);
      ctx.quadraticCurveTo(sx - w * 0.16 * s * flip, py - h * 0.94 * s, sx + w * 0.44 * s * flip, py - h * s);
      ctx.quadraticCurveTo(sx + w * 0.24 * s * flip, py - h * 0.34 * s, sx + w * 0.52 * s * flip, py);
      ctx.closePath();
      ctx.fill();

      // Glowing amber glass foyer mouth underneath shell
      ctx.fillStyle = "rgba(255, 198, 114, 0.38)";
      ctx.beginPath();
      ctx.moveTo(sx - w * 0.12 * s * flip, py);
      ctx.quadraticCurveTo(sx + w * 0.14 * s * flip, py - h * 0.36 * s, sx + w * 0.38 * s * flip, py);
      ctx.closePath();
      ctx.fill();

      // Subtle ceramic rib highlight curve
      ctx.strokeStyle = "rgba(255, 250, 236, 0.35)";
      ctx.lineWidth = Math.max(0.7, 1.0 * s);
      ctx.beginPath();
      ctx.moveTo(sx - w * 0.28 * s * flip, py);
      ctx.quadraticCurveTo(sx + w * 0.04 * s * flip, py - h * 0.72 * s, sx + w * 0.42 * s * flip, py - h * s);
      ctx.stroke();
    };

    // Rear Joan Sutherland & Bennelong shells
    drawSail(-96, 48, 52, -1, 0);
    drawSail(76, 46, 48, -1, 0);
    // Mid shells
    drawSail(-58, 58, 72, 1, 1);
    drawSail(36, 56, 68, 1, 0.8);
    // Tall iconic Concert Hall shell
    drawSail(-14, 68, 92, 1, 1);
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: sc.width * 0.29 + sc.parallaxX * 0.32,
        rgb: "255, 224, 158",
        intensity: 0.68,
        spread: 98,
        reach: 0.74
      },
      {
        x: this.bridgeX + sc.parallaxX * 0.32,
        rgb: "255, 206, 134",
        intensity: 0.48,
        spread: 145,
        reach: 0.62
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;
    const deckY = horizonY - 33 * s;

    ctx.save();
    ctx.translate(parallaxX * 0.32, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle dynamic firework glow reflecting off white ceramic Opera House sails
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const ox = width * 0.29;
      const og = ctx.createRadialGradient(ox, horizonY - 46 * s, 8, ox, horizonY - 46 * s, 118 * s);
      og.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.18).toFixed(3)})`);
      og.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, horizonY - 46 * s, 118 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Moving car headlights/taillights crossing Sydney Harbour Bridge
    const leftX = this.bridgeX - this.bridgeW * 0.88;
    const span = this.bridgeW * 1.76;
    for (const c of this.cars) {
      const u = (((c.u + timeSec * c.speed * c.dir) % 1) + 1) % 1;
      const cx = leftX + u * span;
      ctx.fillStyle = c.dir > 0 ? "rgba(255, 248, 214, 0.85)" : "rgba(255, 92, 92, 0.82)";
      ctx.beginPath();
      ctx.arc(cx, deckY, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Blinking red aircraft beacons
    for (const b of this.beacons) {
      const blink = Math.pow(Math.max(0, Math.sin(timeSec * 2.8 + b.phase)), 14);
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

    // Classic illuminated Sydney Ferries
    for (const f of this.ferries) {
      const u = (((f.xNorm + timeSec * f.speed * f.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      const fx = u * width;
      const fy = horizonY + f.depth * seaH * 0.72 + Math.sin(timeSec * 1.9 + f.depth * 12) * 1.8;
      const fs = this.scale * (0.72 + f.depth * 0.45);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(f.dir, 1);

      // Warm waterline cabin reflection shimmer & forward headlight beam
      const refl = ctx.createLinearGradient(0, 4 * fs, 0, 18 * fs);
      refl.addColorStop(0, "rgba(255, 226, 158, 0.26)");
      refl.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = refl;
      ctx.beginPath();
      ctx.ellipse(0, 10 * fs, 26 * fs, 7 * fs, 0, 0, Math.PI * 2);
      ctx.fill();

      const fl = ctx.createLinearGradient(28 * fs, -3 * fs, 58 * fs, -1 * fs);
      fl.addColorStop(0, "rgba(255, 248, 220, 0.30)");
      fl.addColorStop(1, "rgba(255, 248, 220, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(28 * fs, -4 * fs);
      ctx.lineTo(58 * fs, -8 * fs);
      ctx.lineTo(58 * fs, 2 * fs);
      ctx.closePath();
      ctx.fill();

      // Classic Sydney Ferry green hull & warm gold/cream cabins
      ctx.fillStyle = "#0f3f34";
      ctx.beginPath();
      ctx.moveTo(-28 * fs, -1 * fs);
      ctx.lineTo(28 * fs, -1 * fs);
      ctx.lineTo(32 * fs, -4.5 * fs);
      ctx.lineTo(24 * fs, 5 * fs);
      ctx.lineTo(-24 * fs, 5 * fs);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#eab640";
      ctx.fillRect(-26 * fs, -2.5 * fs, 52 * fs, 1.8 * fs);

      // Double-deck lit cabins
      ctx.fillStyle = "rgba(255, 232, 174, 0.88)";
      ctx.fillRect(-19 * fs, -6.5 * fs, 38 * fs, 3.6 * fs);
      ctx.fillStyle = "#0d4a3a";
      ctx.fillRect(-16 * fs, -12 * fs, 32 * fs, 5.2 * fs);
      ctx.fillStyle = "rgba(255, 232, 174, 0.85)";
      ctx.fillRect(-14 * fs, -11 * fs, 28 * fs, 3.0 * fs);

      // Subtle wake
      ctx.strokeStyle = "rgba(182, 222, 248, 0.24)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-26 * fs, 4 * fs);
      ctx.lineTo(-54 * fs, 6 * fs);
      ctx.stroke();

      ctx.restore();
    }
  }
}
