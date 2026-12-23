import type { LanternTint, SavedLantern, WaterLightSource } from "../types";
import { makeSeededRandom, rand } from "./noise";

interface AmbientLantern {
  x: number;
  y: number;
  r: number;
  vy: number;
  driftAmp: number;
  phase: number;
  flicker: number;
}

interface WishLantern {
  id?: string;
  persistent?: boolean;
  x: number;
  y: number;
  vy: number;
  driftAmp: number;
  phase: number;
  text: string;
  senderName: string;
  tint: LanternTint;
  age: number;
}

const TINT_STYLES: Record<LanternTint, { outer: string; paperTop: string; paperBot: string; border: string; glowRgb: string }> = {
  gold: {
    outer: "rgba(255, 166, 58, 0.24)",
    paperTop: "#f59d3d",
    paperBot: "#fff2be",
    border: "rgba(255, 224, 150, 0.42)",
    glowRgb: "255, 198, 96"
  },
  rose: {
    outer: "rgba(255, 118, 154, 0.24)",
    paperTop: "#eb6f92",
    paperBot: "#ffe6ee",
    border: "rgba(255, 174, 198, 0.46)",
    glowRgb: "255, 136, 170"
  },
  jade: {
    outer: "rgba(72, 232, 184, 0.24)",
    paperTop: "#36c99d",
    paperBot: "#e0fff5",
    border: "rgba(128, 246, 206, 0.46)",
    glowRgb: "86, 238, 186"
  },
  shark: {
    outer: "rgba(116, 188, 255, 0.28)",
    paperTop: "#6f93bf",
    paperBot: "#e6f3ff",
    border: "rgba(164, 218, 255, 0.56)",
    glowRgb: "126, 198, 255"
  }
};

export class LanternsEngine {
  private ambient: AmbientLantern[] = [];
  private wishes: WishLantern[] = [];
  private width = 1280;
  private horizonY = 490;

  init(width: number, horizonY: number): void {
    this.width = width;
    this.horizonY = horizonY;
    const rng = makeSeededRandom(9941);
    const isMobile = width < 640;

    this.ambient = [];
    for (let i = 0; i < (isMobile ? 4 : 7); i++) {
      this.ambient.push({
        x: rng() * width,
        y: rand(horizonY * 0.14, Math.max(horizonY * 0.3, horizonY - 26)),
        r: 1.4 + rng() * 1.6,
        vy: 3.6 + rng() * 5.8,
        driftAmp: 10 + rng() * 18,
        phase: rng() * Math.PI * 2,
        flicker: 1.5 + rng() * 2.5
      });
    }
  }

  spawnWish(
    text: string,
    senderName = "",
    tint: LanternTint = "gold",
    options?: { id?: string; persistent?: boolean; startY?: number; xNorm?: number }
  ): void {
    const cleanText = text.trim().slice(0, 48);
    if (!cleanText) return;
    if (options?.id) {
      const existing = this.wishes.find((w) => w.id === options.id);
      if (existing) {
        existing.text = cleanText;
        existing.senderName = senderName.trim().slice(0, 18);
        existing.tint = tint;
        existing.persistent = options.persistent ?? existing.persistent;
        return;
      }
    }
    const minX = this.width * 0.16;
    const maxX = this.width * 0.84;
    this.wishes.push({
      id: options?.id,
      persistent: options?.persistent,
      x: options?.xNorm !== undefined ? minX + options.xNorm * (maxX - minX) : rand(this.width * 0.20, this.width * 0.80),
      y: options?.startY ?? this.horizonY - 8,
      vy: options?.persistent ? rand(11, 16) : rand(19, 27),
      driftAmp: rand(12, 24),
      phase: Math.random() * Math.PI * 2,
      text: cleanText,
      senderName: senderName.trim().slice(0, 18),
      tint,
      age: 0
    });
  }

  /**
   * Synchronize floating persistent wish lanterns in the sky so the latest saved
   * messages gently float and loop for friends who arrive later.
   */
  syncPersistentLanterns(saved: SavedLantern[]): void {
    const MAX_SKY_LANTERNS = 10;
    const visible = saved.slice(-MAX_SKY_LANTERNS);
    const keepIds = new Set(visible.map((s) => s.id));

    // Remove deleted persistent lanterns (keep ephemeral local-only ones)
    this.wishes = this.wishes.filter((w) => !w.persistent || (w.id && keepIds.has(w.id)));

    const total = visible.length;
    visible.forEach((item, idx) => {
      const existing = this.wishes.find((w) => w.id === item.id);
      if (existing) {
        existing.text = item.text;
        existing.senderName = item.senderName;
        existing.tint = item.tint;
        existing.persistent = true;
        return;
      }
      // Stagger vertically & horizontally across the night sky so they never overlap
      const slotY = total === 1
        ? this.horizonY * 0.56
        : this.horizonY * (0.22 + (idx / Math.max(1, total - 1)) * 0.62);
      const laneOffsets = [0.50, 0.24, 0.76, 0.37, 0.63, 0.14, 0.86, 0.44, 0.58, 0.30];
      const xNorm = laneOffsets[idx % laneOffsets.length];
      this.spawnWish(item.text, item.senderName, item.tint, {
        id: item.id,
        persistent: true,
        startY: slotY,
        xNorm
      });
    });
  }

