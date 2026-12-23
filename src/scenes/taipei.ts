import type { QualityLevel, SceneContext, SceneModule, WaterLightSource } from "../types";
import { clamp, makeSeededRandom, rand } from "../engine/noise";

interface TowerSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rgb: string;
  size: number;
}

interface TowerBeacon {
  x: number;
  y: number;
  phase: number;
}

export class TaipeiScene implements SceneModule {
  public readonly id = "taipei" as const;

  private horizonCache = document.createElement("canvas");
  private beacons: TowerBeacon[] = [];
  private tierYs: number[] = [];
  private sparks: TowerSpark[] = [];
  private scale = 1;
  private towerH = 290;
  private lastBurstTime = -10;
  private lastFlashBurstTime = -10;
  private lastTimeSec = 0;

  init(width: number, height: number, horizonY: number, dpr: number, _quality: QualityLevel): void {
    this.scale = clamp(Math.min(width / 1280, height / 760), 0.58, 1.16);
    this.towerH = 296 * this.scale;
    this.beacons = [];
    this.tierYs = [];
    this.sparks = [];
    this.lastBurstTime = -10;
    this.lastFlashBurstTime = -10;

    const rng = makeSeededRandom(2004);
    this.horizonCache.width = Math.max(1, Math.floor(width * dpr));
    this.horizonCache.height = Math.max(1, Math.floor(horizonY * dpr));
    const ctx = this.horizonCache.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, horizonY);
      this.renderTaipeiHorizon(ctx, width, horizonY, this.scale, rng);
    }
  }

  private renderTaipeiHorizon(
    ctx: CanvasRenderingContext2D,
    width: number,
    horizonY: number,
    s: number,
    rng: () => number
  ): void {
    const baseY = horizonY + 1;
    const cx = width * 0.5;

    // 1. Elephant Mountain dark forested ridge in the distance
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += Math.max(18, width / 40)) {
      const nx = x / width;
      const ridge =
        (Math.sin(nx * Math.PI * 1.1 + 0.2) * 34 +
          Math.sin(nx * 9.5) * 10 +
          (nx > 0.65 ? (nx - 0.65) * 115 : 0) +
          38) *
        s;
      ctx.lineTo(x, baseY - ridge);
    }
    ctx.lineTo(width, baseY);
    ctx.closePath();
    ctx.fillStyle = "#060e1d";
    ctx.fill();

    // 2. Xinyi District illuminated skyline
    const count = width < 640 ? 22 : 38;
    for (let i = 0; i < count; i++) {
      const nx = 0.03 + (i / count) * 0.94;
      if (Math.abs(nx - 0.5) < 0.065) continue;
      const bx = nx * width;
      const dist = Math.abs(nx - 0.5);
      const bw = (22 + rng() * 28) * s;
      const bh = (36 + rng() * 108 * (1 - dist * 0.65)) * s;
      const by = baseY - bh;

      const bg = ctx.createLinearGradient(bx, by, bx + bw, baseY);
      bg.addColorStop(0, "#122138");
      bg.addColorStop(1, "#060c18");
      ctx.fillStyle = bg;
      ctx.fillRect(bx, by, bw, bh);

      // Horizontal floor glow strips
      const accent = rng() < 0.45 ? "rgba(116, 232, 188, 0.46)" : "rgba(255, 212, 132, 0.42)";
      ctx.fillStyle = accent;
      ctx.fillRect(bx + 2 * s, by + 3 * s, bw - 4 * s, 2 * s);

      const cols = Math.max(2, Math.floor(bw / (6 * s)));
      const rows = Math.max(3, Math.floor(bh / (8.5 * s)));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.36) {
            ctx.fillStyle =
              rng() < 0.62 ? "rgba(255, 224, 158, 0.38)" : "rgba(132, 232, 204, 0.32)";
            ctx.fillRect(bx + 3 + c * 5.2 * s, by + 7 + r * 7.8 * s, 2 * s, 2.4 * s);
          }
        }
      }

      if (bh > 86 * s) {
        this.beacons.push({ x: bx + bw * 0.5, y: by - 4 * s, phase: rng() * Math.PI * 2 });
      }
    }

    // 3. Taipei 101 ambient halo
    const h = this.towerH;
    const halo = ctx.createRadialGradient(cx, baseY - h * 0.48, 8, cx, baseY - h * 0.48, 175 * s);
    halo.addColorStop(0.0, "rgba(112, 238, 192, 0.24)");
    halo.addColorStop(0.45, "rgba(255, 214, 128, 0.08)");
    halo.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, baseY - h * 0.48, 175 * s, 0, Math.PI * 2);
    ctx.fill();

    // Base trapezoidal pedestal (lower 22%)
    const baseBottomW = 36 * s;
    const baseTopW = 24 * s;
    const pedestalH = h * 0.23;
    const pedGrad = ctx.createLinearGradient(cx - baseBottomW, 0, cx + baseBottomW, 0);
    pedGrad.addColorStop(0, "#102832");
    pedGrad.addColorStop(0.5, "#193a44");
    pedGrad.addColorStop(1, "#0d222b");
    ctx.fillStyle = pedGrad;
    ctx.beginPath();
    ctx.moveTo(cx - baseBottomW, baseY);
    ctx.lineTo(cx - baseTopW, baseY - pedestalH);
    ctx.lineTo(cx + baseTopW, baseY - pedestalH);
    ctx.lineTo(cx + baseBottomW, baseY);
    ctx.closePath();
    ctx.fill();

    // Jade rim lighting on pedestal edges
    ctx.strokeStyle = "rgba(104, 240, 186, 0.56)";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(cx - baseBottomW, baseY);
    ctx.lineTo(cx - baseTopW, baseY - pedestalH);
    ctx.moveTo(cx + baseBottomW, baseY);
    ctx.lineTo(cx + baseTopW, baseY - pedestalH);
    ctx.stroke();

    // Central jade ruyi medallion on pedestal
    ctx.strokeStyle = "rgba(255, 224, 138, 0.6)";
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.arc(cx, baseY - pedestalH * 0.62, 6 * s, 0, Math.PI * 2);
    ctx.stroke();

    // 8 stacked cantilevered bamboo-box pagoda tiers
    const tierCount = 8;
    const tierAreaH = h * 0.57;
    const tierH = tierAreaH / tierCount;
    for (let i = 0; i < tierCount; i++) {
      const yBottom = baseY - pedestalH - i * tierH;
      const yTop = yBottom - tierH;
      const wBottom = (18.5 + (i === 0 ? 1 : 0)) * s;
      const wTop = 25.5 * s;

      this.tierYs.push(yTop + 2 * s);

      const tg = ctx.createLinearGradient(cx - wTop, yTop, cx + wTop, yBottom);
      tg.addColorStop(0, "#12303c");
      tg.addColorStop(0.5, "#1b4450");
      tg.addColorStop(1, "#0f2732");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(cx - wBottom, yBottom);
      ctx.lineTo(cx - wTop, yTop);
      ctx.lineTo(cx + wTop, yTop);
      ctx.lineTo(cx + wBottom, yBottom);
      ctx.closePath();
      ctx.fill();

      // Warm gold & emerald cantilevered cornice trim
      ctx.strokeStyle = "rgba(116, 248, 198, 0.72)";
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(cx - wTop, yTop);
      ctx.lineTo(cx + wTop, yTop);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 224, 136, 0.55)";
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.moveTo(cx - wBottom, yBottom);
      ctx.lineTo(cx - wTop, yTop);
      ctx.moveTo(cx + wBottom, yBottom);
      ctx.lineTo(cx + wTop, yTop);
      ctx.stroke();

      // Corner ruyi ornamental dots
      ctx.fillStyle = "rgba(255, 232, 162, 0.85)";
      ctx.fillRect(cx - wTop - 1.5 * s, yTop - 1 * s, 3 * s, 2.2 * s);
      ctx.fillRect(cx + wTop - 1.5 * s, yTop - 1 * s, 3 * s, 2.2 * s);
    }

    // Upper observatory crown
    const crownBaseY = baseY - pedestalH - tierAreaH;
    const crownH = h * 0.085;
    ctx.fillStyle = "#163844";
    ctx.fillRect(cx - 14 * s, crownBaseY - crownH, 28 * s, crownH);
    ctx.fillRect(cx - 8 * s, crownBaseY - crownH - 10 * s, 16 * s, 10 * s);
    ctx.fillStyle = "rgba(255, 228, 152, 0.65)";
    ctx.fillRect(cx - 13 * s, crownBaseY - crownH + 2 * s, 26 * s, 2 * s);

    // Tall pinnacle spire
    const spireTopY = baseY - h;
    ctx.strokeStyle = "#d8fff0";
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.moveTo(cx, crownBaseY - crownH - 10 * s);
    ctx.lineTo(cx, spireTopY);
    ctx.stroke();

    this.beacons.push({ x: cx, y: spireTopY, phase: 0 });
    this.beacons.push({ x: cx - 14 * s, y: crownBaseY - crownH, phase: 1.2 });
    this.beacons.push({ x: cx + 14 * s, y: crownBaseY - crownH, phase: 2.1 });

    // Waterfront promenade glow strip
    ctx.fillStyle = "rgba(134, 240, 200, 0.34)";
    ctx.fillRect(width * 0.08, baseY - 2.4 * s, width * 0.84, 2.4 * s);
  }

  private spawnTowerVolley(cx: number): void {
    const palettes = ["255, 214, 118", "104, 248, 198", "255, 138, 168", "134, 212, 255"];
    const baseRgb = palettes[Math.floor(Math.random() * palettes.length)];
    const s = this.scale;
    const perSide = 5;

    for (let i = 0; i < this.tierYs.length; i++) {
      const ty = this.tierYs[i];
      const offsetX = 25.5 * s;
      for (const side of [-1, 1]) {
        for (let k = 0; k < perSide; k++) {
          const angle = (side === 1 ? 0 : Math.PI) + rand(-0.48, 0.34) * side;
          const speed = rand(65, 155) * s;
          this.sparks.push({
            x: cx + side * offsetX,
            y: ty,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - rand(10, 32) * s,
            life: 0,
            maxLife: rand(0.95, 1.55),
            rgb: Math.random() < 0.32 ? "255, 244, 200" : baseRgb,
            size: rand(1.4, 2.4) * s
          });
        }
      }
    }

    // Cap particle pool cleanly
    if (this.sparks.length > 260) {
      this.sparks.splice(0, this.sparks.length - 260);
    }
  }

  getWaterLights(sc: SceneContext): WaterLightSource[] {
    return [
      {
        x: sc.width * 0.5 + sc.parallaxX * 0.28,
        rgb: "112, 242, 192",
        intensity: 0.52,
        spread: 66,
        reach: 0.88
      },
      {
        x: sc.width * 0.5 + sc.parallaxX * 0.28,
        rgb: "255, 214, 134",
        intensity: 0.28,
        spread: 112,
        reach: 0.58
      },
      {
        x: sc.width * 0.24 + sc.parallaxX * 0.28,
        rgb: "255, 206, 136",
        intensity: 0.22,
        spread: 78,
        reach: 0.44
      },
      {
        x: sc.width * 0.76 + sc.parallaxX * 0.28,
        rgb: "126, 224, 206",
        intensity: 0.22,
        spread: 78,
        reach: 0.44
      }
    ];
  }

  drawHorizon(sc: SceneContext): void {
    const { ctx, width, horizonY, timeSec, parallaxX } = sc;
    const dt = clamp(timeSec - this.lastTimeSec, 0, 0.05);
    this.lastTimeSec = timeSec;
    const s = this.scale;
    const cx = width * 0.5;

    ctx.save();
    ctx.translate(parallaxX * 0.28, 0);
    ctx.drawImage(this.horizonCache, 0, 0, width, horizonY);

    // Subtle tier LED pulse along Taipei 101 edges
    const ledColor =
      Math.sin(timeSec * 0.8) > 0 ? "rgba(104, 250, 196, " : "rgba(255, 218, 136, ";
    ctx.fillStyle = `${ledColor}${(0.16 + 0.14 * (0.5 + 0.5 * Math.sin(timeSec * 2.2))).toFixed(3)})`;
    for (const ty of this.tierYs) {
      ctx.fillRect(cx - 24 * s, ty - 1.5 * s, 48 * s, 3 * s);
    }

    // Trigger signature outward tower fireworks automatically every ~4.5s or on big sky flash
    if (timeSec - this.lastBurstTime > 4.5) {
      this.lastBurstTime = timeSec;
      this.spawnTowerVolley(cx);
    } else if (sc.skyFlash > 0.55 && timeSec - this.lastFlashBurstTime > 1.2) {
      this.lastFlashBurstTime = timeSec;
      this.spawnTowerVolley(cx);
    }

    // Update & draw outward Taipei 101 sparks
    if (this.sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.sparks.splice(i, 1);
          continue;
        }
        sp.vx *= Math.pow(0.28, dt);
        sp.vy = sp.vy * Math.pow(0.42, dt) + 84 * s * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        const a = 1 - sp.life / sp.maxLife;
        ctx.strokeStyle = `rgba(${sp.rgb}, ${(a * 0.78).toFixed(3)})`;
        ctx.lineWidth = sp.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - sp.vx * 0.045, sp.y - sp.vy * 0.045);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 250, 232, ${(a * 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Blinking aviation beacons
    for (const b of this.beacons) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 2.8 + b.phase), 4);
      if (pulse < 0.08) continue;
      ctx.fillStyle = `rgba(255, 92, 92, ${(pulse * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
