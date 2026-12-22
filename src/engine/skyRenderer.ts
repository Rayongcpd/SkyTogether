import type { DestinationConfig, DynamicLight, QualityLevel } from "../types";
import { clamp, fbm2D, makeSeededRandom, rand } from "./noise";

interface Star {
  xNorm: number;
  yNorm: number;
  r: number;
  alpha: number;
  color: string;
  speed: number;
  phase: number;
  cross: boolean;
  horizonScint: number;
}

interface DustPatch {
  xNorm: number;
  yNorm: number;
  r: number;
  alpha: number;
  warm: boolean;
}

interface CloudPuff {
  ox: number;
  oy: number;
  rx: number;
  ry: number;
  density: number;
}

interface Cloud {
  x: number;
  yNorm: number;
  scale: number;
  speed: number;
  alpha: number;
  layer: 0 | 1; // 0 = high wispy cirrus, 1 = lower layered cumulus
  puffs: CloudPuff[];
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  len: number;
}

interface Airplane {
  x: number;
  yNorm: number;
  vx: number;
  blinkPhase: number;
  scale: number;
}

export class SkyRenderer {
  private stars: Star[] = [];
  private dust: DustPatch[] = [];
  private clouds: Cloud[] = [];
  private meteors: ShootingStar[] = [];
  private planes: Airplane[] = [];
  private nextMeteorAt = 4.5;
  private nextPlaneAt = 2.0;

  private moonCanvas: HTMLCanvasElement;
  private moonTextureReady = false;
  private lastMoonKey = "";

  constructor() {
    this.moonCanvas = document.createElement("canvas");
  }

  init(width: number, height: number, horizonY: number, quality: QualityLevel): void {
    const rng = makeSeededRandom(20261231);
    const isMobile = width < 640;
    const qMult = quality === "high" ? 1.25 : quality === "medium" ? 0.95 : 0.65;

    // Stars with realistic spectral classes & horizon scintillation
    const starCount = clamp(Math.floor(((width * horizonY) / 2300) * qMult), 140, 460);
    this.stars = [];
    for (let i = 0; i < starCount; i++) {
      const mag = Math.pow(rng(), 2.35);
      const tempRoll = rng();
      const color =
        tempRoll < 0.16
          ? "176, 214, 255" // O/B blue-white
          : tempRoll < 0.42
            ? "232, 240, 255" // A white
            : tempRoll < 0.68
              ? "255, 248, 232" // F/G warm white
              : "255, 218, 172"; // K pale gold
      const yNorm = Math.pow(rng(), 1.12) * 0.94;
      this.stars.push({
        xNorm: rng(),
        yNorm,
        r: 0.45 + mag * 1.65,
        alpha: 0.22 + mag * 0.76,
        color,
        speed: 0.6 + rng() * 2.4 + yNorm * 1.6,
        phase: rng() * Math.PI * 2,
        cross: mag > 0.79,
        horizonScint: 0.25 + yNorm * 0.55
      });
    }

    // Milky Way multi-band nebula dust
    this.dust = [];
    const dustCount = Math.round(48 * qMult);
    for (let i = 0; i < dustCount; i++) {
      const t = i / Math.max(1, dustCount - 1);
      const perp = (rng() - 0.5) * 0.18;
      this.dust.push({
        xNorm: 0.06 + t * 0.88 + perp * 0.65,
        yNorm: 0.78 - t * 0.70 + perp,
        r: rand(34, 104) * clamp(width / 1280, 0.55, 1.28),
        alpha: 0.014 + rng() * 0.022,
        warm: rng() < 0.34
      });
    }

    // Add extra micro-stars along Milky Way core
    const mwStars = Math.round(95 * qMult);
    for (let i = 0; i < mwStars; i++) {
      const t = rng();
      const spread = (rng() + rng() - 1) * 0.11;
      this.stars.push({
        xNorm: clamp(0.08 + t * 0.84 + spread * 0.55, 0, 1),
        yNorm: clamp(0.78 - t * 0.70 + spread, 0.02, 0.92),
        r: 0.35 + rng() * 0.55,
        alpha: 0.12 + rng() * 0.28,
        color: rng() < 0.4 ? "214, 228, 255" : "255, 242, 222",
        speed: 0.8 + rng() * 1.6,
        phase: rng() * Math.PI * 2,
        cross: false,
        horizonScint: 0.3
      });
    }

    // 2-layer volumetric clouds
    this.clouds = [];
    const cirrusCount = isMobile ? 3 : Math.round(5 * qMult);
    const cumulusCount = isMobile ? 4 : Math.round(7 * qMult);

    for (let i = 0; i < cirrusCount; i++) {
      const puffs: CloudPuff[] = [];
      const n = 7 + Math.floor(rng() * 4);
      for (let p = 0; p < n; p++) {
        const pt = p / (n - 1);
        puffs.push({
          ox: (pt - 0.5) * (220 + rng() * 180),
          oy: (rng() - 0.5) * 20,
          rx: 58 + rng() * 88,
          ry: 6 + rng() * 11,
          density: 0.45 + rng() * 0.45
        });
      }
      this.clouds.push({
        x: rng() * (width + 460) - 230,
        yNorm: 0.12 + rng() * 0.34,
        scale: 0.85 + rng() * 0.8,
        speed: 1.8 + rng() * 2.4,
        alpha: 0.032 + rng() * 0.034,
        layer: 0,
        puffs
      });
    }

    for (let i = 0; i < cumulusCount; i++) {
      const puffs: CloudPuff[] = [];
      const n = 7 + Math.floor(rng() * 5);
      for (let p = 0; p < n; p++) {
        const pt = p / (n - 1);
        const arch = Math.pow(Math.sin(pt * Math.PI), 0.85);
        puffs.push({
          ox: (pt - 0.5) * (135 + rng() * 170),
          oy: (rng() - 0.5) * 18 - arch * 18,
          rx: 38 + rng() * 64,
          ry: 12 + rng() * 20 * (0.55 + arch * 0.65),
          density: 0.55 + rng() * 0.48
        });
      }
      this.clouds.push({
        x: rng() * (width + 380) - 190,
        yNorm: 0.26 + rng() * 0.46,
        scale: 0.72 + rng() * 0.95,
        speed: 3.8 + rng() * 5.6,
        alpha: 0.042 + rng() * 0.056,
        layer: 1,
        puffs
      });
    }

    void height;
  }