  update(dt: number): void {
    for (const l of this.ambient) {
      l.y -= l.vy * dt;
      if (l.y < -18) {
        l.y = Math.max(this.horizonY * 0.5, this.horizonY - 26) * rand(0.84, 1.0);
        l.x = rand(this.width * 0.08, this.width * 0.92);
      }
    }

    for (let i = this.wishes.length - 1; i >= 0; i--) {
      const wl = this.wishes[i];
      wl.age += dt;
      wl.y -= wl.vy * dt;
      if (wl.y < -92) {
        if (wl.persistent) {
          // Gently loop persistent lanterns back from the horizon so friends always see them
          wl.y = this.horizonY + rand(8, 36);
          wl.x = rand(this.width * 0.16, this.width * 0.84);
        } else {
          this.wishes.splice(i, 1);
        }
      }
    }
  }

  getWaterLights(timeSec: number): WaterLightSource[] {
    const out: WaterLightSource[] = [];
    for (const wl of this.wishes) {
      if (wl.y < this.horizonY && wl.y > this.horizonY * 0.15) {
        const lx = wl.x + Math.sin(timeSec * 0.72 + wl.phase) * wl.driftAmp;
        const heightFade = Math.max(0.15, wl.y / this.horizonY);
        out.push({
          x: lx,
          rgb: TINT_STYLES[wl.tint].glowRgb,
          intensity: 0.26 * heightFade,
          spread: 26,
          reach: 0.45
        });
      }
    }
    return out;
  }

