import { clamp, rand } from "./noise";
import { drawCuteShark, type SharkPose } from "./sharkRenderer";

interface Bubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  isHeart: boolean;
  age: number;
  life: number;
}

interface SplashRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  age: number;
  life: number;
}

const CUTE_LINES = [
  "ง่ำๆ 🎆",
  "สวยจังเลย!",
  "ฉลามชอบพลุ 💙",
  "ปิ้วๆ ✨",
  "รักนะ 🦈"
];

/**
 * Interactive Cute Shark Buddy bobbing in the foreground water.
 * - Watches fireworks as they launch
 * - Waves pink glowsticks during Grand Finale
 * - Hugs a glowing heart on heart reactions / heart fireworks
 * - Jumps joyfully with bubbles, hearts & cute Thai lines when tapped!
 */
export class SharkBuddyEngine {
  private width = 1280;

  private x = 280;
  private baseY = 580;
  private targetX = 280;
  private driftTimer = 4;

  private jumpY = 0;
  private jumpVy = 0;
  private pose: SharkPose = "idle";
  private poseTimer = 0;

  private lookX = 0;
  private lookY = 0;
  private blinkTimer = 3.2;
  private isBlinking = false;

  private speechText = "";
  private speechTimer = 0;
  private lineIndex = 0;

  private bubbles: Bubble[] = [];
  private splashRings: SplashRing[] = [];
  private scale = 1.05;

  init(width: number, height: number, horizonY: number): void {
    this.width = width;

    const isMobile = width < 640;
    this.scale = isMobile ? 0.88 : 1.08;

    // Position gracefully in foreground water well above the bottom dock
    const waterSpace = height - horizonY;
    const dockSafeBottom = height - (isMobile ? 152 : 148);
    this.baseY = clamp(horizonY + waterSpace * 0.40, horizonY + 34, dockSafeBottom);
    this.x = clamp(this.x, width * 0.16, width * 0.84) || width * 0.24;
    if (this.x <= 10 || !Number.isFinite(this.x)) this.x = width * 0.24;
    this.targetX = clamp(width * 0.24, width * 0.16, width * 0.84);
  }

  reactToFirework(fx: number, fy: number): void {
    const dx = fx - this.x;
    const dy = fy - this.baseY;
    this.lookX = clamp(dx / 180, -2.6, 2.6);
    this.lookY = clamp(dy / 180, -2.0, 2.0);
    if (this.pose === "idle") {
      this.pose = "happy";
      this.poseTimer = 1.35;
      if (this.jumpY >= -1) {
        this.jumpVy = -88;
      }
    }
  }

  reactToFinale(): void {
    this.pose = "cheer";
    this.poseTimer = 5.5;
    this.speechText = "ว้าว!! ชุดใหญ่ 🎆";
    this.speechTimer = 3.4;
    this.jumpVy = -145;
    this.spawnSplash(this.x, this.baseY + 24 * this.scale, 46);
  }

  reactToHeart(): void {
    this.pose = "heart";
    this.poseTimer = 4.0;
    this.speechText = "น่ารักจัง 💙";
    this.speechTimer = 2.8;
    this.spawnBurstBubbles(4, true);
  }

  handleTap(px: number, py: number): boolean {
    const currentY = this.baseY + this.jumpY;
    const hitRadius = 46 * this.scale;
    if (Math.hypot(px - this.x, py - currentY) > hitRadius) {
      return false;
    }

    this.jumpVy = -195;
    this.pose = "jump";
    this.poseTimer = 1.6;
    this.speechText = CUTE_LINES[this.lineIndex % CUTE_LINES.length];
    this.lineIndex++;
    this.speechTimer = 2.4;

    this.spawnSplash(this.x, this.baseY + 24 * this.scale, 52);
    this.spawnBurstBubbles(6, true);
    return true;
  }

  private spawnSplash(x: number, y: number, maxR: number): void {
    this.splashRings.push({ x, y, r: 8, maxR, age: 0, life: 0.9 });
  }

  private spawnBurstBubbles(count: number, includeHearts: boolean): void {
    for (let i = 0; i < count; i++) {
      this.bubbles.push({
        x: this.x + rand(-24, 24) * this.scale,
        y: this.baseY + this.jumpY - rand(10, 24) * this.scale,
        vx: rand(-18, 18),
        vy: rand(-58, -32),
        r: rand(4, 7.5),
        isHeart: includeHearts && i % 2 === 0,
        age: 0,
        life: rand(1.2, 1.9)
      });
    }
  }

