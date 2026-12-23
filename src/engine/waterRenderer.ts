import type { DestinationConfig, QualityLevel, WaterLightSource } from "../types";
import { clamp, makeSeededRandom } from "./noise";

interface WaterRipple {
  u: number;
  depth: number;
  len: number;
  speed: number;
  phase: number;
  alpha: number;
}

export class WaterRenderer {
  private ripples: WaterRipple[] = [];
  private reflectionCanvas: HTMLCanvasElement;
  private reflectionCtx: CanvasRenderingContext2D | null;
  private refScale = 0.5;

  constructor() {
    this.reflectionCanvas = document.createElement("canvas");
    this.reflectionCtx = this.reflectionCanvas.getContext("2d");
  }

  init(width: number, horizonY: number, quality: QualityLevel): void {
    const rng = makeSeededRandom(44219);
    const qMult = quality === "high" ? 1.15 : quality === "medium" ? 0.85 : 0.55;
    this.refScale = quality === "high" ? 0.62 : quality === "medium" ? 0.48 : 0.34;

    this.reflectionCanvas.width = Math.max(120, Math.floor(width * this.refScale));
    this.reflectionCanvas.height = Math.max(80, Math.floor(horizonY * this.refScale));

    const rippleCount = clamp(Math.floor(width * 0.24 * qMult), 90, 320);
    this.ripples = [];
    for (let i = 0; i < rippleCount; i++) {
      const depth = Math.pow(rng(), 0.74);
      this.ripples.push({
        u: rng(),
        depth,
        len: (10 + depth * 48) * (0.6 + rng() * 0.9),
        speed: (0.009 + depth * 0.022) * (rng() < 0.5 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        alpha: 0.036 + (1 - depth * 0.34) * 0.088
      });
    }
  }

  /**
   * Capture the rendered upper scene (sky + horizon landmarks + fireworks + lanterns)
   * into the offscreen reflection buffer so it can be inverted & wave-displaced.
   */
  captureScene(mainCanvas: HTMLCanvasElement, width: number, horizonY: number, dpr: number): void {
    if (!this.reflectionCtx) return;
    const rw = this.reflectionCanvas.width;
    const rh = this.reflectionCanvas.height;
    this.reflectionCtx.clearRect(0, 0, rw, rh);
    this.reflectionCtx.drawImage(
      mainCanvas,
      0,
      0,
      width * dpr,
      horizonY * dpr,
      0,
      0,
      rw,
      rh
    );
  }

  draw(
    ctx: CanvasRenderingContext2D,
    dest: DestinationConfig,
    width: number,
    height: number,
    horizonY: number,
    timeSec: number,
    quality: QualityLevel,
    moonX: number,
    moonR: number,
    lightSources: WaterLightSource[]
  ): void {
    const seaH = height - horizonY;
    const w = dest.water;

    // 1. Base Fresnel water gradient
    const baseGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    baseGrad.addColorStop(0.0, w.colors[0]);
    baseGrad.addColorStop(0.24, w.colors[1]);
    baseGrad.addColorStop(0.62, w.colors[2]);
    baseGrad.addColorStop(1.0, w.colors[3]);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, horizonY, width, seaH + 2);

    // 2. Real inverted scene reflection via wave-displaced horizontal strips
    if (this.reflectionCtx) {
      const rw = this.reflectionCanvas.width;
      const rh = this.reflectionCanvas.height;
      const stripH = quality === "high" ? 2 : quality === "medium" ? 3 : 4;
      const clarityAlpha = 0.24 + w.reflectionClarity * 0.40;

      ctx.save();
      for (let dy = 0; dy < seaH; dy += stripH) {
        const depth = dy / seaH; // 0 at horizon -> 1 at bottom
        // Non-linear vertical sampling so landmarks preserve realistic vertical proportions
        const srcNormY = clamp(1 - Math.pow(depth, 0.94) * 1.04, 0, 0.99);
        const srcY = Math.floor(srcNormY * (rh - 2));
        const srcH = Math.max(1, Math.min(rh - srcY, Math.ceil(stripH * this.refScale * 1.18)));

        const wave =
          Math.sin(dy * w.waveFrequency - timeSec * 2.1) * 0.65 +
          Math.sin(dy * (w.waveFrequency * 0.47) + timeSec * 1.35) * 0.35;
        const shiftX = wave * w.waveAmplitude * (0.28 + depth * 1.45);

        const stripAlpha = clarityAlpha * (1 - depth * 0.68);
        if (stripAlpha < 0.015) continue;

        ctx.globalAlpha = stripAlpha;
        ctx.drawImage(
          this.reflectionCanvas,
          0,
          srcY,
          rw,
          srcH,
          shiftX - 10,
          horizonY + dy,
          width + 20,
          stripH + 0.5
        );
      }
      ctx.restore();
    }

    // 3. Darkening depth veil so foreground water keeps rich contrast
    const veil = ctx.createLinearGradient(0, horizonY, 0, height);
    veil.addColorStop(0.0, "rgba(4, 10, 22, 0.14)");
    veil.addColorStop(0.45, "rgba(3, 8, 18, 0.34)");
    veil.addColorStop(1.0, "rgba(1, 3, 9, 0.68)");
    ctx.fillStyle = veil;
    ctx.fillRect(0, horizonY, width, seaH + 2);

    // 4. Natural shoreline ambient-occlusion contact shadow + subtle micro-sheen (no hard grey bar)
    const aoShadow = ctx.createLinearGradient(0, horizonY, 0, horizonY + 5);
    aoShadow.addColorStop(0, "rgba(2, 5, 12, 0.36)");
    aoShadow.addColorStop(1, "rgba(2, 5, 12, 0)");
    ctx.fillStyle = aoShadow;
    ctx.fillRect(0, horizonY, width, 5);

    const hLine = ctx.createLinearGradient(0, horizonY - 1, 0, horizonY + 3);
    hLine.addColorStop(0, `rgba(${w.shimmerRgb}, 0.07)`);
    hLine.addColorStop(1, "rgba(148, 190, 232, 0)");
    ctx.fillStyle = hLine;
    ctx.fillRect(0, horizonY - 1, width, 4);

    // 5. Additive specular light columns (Moon + Landmarks + Live Fireworks)
    const cols: WaterLightSource[] = [
      {
        x: moonX,
        rgb: "230, 240, 255",
        intensity: 0.38,
        spread: moonR * 2.2,
        reach: 0.92
      },
      ...lightSources
    ];

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const col of cols) {
      const topY = horizonY + (col.startDepth ? col.startDepth * seaH * 0.78 : 0);
      const poolH = seaH * col.reach;
      const g = ctx.createRadialGradient(
        col.x,
        topY + 6,
        3,
        col.x,
        topY + poolH * 0.26,
        col.spread * 1.45
      );
      g.addColorStop(0, `rgba(${col.rgb}, ${(col.intensity * 0.19).toFixed(3)})`);
      g.addColorStop(0.48, `rgba(${col.rgb}, ${(col.intensity * 0.065).toFixed(3)})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(col.x, topY + poolH * 0.18, col.spread * 1.45, poolH * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Specular organic broken water glitter (natural rippling facets, NOT hard horizontal barcode lines)
    const rowMult = quality === "high" ? 44 : quality === "medium" ? 32 : 22;
    ctx.lineCap = "round";
    for (const col of cols) {
      const startD = col.startDepth ?? 0;
      const rows = Math.max(10, Math.floor(col.reach * rowMult));
      for (let i = 0; i < rows; i++) {
        const u = i / rows;
        const depth = startD + u * (col.reach * (1 - startD * 0.65));
        if (depth > 0.99) break;
        const y = horizonY + 2 + depth * (seaH - 4);
        const swell =
          Math.sin(y * (0.24 + w.waveFrequency * 0.22) - timeSec * 1.9 + col.x * 0.037) +
          0.52 * Math.cos(y * 0.17 + timeSec * 1.45 + i * 0.4);
        const fade = Math.pow(1 - u, 1.35);
        const baseAlpha = col.intensity * fade * (0.14 + 0.22 * Math.max(0, swell));
        if (baseAlpha < 0.018) continue;

        const envelope = col.spread * (0.24 + u * 0.95);
        const xBase = col.x + swell * (w.waveAmplitude * 0.55 + depth * w.waveAmplitude * 1.35);

        // Draw 2–3 soft broken shimmer facets across the reflection column
        const facets = u > 0.25 ? 3 : 2;
        for (let f = 0; f < facets; f++) {
          const hash = Math.sin(i * 12.9898 + f * 78.233 + col.x * 0.17);
          const jitterNorm = (hash - Math.floor(hash)) * 2 - 1;
          const drift = Math.sin(timeSec * (1.2 + f * 0.45) + i * 1.3 + f * 2.1) * 0.28;
          const fx = xBase + (jitterNorm * 0.62 + drift) * envelope;
          const halfLen = (4 + depth * 18) * (0.45 + 0.55 * Math.abs(Math.cos(i * 2.7 + f * 1.9)));
          const fAlpha = baseAlpha * (0.48 + 0.52 * Math.max(0, Math.sin(timeSec * 2.4 + i * 1.7 + f * 3.1)));
          if (fAlpha < 0.016) continue;

          ctx.strokeStyle = `rgba(${col.rgb}, ${fAlpha.toFixed(3)})`;
          ctx.lineWidth = 0.7 + depth * 1.55;
          ctx.beginPath();
          ctx.moveTo(fx - halfLen, y);
          ctx.lineTo(fx + halfLen, y);
          ctx.stroke();
        }
      }
    }

    ctx.restore();

    // 6. Subtle traveling surface wave glints
    for (const wr of this.ripples) {
      const x = (((wr.u + timeSec * wr.speed) % 1) + 1) % 1 * width;
      const y = horizonY + 3 + wr.depth * (seaH - 6);
      const shimmer = 0.52 + 0.48 * Math.sin(timeSec * 1.85 + wr.phase);
      ctx.strokeStyle = `rgba(${w.shimmerRgb}, ${(wr.alpha * shimmer).toFixed(3)})`;
      ctx.lineWidth = 0.65 + wr.depth * 1.15;
      ctx.beginPath();
      ctx.moveTo(x - wr.len * 0.5, y);
      ctx.lineTo(x + wr.len * 0.5, y);
      ctx.stroke();
    }
  }
}