  drawAmbient(ctx: CanvasRenderingContext2D, timeSec: number): void {
    for (const l of this.ambient) {
      const lx = l.x + Math.sin(timeSec * 0.65 + l.phase) * l.driftAmp;
      const flick = 0.72 + 0.28 * Math.sin(timeSec * l.flicker + l.phase);
      const fadeH = Math.min(1, Math.max(0, l.y / (this.horizonY * 0.26)));
      const a = flick * fadeH * 0.80;

      const lg = ctx.createRadialGradient(lx, l.y, 0, lx, l.y, l.r * 6.5);
      lg.addColorStop(0, `rgba(255, 218, 134, ${(a * 0.88).toFixed(3)})`);
      lg.addColorStop(0.38, `rgba(255, 148, 52, ${(a * 0.25).toFixed(3)})`);
      lg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, l.y, l.r * 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 236, 178, ${(a * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(lx, l.y, l.r * 0.72, l.r * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWishes(ctx: CanvasRenderingContext2D, timeSec: number): void {
    for (const wl of this.wishes) {
      const lx = wl.x + Math.sin(timeSec * 0.72 + wl.phase) * wl.driftAmp;
      const ly = wl.y;
      const flick = 0.86 + 0.14 * Math.sin(timeSec * 4.5 + wl.phase);
      const scale = Math.max(0.62, 0.72 + (ly / this.horizonY) * 0.42);
      const style = TINT_STYLES[wl.tint];

      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(scale, scale);

      // Soft atmospheric halo
      const halo = ctx.createRadialGradient(0, 2, 2, 0, 2, 52);
      halo.addColorStop(0, `rgba(${style.glowRgb}, ${(0.58 * flick).toFixed(3)})`);
      halo.addColorStop(0.45, style.outer);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 2, 52, 0, Math.PI * 2);
      ctx.fill();

      // Rice-paper Yi Peng curved body (or adorable glowing shark lantern)
      const swayRot = Math.cos(timeSec * 0.72 + wl.phase) * 0.08;
      ctx.save();
      ctx.rotate(swayRot);

      if (wl.tint === "shark") {
        // Dorsal fin with espresso outline
        ctx.fillStyle = "#a6bedc";
        ctx.strokeStyle = "#3b2a26";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(6, -10);
        ctx.quadraticCurveTo(17, -21, 18, -8);
        ctx.quadraticCurveTo(16, -2, 11, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Tiny stubby side flippers (separate paths to prevent connecting fill lines)
        ctx.beginPath();
        ctx.ellipse(-13, 3, 5, 3, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(13, 3, 5, 3, 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Chubby pastel blue-grey glowing lantern body
        const sharkGrad = ctx.createLinearGradient(0, -16, 0, 12);
        sharkGrad.addColorStop(0.0, "#a6bedc");
        sharkGrad.addColorStop(0.58, "#f0f6ff");
        sharkGrad.addColorStop(1.0, "#ffffff");
        ctx.fillStyle = sharkGrad;
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.bezierCurveTo(12, -16, 15, -4, 13, 8);
        ctx.bezierCurveTo(12, 13, 6, 14, 0, 14);
        ctx.bezierCurveTo(-6, 14, -12, 13, -13, 8);
        ctx.bezierCurveTo(-15, -4, -12, -16, 0, -16);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#3b2a26";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Soft glowing belly core
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.76 * flick).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 7, 7.2, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tiny dot eyes + snout dots (separate beginPath per dot)
        ctx.fillStyle = "#3b2420";
        for (const [dx, dy, r] of [
          [-6.2, -7.5, 1.25],
          [6.2, -7.5, 1.25],
          [-1.5, -11.5, 0.7],
          [1.5, -11.5, 0.7]
        ]) {
          ctx.beginPath();
          ctx.arc(dx, dy, r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Clean wide-open mouth with short neat white zigzag teeth
        ctx.save();
        const traceMouth = () => {
          ctx.beginPath();
          ctx.moveTo(-6, -0.5);
          ctx.bezierCurveTo(-6, -6.5, 6, -6.5, 6, -0.5);
          ctx.bezierCurveTo(6, 5.2, -6, 5.2, -6, -0.5);
          ctx.closePath();
        };
        traceMouth();
        ctx.fillStyle = "#cf5c6e";
        ctx.fill();
        ctx.save();
        traceMouth();
        ctx.clip();
        // Tiny soft pink tongue highlight
        ctx.fillStyle = "#ff99ac";
        ctx.beginPath();
        ctx.ellipse(0, 3.0, 4.2, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        // Short neat upper teeth
        ctx.beginPath();
        ctx.moveTo(-6, -7);
        ctx.lineTo(-4.8, -5.0);
        ctx.lineTo(-3.2, -2.6);
        ctx.lineTo(-1.6, -4.6);
        ctx.lineTo(0, -2.4);
        ctx.lineTo(1.6, -4.6);
        ctx.lineTo(3.2, -2.6);
        ctx.lineTo(4.8, -5.0);
        ctx.lineTo(6, -7);
        ctx.closePath();
        ctx.fill();
        // Short neat lower teeth
        ctx.beginPath();
        ctx.moveTo(-6, 6);
        ctx.lineTo(-4.2, 4.4);
        ctx.lineTo(-2.4, 2.5);
        ctx.lineTo(0, 4.2);
        ctx.lineTo(2.4, 2.5);
        ctx.lineTo(4.2, 4.4);
        ctx.lineTo(6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "#3b2420";
        ctx.lineWidth = 1.2;
        traceMouth();
        ctx.stroke();
        ctx.restore();
      } else {
        const bodyGrad = ctx.createLinearGradient(0, -16, 0, 12);
        bodyGrad.addColorStop(0.0, style.paperTop);
        bodyGrad.addColorStop(0.62, style.paperBot);
        bodyGrad.addColorStop(1.0, "#fffef6");

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(-7, -14);
        ctx.quadraticCurveTo(0, -19, 7, -14);
        ctx.bezierCurveTo(13, -7, 12, 3, 7, 11);
        ctx.lineTo(-7, 11);
        ctx.bezierCurveTo(-12, 3, -13, -7, -7, -14);
        ctx.closePath();
        ctx.fill();

        // Subtle paper vertical ribs
        ctx.strokeStyle = "rgba(180, 96, 22, 0.22)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-3.5, -15);
        ctx.quadraticCurveTo(-5, -2, -3.5, 11);
        ctx.moveTo(3.5, -15);
        ctx.quadraticCurveTo(5, -2, 3.5, 11);
        ctx.stroke();

        // Bamboo bottom rim & glowing candle core
        ctx.strokeStyle = "rgba(64, 34, 14, 0.75)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 11, 7, 2.2, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 6.5, 2.8 * flick, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Delicate frosted message pill
      if (wl.text) {
        const label = wl.senderName ? `${wl.senderName}: ${wl.text}` : wl.text;
        ctx.font = '400 12px "Sarabun", "Noto Sans Thai", sans-serif';
        const tw = ctx.measureText(label).width;
        const padX = 11;
        const bx = -tw / 2 - padX;
        const by = 20;
        const bw = tw + padX * 2;
        const bh = 23;

        ctx.fillStyle = "rgba(6, 14, 28, 0.64)";
        ctx.strokeStyle = style.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 11.5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(255, 244, 214, 0.96)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, by + bh / 2 + 0.5);
      }

      ctx.restore();
    }
  }
}