  update(dt: number, _timeSec: number): void {
    // Gentle horizontal cruising along the foreground water
    this.driftTimer -= dt;
    if (this.driftTimer <= 0) {
      this.driftTimer = rand(6.5, 11.5);
      this.targetX = rand(this.width * 0.18, this.width * 0.82);
    }
    this.x += (this.targetX - this.x) * Math.min(1, dt * 0.32);

    // Jump physics
    if (this.jumpY < 0 || this.jumpVy !== 0) {
      this.jumpVy += 480 * dt;
      this.jumpY += this.jumpVy * dt;
      if (this.jumpY >= 0) {
        this.jumpY = 0;
        if (this.jumpVy > 95) {
          this.spawnSplash(this.x, this.baseY + 24 * this.scale, 38);
        }
        this.jumpVy = 0;
      }
    }

    // Pose & speech timers
    if (this.poseTimer > 0) {
      this.poseTimer -= dt;
      if (this.poseTimer <= 0) {
        this.pose = "idle";
      }
    }
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
    }

    // Subtle natural blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = rand(2.8, 5.2);
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.14;
      }
    }

    // Update bubbles & mini hearts
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.age += dt;
      if (b.age >= b.life) {
        this.bubbles.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy *= 0.985;
    }

    // Update splash rings
    for (let i = this.splashRings.length - 1; i >= 0; i--) {
      const sr = this.splashRings[i];
      sr.age += dt;
      if (sr.age >= sr.life) {
        this.splashRings.splice(i, 1);
        continue;
      }
      sr.r = 8 + (sr.age / sr.life) * (sr.maxR - 8);
    }
  }

  draw(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const bob = Math.sin(timeSec * 2.4) * 3.8;
    const drawY = this.baseY + bob + this.jumpY;
    const waterLineY = this.baseY + 24 * this.scale;
    const s = this.scale;

    ctx.save();

    // 1. Soft water reflection & gentle ripples beneath the shark
    const shadowScale = clamp(1 + this.jumpY / 160, 0.55, 1.0);
    ctx.fillStyle = "rgba(130, 198, 255, 0.16)";
    ctx.beginPath();
    ctx.ellipse(this.x, waterLineY, 26 * s * shadowScale, 6.5 * s * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ambient idle ripple ring
    const rippleT = (timeSec * 0.45) % 1;
    ctx.strokeStyle = `rgba(176, 224, 255, ${((1 - rippleT) * 0.30).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(
      this.x,
      waterLineY,
      (22 + rippleT * 24) * s,
      (5 + rippleT * 6) * s,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Active splash rings
    for (const sr of this.splashRings) {
      const a = (1 - sr.age / sr.life) * 0.62;
      ctx.strokeStyle = `rgba(210, 240, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(sr.x, sr.y, sr.r * s, sr.r * 0.25 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Cute Shark Buddy
    drawCuteShark(ctx, this.x, drawY, s, this.pose, timeSec, {
      lookX: this.lookX,
      lookY: this.lookY,
      blink: this.isBlinking
    });

    // 3. Rising bubbles & mini hearts
    for (const b of this.bubbles) {
      const a = 1 - b.age / b.life;
      ctx.save();
      ctx.globalAlpha = a;
      if (b.isHeart) {
        ctx.font = `${Math.round(b.r * 2.1)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("💙", b.x, b.y);
      } else {
        ctx.strokeStyle = "rgba(210, 242, 255, 0.9)";
        ctx.fillStyle = "rgba(150, 216, 255, 0.25)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Frosted mini speech bubble when excited / tapped
    if (this.speechTimer > 0 && this.speechText) {
      const fadeIn = clamp((3.4 - this.speechTimer) * 4, 0, 1);
      const fadeOut = clamp(this.speechTimer / 0.45, 0, 1);
      const alpha = Math.min(fadeIn, fadeOut);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '500 12.5px "Sarabun", "Noto Sans Thai", sans-serif';
      const tw = ctx.measureText(this.speechText).width;
      const bw = tw + 20;
      const bh = 26;
      const bx = clamp(this.x - bw / 2, 12, this.width - bw - 12);
      const by = drawY - 58 * s - bh * 0.5;

      ctx.fillStyle = "rgba(10, 22, 40, 0.72)";
      ctx.strokeStyle = "rgba(164, 216, 255, 0.52)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#eef6ff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.speechText, bx + bw / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }
}