  private ensureMoonTexture(radius: number, tint: string, phase: number): void {
    const key = `${Math.round(radius)}_${tint}_${phase.toFixed(2)}`;
    if (this.moonTextureReady && this.lastMoonKey === key) return;
    this.lastMoonKey = key;
    this.moonTextureReady = true;

    const size = Math.max(64, Math.ceil(radius * 2.6) * 2);
    this.moonCanvas.width = size;
    this.moonCanvas.height = size;
    const mctx = this.moonCanvas.getContext("2d");
    if (!mctx) return;

    const cx = size / 2;
    const cy = size / 2;
    const r = radius * 2; // render at 2x for crispness

    mctx.clearRect(0, 0, size, size);

    // Base lunar disc clip
    mctx.save();
    mctx.beginPath();
    mctx.arc(cx, cy, r, 0, Math.PI * 2);
    mctx.clip();

    // Base gradient (limb darkening)
    const base = mctx.createRadialGradient(cx - r * 0.26, cy - r * 0.22, r * 0.08, cx, cy, r * 1.04);
    base.addColorStop(0.0, "#fffef8");
    base.addColorStop(0.58, tint);
    base.addColorStop(0.88, "#d4c8ae");
    base.addColorStop(1.0, "#9f9482");
    mctx.fillStyle = base;
    mctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Procedural lunar maria (dark basaltic plains)
    const mariaStep = 2;
    for (let y = -r; y <= r; y += mariaStep) {
      for (let x = -r; x <= r; x += mariaStep) {
        if (x * x + y * y > r * r) continue;
        const nx = x / r;
        const ny = y / r;
        const n = fbm2D(nx * 2.4 + 4.1, ny * 2.4 - 1.7, 4, 709);
        const detail = fbm2D(nx * 7.0 - 2.3, ny * 7.0 + 3.4, 3, 193);
        const maria = Math.max(0, 0.56 - n) * 0.42 + (detail - 0.5) * 0.08;
        if (maria > 0.015) {
          mctx.fillStyle = `rgba(68, 74, 92, ${clamp(maria, 0, 0.34).toFixed(3)})`;
          mctx.fillRect(cx + x, cy + y, mariaStep, mariaStep);
        }
      }
    }

    // Subtle bright craters (Tycho / Copernicus inspired)
    const craters = [
      { x: 0.22, y: 0.48, cr: 0.14, a: 0.20 },
      { x: -0.34, y: 0.06, cr: 0.11, a: 0.16 },
      { x: 0.36, y: -0.24, cr: 0.09, a: 0.12 }
    ];
    for (const c of craters) {
      const gx = cx + c.x * r;
      const gy = cy + c.y * r;
      const cg = mctx.createRadialGradient(gx, gy, 0, gx, gy, c.cr * r);
      cg.addColorStop(0, `rgba(255, 255, 248, ${c.a})`);
      cg.addColorStop(1, "rgba(255, 255, 248, 0)");
      mctx.fillStyle = cg;
      mctx.beginPath();
      mctx.arc(gx, gy, c.cr * r, 0, Math.PI * 2);
      mctx.fill();
    }

    // Soft phase terminator shadow if gibbous
    if (phase < 0.99) {
      const shadowX = cx - r * (0.65 + phase * 1.15);
      const sg = mctx.createRadialGradient(shadowX, cy, r * 0.45, shadowX, cy, r * 1.55);
      sg.addColorStop(0, "rgba(4, 9, 20, 0.88)");
      sg.addColorStop(0.65, "rgba(4, 9, 20, 0.50)");
      sg.addColorStop(1, "rgba(4, 9, 20, 0)");
      mctx.fillStyle = sg;
      mctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    mctx.restore();
  }

  getMoonPos(dest: DestinationConfig, width: number, height: number, horizonY: number) {
    const isPortraitMobile = width < 640 && height > width;
    const moonYNorm = isPortraitMobile ? Math.max(dest.moonY, 0.30) : dest.moonY;
    return {
      x: width * dest.moonX,
      y: horizonY * moonYNorm,
      r: clamp(Math.min(width, height) * 0.036, 17, 31) * dest.moonRadiusScale
    };
  }

  update(dt: number, timeSec: number, width: number, horizonY: number, dest: DestinationConfig): void {
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x - 320 * c.scale > width) {
        c.x = -280 * c.scale;
      }
    }

