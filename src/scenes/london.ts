import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp } from "../engine/noise";

interface BridgeBus {
  u: number;
  speed: number;
  dir: 1 | -1;
}

interface ThamesBoat {
  xNorm: number;
  speed: number;
  dir: 1 | -1;
  depth: number;
  scale: number;
}

export class LondonScene implements SceneModule {
  public readonly id = "london" as const;

  private horizonCache = document.createElement("canvas");
  private buses: BridgeBus[] = [];
  private boats: ThamesBoat[] = [];
  private scale = 1;
  private bigBenX = 310;
  private eyeX = 950;
  private eyeR = 88;
  private eyeY = 390;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.60, 1.18);
    this.bigBenX = width * 0.24;
    this.eyeX = width * 0.74;
    this.eyeR = 90 * this.scale;
    this.eyeY = horizonY - this.eyeR - 26 * this.scale;

    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderLondonHorizon(ctx, width, horizonY, this.scale);
    }

    this.buses = [
      { u: 0.12, speed: 0.032, dir: 1 },
      { u: 0.66, speed: 0.028, dir: -1 },
      { u: 0.44, speed: 0.038, dir: 1 }
    ];

    this.boats = [
      { xNorm: 0.28, speed: 0.013, dir: 1, depth: 0.24, scale: 0.86 },
      { xNorm: 0.72, speed: 0.010, dir: -1, depth: 0.16, scale: 0.68 }
    ];
  }

  private renderLondonHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number
  ): void {
    const baseY = horizonY + 1;
    const bx = this.bigBenX;

    // 1. Palace of Westminster Gothic Revival Facade (richer warm uplighting)
    const palW = 224 * s;
    const palH = 48 * s;
    const palAura = ctx.createRadialGradient(bx - 20 * s, baseY - 38 * s, 10, bx - 20 * s, baseY - 38 * s, 150 * s);
    palAura.addColorStop(0, "rgba(255, 204, 114, 0.22)");
    palAura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = palAura;
    ctx.beginPath();
    ctx.arc(bx - 20 * s, baseY - 38 * s, 150 * s, 0, Math.PI * 2);
    ctx.fill();

    const palGrad = ctx.createLinearGradient(bx, baseY - palH, bx, baseY);
    palGrad.addColorStop(0, "#3a3228");
    palGrad.addColorStop(1, "#121520");
    ctx.fillStyle = palGrad;
    ctx.fillRect(bx - 142 * s, baseY - palH, palW, palH);

    // Victoria Tower silhouette with Gothic windows & flagpole
    const vtGrad = ctx.createLinearGradient(bx - 160 * s, baseY - 112 * s, bx - 128 * s, baseY);
    vtGrad.addColorStop(0, "#2f2a24");
    vtGrad.addColorStop(1, "#101420");
    ctx.fillStyle = vtGrad;
    ctx.fillRect(bx - 160 * s, baseY - 112 * s, 30 * s, 112 * s);
    ctx.fillStyle = "rgba(255, 212, 134, 0.38)";
    for (let r = 0; r < 5; r++) {
      ctx.fillRect(bx - 154 * s, baseY - 98 * s + r * 14 * s, 3.2 * s, 7 * s);
      ctx.fillRect(bx - 146 * s, baseY - 98 * s + r * 14 * s, 3.2 * s, 7 * s);
      ctx.fillRect(bx - 138 * s, baseY - 98 * s + r * 14 * s, 3.2 * s, 7 * s);
    }
    for (const px of [-159, -133]) {
      ctx.fillStyle = "#221f1c";
      ctx.beginPath();
      ctx.moveTo(bx + px * s, baseY - 112 * s);
      ctx.lineTo(bx + (px + 2) * s, baseY - 130 * s);
      ctx.lineTo(bx + (px + 4) * s, baseY - 112 * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#d8c498";
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(bx - 145 * s, baseY - 112 * s);
    ctx.lineTo(bx - 145 * s, baseY - 138 * s);
    ctx.stroke();

    // Gothic pinnacles along roof line
    for (let i = 0; i < 12; i++) {
      const px = bx - 132 * s + i * 19 * s;
      ctx.fillStyle = "#26221e";
      ctx.beginPath();
      ctx.moveTo(px - 2 * s, baseY - palH);
      ctx.lineTo(px, baseY - palH - 13 * s);
      ctx.lineTo(px + 2 * s, baseY - palH);
      ctx.closePath();
      ctx.fill();
    }

    // Double rows of glowing arched Parliament windows
    for (let i = 0; i < 20; i++) {
      const wx = bx - 134 * s + i * 10.5 * s;
      ctx.fillStyle = i % 3 === 0 ? "rgba(255, 228, 152, 0.78)" : "rgba(255, 200, 110, 0.48)";
      ctx.fillRect(wx, baseY - palH + 9 * s, 4.0 * s, 15 * s);
      ctx.fillRect(wx, baseY - 22 * s, 4.0 * s, 9 * s);
    }

    // 2. Elizabeth Tower (Big Ben) — richer warm limestone uplighting
    const benGrad = ctx.createLinearGradient(bx - 15 * s, baseY - 154 * s, bx + 15 * s, baseY);
    benGrad.addColorStop(0, "#544838");
    benGrad.addColorStop(0.5, "#322b24");
    benGrad.addColorStop(1, "#141620");
    ctx.fillStyle = benGrad;
    ctx.fillRect(bx - 15 * s, baseY - 144 * s, 30 * s, 144 * s);

    // Subtle Gothic vertical stone bays & horizontal cornices
    ctx.strokeStyle = "rgba(255, 224, 168, 0.24)";
    ctx.lineWidth = Math.max(0.7, 1 * s);
    for (const ox of [-10, -4, 4, 10]) {
      ctx.beginPath();
      ctx.moveTo(bx + ox * s, baseY - 102 * s);
      ctx.lineTo(bx + ox * s, baseY - 14 * s);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255, 214, 140, 0.30)";
    ctx.fillRect(bx - 16 * s, baseY - 104 * s, 32 * s, 2.2 * s);
    ctx.fillRect(bx - 16 * s, baseY - 141 * s, 32 * s, 2.2 * s);

    // Steep gilded spire roof + Ayrton belfry lantern
    ctx.fillStyle = "#1d2028";
    ctx.beginPath();
    ctx.moveTo(bx - 17 * s, baseY - 144 * s);
    ctx.lineTo(bx - 5 * s, baseY - 170 * s);
    ctx.lineTo(bx, baseY - 192 * s);
    ctx.lineTo(bx + 5 * s, baseY - 170 * s);
    ctx.lineTo(bx + 17 * s, baseY - 144 * s);
    ctx.closePath();
    ctx.fill();

    // Glowing Ayrton light near spire
    ctx.fillStyle = "rgba(255, 240, 184, 0.94)";
    ctx.beginPath();
    ctx.arc(bx, baseY - 168 * s, 2.4 * s, 0, Math.PI * 2);
    ctx.fill();

    // Distant London City & South Bank skyline filling center gap (Shard-inspired spire + County Hall)
    const shardX = width * 0.48;
    const shardH = 148 * s;
    const shGrad = ctx.createLinearGradient(shardX, baseY - shardH, shardX, baseY);
    shGrad.addColorStop(0.0, "#415d88");
    shGrad.addColorStop(0.35, "#243652");
    shGrad.addColorStop(1.0, "#0b1424");
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.moveTo(shardX - 18 * s, baseY);
    ctx.lineTo(shardX - 3 * s, baseY - shardH);
    ctx.lineTo(shardX + 2 * s, baseY - shardH + 8 * s);
    ctx.lineTo(shardX + 18 * s, baseY);
    ctx.closePath();
    ctx.fill();
    // Subtle moonlight glass facet highlight & tip beacon on The Shard
    ctx.strokeStyle = "rgba(188, 224, 255, 0.34)";
    ctx.lineWidth = Math.max(0.8, 1.2 * s);
    ctx.beginPath();
    ctx.moveTo(shardX - 2.5 * s, baseY - shardH + 2 * s);
    ctx.lineTo(shardX - 6 * s, baseY - 24 * s);
    ctx.moveTo(shardX + 1.5 * s, baseY - shardH + 10 * s);
    ctx.lineTo(shardX + 8 * s, baseY - 24 * s);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 240, 214, 0.85)";
    ctx.beginPath();
    ctx.arc(shardX - 3 * s, baseY - shardH, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
    // Subtle lit window bands along South Bank / County Hall
    const midBuildings = [
      { x: 0.34, w: 0.05, h: 48 },
      { x: 0.39, w: 0.06, h: 38 },
      { x: 0.45, w: 0.08, h: 42 },
      { x: 0.53, w: 0.07, h: 52 },
      { x: 0.60, w: 0.08, h: 40 },
      { x: 0.68, w: 0.14, h: 44 },
      { x: 0.82, w: 0.18, h: 38 }
    ];
    for (const mb of midBuildings) {
      const mx = mb.x * width;
      const mw = mb.w * width;
      const mh = mb.h * s;
      ctx.fillStyle = "#101829";
      ctx.fillRect(mx, baseY - mh, mw, mh);
      for (let wy = baseY - mh + 8 * s; wy < baseY - 22 * s; wy += 9 * s) {
        for (let wx = mx + 6 * s; wx < mx + mw - 6 * s; wx += 11 * s) {
          if ((Math.floor(wx) + Math.floor(wy)) % 3 !== 0) {
            ctx.fillStyle = "rgba(255, 220, 152, 0.36)";
            ctx.fillRect(wx, wy, 3.2 * s, 4.2 * s);
          }
        }
      }
    }

    // 3. Westminster Bridge across the Thames (taller visible green-lit cast-iron arches!)
    ctx.fillStyle = "#0e1a2a";
    ctx.fillRect(0, baseY - 20 * s, width, 22 * s);
    ctx.fillStyle = "#223042";
    ctx.fillRect(0, baseY - 20 * s, width, 2.4 * s);
    const archCount = 7;
    for (let i = 0; i < archCount; i++) {
      const ax = (i + 0.5) * (width / archCount);
      const aw = (width / archCount) * 0.42;
      ctx.strokeStyle = "rgba(92, 222, 182, 0.50)";
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 1 * s, aw, 14 * s, 0, Math.PI, 0);
      ctx.stroke();

      ctx.fillStyle = "#03060d";
      ctx.beginPath();
      ctx.ellipse(ax, baseY + 2 * s, aw - 2 * s, 12.2 * s, 0, Math.PI, 0);
      ctx.fill();
    }

    // Victorian globe streetlamps along Westminster Bridge
    for (let i = 0; i <= 16; i++) {
      const lx = (i / 16) * width;
      ctx.fillStyle = "rgba(255, 232, 168, 0.86)";
      ctx.beginPath();
      ctx.arc(lx, baseY - 23 * s, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private getLondonTime(): { hours: number; minutes: number } {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(new Date());
      const h = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
      const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
      return { hours: h % 12, minutes: m };
    } catch {
      const now = new Date();
      return { hours: now.getHours() % 12, minutes: now.getMinutes() };
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    const hueShift = 0.5 + 0.5 * Math.sin(sc.timeSec * 0.25);
    const eyeRgb = hueShift > 0.5 ? "148, 208, 255" : "202, 162, 255";
    const lights: WaterLightSource[] = [
      {
        x: this.bigBenX + sc.parallaxX * 0.30,
        rgb: "255, 206, 120",
        intensity: 0.68,
        spread: 68,
        reach: 0.76
      },
      {
        x: this.eyeX + sc.parallaxX * 0.30,
        rgb: eyeRgb,
        intensity: 0.60,
        spread: 92,
        reach: 0.76
      }
    ];
    for (const b of this.boats) {
      const u = (((b.xNorm + sc.timeSec * b.speed * b.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      lights.push({
        x: u * sc.width,
        rgb: "255, 224, 152",
        intensity: 0.34 * b.scale,
        spread: 34 * b.scale,
        reach: 0.34,
        startDepth: b.depth
      });
    }
    return lights;
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const s = this.scale;
    const baseY = horizonY + 1;

    ctx.save();
    ctx.translate(parallaxX * 0.30, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle dynamic firework rim glow on Big Ben, Westminster & The Shard
    if (sc.skyFlash > 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const targets = [
        { x: this.bigBenX, y: baseY - 104 * s, r: 96 * s },
        { x: width * 0.48, y: baseY - 88 * s, r: 84 * s }
      ];
      for (const t of targets) {
        const fg = ctx.createRadialGradient(t.x, t.y, 4, t.x, t.y, t.r);
        fg.addColorStop(0, `rgba(${sc.skyFlashRgb}, ${(sc.skyFlash * 0.14).toFixed(3)})`);
        fg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 1. Live Big Ben Clockface displaying REAL London time!
    const cfX = this.bigBenX;
    const cfY = baseY - 122 * s;
    const cfR = 8.6 * s;

    const cfGlow = ctx.createRadialGradient(cfX, cfY, 2, cfX, cfY, 28 * s);
    cfGlow.addColorStop(0.0, "rgba(255, 244, 198, 0.96)");
    cfGlow.addColorStop(0.45, "rgba(255, 196, 88, 0.36)");
    cfGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = cfGlow;
    ctx.beginPath();
    ctx.arc(cfX, cfY, 28 * s, 0, Math.PI * 2);
    ctx.fill();

    // Ornate gilded surround + cream illuminated clockface
    ctx.fillStyle = "#c89b3c";
    ctx.beginPath();
    ctx.arc(cfX, cfY, cfR + 2.0 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fff7de";
    ctx.beginPath();
    ctx.arc(cfX, cfY, cfR, 0, Math.PI * 2);
    ctx.fill();

    // Live hands
    const { hours, minutes } = this.getLondonTime();
    const minAngle = (minutes / 60) * Math.PI * 2 - Math.PI * 0.5;
    const hrAngle = ((hours + minutes / 60) / 12) * Math.PI * 2 - Math.PI * 0.5;
    ctx.strokeStyle = "#1a1814";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.0, 1.3 * s);
    ctx.beginPath();
    ctx.moveTo(cfX, cfY);
    ctx.lineTo(cfX + Math.cos(hrAngle) * cfR * 0.52, cfY + Math.sin(hrAngle) * cfR * 0.52);
    ctx.stroke();

    ctx.lineWidth = Math.max(0.8, 1.0 * s);
    ctx.beginPath();
    ctx.moveTo(cfX, cfY);
    ctx.lineTo(cfX + Math.cos(minAngle) * cfR * 0.78, cfY + Math.sin(minAngle) * cfR * 0.78);
    ctx.stroke();

    // 2. London Eye (rotating cantilevered wheel with 32 upright ovoid capsules)
    const ex = this.eyeX;
    const ey = this.eyeY;
    const er = this.eyeR;

    // Gentle shifting LED aura (cool blue <-> royal violet)
    const mix = 0.5 + 0.5 * Math.sin(timeSec * 0.25);
    const rimRgb = mix > 0.5 ? "146, 212, 255" : "202, 162, 255";
    const eyeGlow = ctx.createRadialGradient(ex, ey, er * 0.7, ex, ey, er * 1.32);
    eyeGlow.addColorStop(0.0, `rgba(${rimRgb}, 0.16)`);
    eyeGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.32, 0, Math.PI * 2);
    ctx.fill();

    // A-frame support legs
    ctx.strokeStyle = "#182438";
    ctx.lineWidth = 4.2 * s;
    ctx.beginPath();
    ctx.moveTo(ex - 44 * s, baseY);
    ctx.lineTo(ex, ey);
    ctx.lineTo(ex + 44 * s, baseY);
    ctx.stroke();

    // Dual outer steel rims
    ctx.strokeStyle = `rgba(${rimRgb}, 0.74)`;
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${rimRgb}, 0.35)`;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 0.90, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating tension spokes & 32 ovoid passenger capsules
    const rot = timeSec * 0.065;
    const pods = 32;
    for (let i = 0; i < pods; i++) {
      const a = rot + (Math.PI * 2 * i) / pods;
      const px = ex + Math.cos(a) * er;
      const py = ey + Math.sin(a) * er;

      ctx.strokeStyle = "rgba(156, 198, 240, 0.22)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(px, py);
      ctx.stroke();

      // Upright ovoid glass capsule mounted on outer rim
      const cx = ex + Math.cos(a) * (er + 3.2 * s);
      const cy = ey + Math.sin(a) * (er + 3.2 * s);
      ctx.fillStyle = "rgba(255, 240, 198, 0.92)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, 2.3 * s, 1.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moving red London double-decker buses crossing Westminster Bridge with headlight cones
    for (const bus of this.buses) {
      const u = (((bus.u + timeSec * bus.speed * bus.dir) % 1) + 1) % 1;
      const bx2 = u * width;
      const hx = bx2 + bus.dir * 8 * s;
      const hGrad = ctx.createLinearGradient(hx, baseY - 22 * s, hx + bus.dir * 26 * s, baseY - 21 * s);
      hGrad.addColorStop(0, "rgba(255, 242, 198, 0.42)");
      hGrad.addColorStop(1, "rgba(255, 242, 198, 0)");
      ctx.fillStyle = hGrad;
      ctx.beginPath();
      ctx.moveTo(hx, baseY - 23 * s);
      ctx.lineTo(hx + bus.dir * 26 * s, baseY - 25 * s);
      ctx.lineTo(hx + bus.dir * 26 * s, baseY - 19 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#e03a32";
      ctx.fillRect(bx2 - 8 * s, baseY - 26 * s, 16 * s, 6.2 * s);
      ctx.fillStyle = "rgba(255, 234, 172, 0.88)";
      ctx.fillRect(bx2 - 6.5 * s, baseY - 25 * s, 13 * s, 1.8 * s);
      ctx.fillRect(bx2 - 6.5 * s, baseY - 22.2 * s, 13 * s, 1.6 * s);
    }

    ctx.restore();
  }

  drawForeground(sc: SceneContext): void {
    const { ctx, width, height, horizonY, timeSec } = sc;
    const seaH = height - horizonY;

    for (const b of this.boats) {
      const u = (((b.xNorm + timeSec * b.speed * b.dir) % 1.2) + 1.2) % 1.2 - 0.1;
      const bx = u * width;
      const by = horizonY + b.depth * seaH * 0.72 + Math.sin(timeSec * 1.5 + b.depth * 10) * 1.2;
      const bs = b.scale * this.scale;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(b.dir, 1);

      // Soft warm reflection shimmer beneath hull
      const refl = ctx.createLinearGradient(0, 3 * bs, 0, 18 * bs);
      refl.addColorStop(0, "rgba(255, 224, 152, 0.24)");
      refl.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = refl;
      ctx.beginPath();
      ctx.ellipse(0, 10 * bs, 28 * bs, 7 * bs, 0, 0, Math.PI * 2);
      ctx.fill();

      // Forward bow light beam
      const fl = ctx.createLinearGradient(30 * bs, -4 * bs, 64 * bs, -2 * bs);
      fl.addColorStop(0, "rgba(255, 248, 220, 0.30)");
      fl.addColorStop(1, "rgba(255, 248, 220, 0)");
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(30 * bs, -5 * bs);
      ctx.lineTo(64 * bs, -9 * bs);
      ctx.lineTo(64 * bs, 2 * bs);
      ctx.closePath();
      ctx.fill();

      // Thames Clipper / sightseeing vessel silhouette
      ctx.fillStyle = "#0b1322";
      ctx.beginPath();
      ctx.moveTo(-30 * bs, -2 * bs);
      ctx.lineTo(30 * bs, -2 * bs);
      ctx.lineTo(35 * bs, -6 * bs);
      ctx.lineTo(26 * bs, 4 * bs);
      ctx.lineTo(-27 * bs, 4 * bs);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 232, 174, 0.88)";
      ctx.fillRect(-21 * bs, -7.5 * bs, 42 * bs, 4.5 * bs);
      ctx.fillStyle = "#162034";
      for (let i = -2; i <= 2; i++) {
        ctx.fillRect(i * 7.5 * bs, -7.5 * bs, 1.3 * bs, 4.5 * bs);
      }

      ctx.strokeStyle = "rgba(196, 218, 246, 0.20)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-29 * bs, 3 * bs);
      ctx.lineTo(-56 * bs, 5 * bs);
      ctx.stroke();

      ctx.restore();
    }
  }
}