    // Shooting stars
    if (timeSec >= this.nextMeteorAt) {
      const startLeft = Math.random() < 0.55;
      this.meteors.push({
        x: startLeft ? rand(width * 0.06, width * 0.58) : rand(width * 0.42, width * 0.94),
        y: rand(horizonY * 0.04, horizonY * 0.34),
        vx: (startLeft ? 1 : -1) * rand(310, 480),
        vy: rand(105, 195),
        age: 0,
        life: rand(0.55, 0.92),
        len: rand(75, 145)
      });
      this.nextMeteorAt = timeSec + rand(5.5, 13.0);
    }

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age >= m.life) this.meteors.splice(i, 1);
    }

    // Distant high-altitude aircraft beacons in urban destinations
    if (dest.hasAirplanes && timeSec >= this.nextPlaneAt && this.planes.length < 2) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.planes.push({
        x: dir > 0 ? -24 : width + 24,
        yNorm: rand(0.10, 0.38),
        vx: dir * rand(14, 24),
        blinkPhase: rand(0, Math.PI * 2),
        scale: rand(0.8, 1.2)
      });
      this.nextPlaneAt = timeSec + rand(9, 18);
    }
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i];
      p.x += p.vx * dt;
      if (p.x < -60 || p.x > width + 60) this.planes.splice(i, 1);
    }
  }

  drawSky(
    ctx: CanvasRenderingContext2D,
    dest: DestinationConfig,
    width: number,
    height: number,
    horizonY: number,
    timeSec: number,
    parallaxX: number,
    parallaxY: number,
    skyFlash: number,
    skyFlashRgb: string,
    skyFlashX: number,
    skyFlashY: number,
    lights: DynamicLight[]
  ): void {
    // 1. Multi-stop nocturnal sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0.0, dest.sky[0]);
    skyGrad.addColorStop(0.40, dest.sky[1]);
    skyGrad.addColorStop(0.76, dest.sky[2]);
    skyGrad.addColorStop(1.0, dest.sky[3]);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY + 3);

    // 2. Milky Way nebula dust
    if (dest.milkyWayVisibility > 0.05) {
      ctx.save();
      ctx.translate(parallaxX * 0.14, parallaxY * 0.1);
      for (const m of this.dust) {
        const mx = m.xNorm * width;
        const my = m.yNorm * horizonY;
        const a = m.alpha * dest.milkyWayVisibility;
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, m.r);
        if (m.warm) {
          g.addColorStop(0, `rgba(218, 198, 178, ${(a * 0.85).toFixed(4)})`);
          g.addColorStop(0.55, `rgba(142, 168, 224, ${(a * 0.42).toFixed(4)})`);
        } else {
          g.addColorStop(0, `rgba(138, 178, 236, ${a.toFixed(4)})`);
          g.addColorStop(0.55, `rgba(88, 128, 198, ${(a * 0.35).toFixed(4)})`);
        }
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Horizon atmospheric light-pollution dome (unclipped full sky height so ZERO horizontal seam!)
    const lpCenterY = horizonY + 18;
    const lpRadius = Math.max(width * 0.62, horizonY * 1.15);
    const lpGrad = ctx.createRadialGradient(
      width * 0.5,
      lpCenterY,
      width * 0.04,
      width * 0.5,
      lpCenterY,
      lpRadius
    );
    lpGrad.addColorStop(0.0, `rgba(${dest.lightPollutionRgb}, ${dest.lightPollutionAlpha})`);
    lpGrad.addColorStop(0.32, `rgba(${dest.lightPollutionRgb}, ${(dest.lightPollutionAlpha * 0.45).toFixed(3)})`);
    lpGrad.addColorStop(0.68, `rgba(${dest.lightPollutionRgb}, ${(dest.lightPollutionAlpha * 0.12).toFixed(3)})`);
    lpGrad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = lpGrad;
    ctx.fillRect(0, 0, width, horizonY + 2);

    // Smooth vertical horizon atmospheric haze (fades completely to 0 well above horizon)
    const hazeGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    hazeGrad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
    hazeGrad.addColorStop(0.55, "rgba(0, 0, 0, 0)");
    hazeGrad.addColorStop(0.84, `rgba(${dest.lightPollutionRgb}, ${(dest.lightPollutionAlpha * 0.28).toFixed(3)})`);
    hazeGrad.addColorStop(1.0, `rgba(${dest.lightPollutionRgb}, ${(dest.lightPollutionAlpha * 0.58).toFixed(3)})`);
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, 0, width, horizonY + 2);

    // 4. Dynamic firework sky bloom
    if (skyFlash > 0.01) {
      const fx = skyFlashX * width;
      const fy = skyFlashY * height;
      const fGrad = ctx.createRadialGradient(fx, fy, 10, fx, fy, Math.max(width, height) * 0.60);
      fGrad.addColorStop(0, `rgba(${skyFlashRgb}, ${(skyFlash * 0.30).toFixed(3)})`);
      fGrad.addColorStop(0.45, `rgba(${skyFlashRgb}, ${(skyFlash * 0.10).toFixed(3)})`);
      fGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fGrad;
      ctx.fillRect(0, 0, width, horizonY + 2);
    }

    // 5. Spectral starfield
    ctx.save();
    ctx.translate(parallaxX * 0.18, parallaxY * 0.12);
    for (const s of this.stars) {
      const sx = s.xNorm * width;
      const sy = s.yNorm * horizonY;
      // Attenuate stars near horizon light pollution
      const horizonFade = clamp((1 - s.yNorm) * 2.1, 0.18, 1);
      const tw = 0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase);
      const alpha = s.alpha * dest.starVisibility * horizonFade * (1 - s.horizonScint * 0.45 + s.horizonScint * 0.55 * tw);
      if (alpha < 0.03) continue;

      ctx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();

      if (s.cross && alpha > 0.55) {
        ctx.strokeStyle = `rgba(${s.color}, ${(alpha * 0.30).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        const arm = s.r * 3.6;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 6. Distant airplanes
    for (const p of this.planes) {
      const py = p.yNorm * horizonY;
      const strobe = Math.pow(Math.max(0, Math.sin(timeSec * 4.5 + p.blinkPhase)), 18);
      ctx.fillStyle = "rgba(255, 248, 224, 0.55)";
      ctx.beginPath();
      ctx.arc(p.x, py, 1.0 * p.scale, 0, Math.PI * 2);
      ctx.fill();
      if (strobe > 0.2) {
        const sg = ctx.createRadialGradient(p.x, py, 0, p.x, py, 7 * p.scale);
        sg.addColorStop(0, `rgba(255, 76, 76, ${(strobe * 0.85).toFixed(3)})`);
        sg.addColorStop(1, "rgba(255, 76, 76, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(p.x, py, 7 * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Shooting stars
    for (const s of this.meteors) {
      const t = s.age / s.life;
      const alpha = Math.sin(t * Math.PI) * 0.9;
      const mag = Math.hypot(s.vx, s.vy);
      const tx = s.x - (s.vx / mag) * s.len;
      const ty = s.y - (s.vy / mag) * s.len;
      const g = ctx.createLinearGradient(s.x, s.y, tx, ty);
      g.addColorStop(0, `rgba(255, 252, 238, ${alpha.toFixed(3)})`);
      g.addColorStop(0.25, `rgba(196, 226, 255, ${(alpha * 0.55).toFixed(3)})`);
      g.addColorStop(1, "rgba(140, 186, 255, 0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // 8. Photographic Moon (offscreen texture + atmospheric corona)
    const moon = this.getMoonPos(dest, width, height, horizonY);
    const mx = moon.x + parallaxX * 0.22;
    const my = moon.y + parallaxY * 0.14;
    this.ensureMoonTexture(moon.r, dest.moonTint, dest.moonPhase);

    // Outer corona
    const corona = ctx.createRadialGradient(mx, my, moon.r * 0.7, mx, my, moon.r * 5.6);
    corona.addColorStop(0.0, "rgba(255, 246, 222, 0.28)");
    corona.addColorStop(0.22, "rgba(202, 226, 255, 0.12)");
    corona.addColorStop(0.55, "rgba(110, 152, 218, 0.035)");
    corona.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(mx, my, moon.r * 5.6, 0, Math.PI * 2);
    ctx.fill();

    // Draw textured lunar disc
    const drawSize = this.moonCanvas.width * 0.5;
    ctx.drawImage(this.moonCanvas, mx - drawSize * 0.5, my - drawSize * 0.5, drawSize, drawSize);

    // 9. Draw drifting high cirrus clouds behind lower clouds
    this.drawCloudLayer(ctx, 0, dest, mx, my, moon.r, horizonY, parallaxX, parallaxY, lights);
    this.drawCloudLayer(ctx, 1, dest, mx, my, moon.r, horizonY, parallaxX, parallaxY, lights);
  }

  private drawCloudLayer(
    ctx: CanvasRenderingContext2D,
    layer: 0 | 1,
    dest: DestinationConfig,
    moonX: number,
    moonY: number,
    moonR: number,
    horizonY: number,
    parallaxX: number,
    parallaxY: number,
    lights: DynamicLight[]
  ): void {
    const pFactor = layer === 0 ? 0.28 : 0.45;
    ctx.save();
    ctx.translate(parallaxX * pFactor, parallaxY * (pFactor * 0.6));

    for (const c of this.clouds) {
      if (c.layer !== layer) continue;
      const cy = c.yNorm * horizonY;

      // Nearest moon illumination
      const moonDist = Math.hypot(c.x - moonX, cy - moonY);
      const moonLit = clamp(1 - moonDist / (moonR * 12), 0, 1);

      // Strongest firework illumination on this cloud
      let fwLit = 0;
      let fwRgb = dest.lightPollutionRgb;
      for (const l of lights) {
        const d = Math.hypot(c.x - l.x, cy - l.y);
        const contrib = clamp(1 - d / (l.radius * 1.65), 0, 1) * l.intensity;
        if (contrib > fwLit) {
          fwLit = contrib;
          fwRgb = l.rgb;
        }
      }

      for (const p of c.puffs) {
        const px = c.x + p.ox * c.scale;
        const py = cy + p.oy * c.scale;
        const rx = p.rx * c.scale;
        const ry = p.ry * c.scale;
        const baseA = c.alpha * p.density;

        const g = ctx.createRadialGradient(px, py + ry * 0.12, ry * 0.12, px, py, rx);
        if (fwLit > 0.06) {
          g.addColorStop(0, `rgba(${fwRgb}, ${clamp(baseA * 0.8 + fwLit * 0.24, 0, 0.42).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(42, 58, 92, ${(baseA * 0.85).toFixed(3)})`);
        } else if (moonLit > 0.1) {
          g.addColorStop(0, `rgba(176, 202, 236, ${(baseA * (1.1 + moonLit * 0.85)).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(44, 68, 104, ${(baseA * 0.72).toFixed(3)})`);
        } else {
          g.addColorStop(0, `rgba(44, 66, 102, ${(baseA * 1.05).toFixed(3)})`);
          g.addColorStop(0.6, `rgba(22, 36, 64, ${(baseA * 0.55).toFixed(3)})`);
        }
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
