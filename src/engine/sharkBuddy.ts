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
  "ง่ำๆ 🦭",
  "ซ่าาา! 🌊",
  "สวยจังเลย 🎆",
  "ฉลามชอบพลุ 💙",
  "งับๆ ❤️"
];

/**
 * Interactive Cute Japanese-Style Shark Buddy bobbing in the foreground water.
 * - Cruises calmly as a dorsal fin poking above ripples ("fin")
 * - Pops out with a splash crest when fireworks launch or when tapped!
 * - Waves pink glowsticks during Grand Finale ("cheer")
 * - Hugs/noms its chubby cream baby seal buddy on heart moments ("heart")
 */
export class SharkBuddyEngine {
  private width = 1280;

  private x = 280;
  private baseY = 580;
  private targetX = 280;
  private driftTimer = 4;

  private jumpY = 0;
  private jumpVy = 0;
  private pose: SharkPose = "fin";
  private poseTimer = 0;
  private emergeT = 0;
  private nextAutoPopTimer = 6.5;
  private tapToggle = false;

  private lookX = 0;
  private lookY = 0;
  private blinkTimer = 3.2;
  private isBlinking = false;

  private speechText = "";
  private speechTimer = 0;
  private lineIndex = 0;

  private bubbles: Bubble[] = [];
  private splashRings: SplashRing[] = [];
  private scale = 1.08;

  init(width: number, height: number, horizonY: number): void {
    this.width = width;

    const isMobile = width < 640;
    this.scale = isMobile ? 0.90 : 1.12;

    // Position gracefully in foreground water well above the slim single-row bottom dock
    const waterSpace = height - horizonY;
    const dockSafeBottom = height - (isMobile ? 104 : 104);
    this.baseY = clamp(horizonY + waterSpace * 0.40, horizonY + 34, dockSafeBottom);
    this.x = clamp(this.x, width * 0.16, width * 0.84) || width * 0.24;
    if (this.x <= 10 || !Number.isFinite(this.x)) this.x = width * 0.24;
    this.targetX = clamp(width * 0.24, width * 0.16, width * 0.84);
  }

  reactToFirework(fx: number, fy: number): void {
    const dx = fx - this.x;
    const dy = fy - this.baseY;
    this.lookX = clamp(dx / 180, -2.0, 2.0);
    this.lookY = clamp(dy / 180, -1.6, 1.6);

    if (this.pose === "fin" || this.pose === "idle") {
      const wasSubmerged = this.pose === "fin";
      this.pose = "happy";
      this.poseTimer = wasSubmerged ? 3.2 : 2.1;
      if (this.jumpY >= -1) {
        this.jumpVy = wasSubmerged ? -165 : -95;
      }
      if (wasSubmerged) {
        this.spawnSplash(this.x, this.baseY + 22 * this.scale, 48);
        this.spawnBurstBubbles(4, false);
      }
    }
  }

  reactToFinale(): void {
    this.pose = "cheer";
    this.poseTimer = 5.8;
    this.speechText = "ว้าว!! ชุดใหญ่ 🎆";
    this.speechTimer = 3.4;
    this.jumpVy = -165;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 54);
    this.spawnBurstBubbles(5, false);
  }

  reactToHeart(): void {
    this.pose = "heart";
    this.poseTimer = 4.6;
    this.speechText = "ง่ำๆ น้องแมวน้ำ 🦭";
    this.speechTimer = 3.0;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 44);
    this.spawnBurstBubbles(5, true);
  }

  handleTap(px: number, py: number): boolean {
    const currentY = this.baseY + this.jumpY;
    const hitRadius = (this.pose === "fin" ? 42 : 50) * this.scale;
    if (Math.hypot(px - this.x, py - currentY) > hitRadius) {
      return false;
    }

    if (this.pose === "fin") {
      // Splash pop-up right out of the water!
      this.pose = "jump";
      this.poseTimer = 2.6;
      this.jumpVy = -205;
      this.speechText = "ซ่าาา! 🌊";
      this.speechTimer = 2.2;
      this.spawnSplash(this.x, this.baseY + 22 * this.scale, 56);
      this.spawnBurstBubbles(6, false);
      return true;
    }

    // Alternate between joyful jump and cuddling/nomming the baby seal!
    this.tapToggle = !this.tapToggle;
    if (this.tapToggle) {
      this.pose = "heart";
      this.poseTimer = 3.8;
      this.speechText = "ง่ำๆ 🦭";
      this.jumpVy = -115;
      this.spawnBurstBubbles(6, true);
    } else {
      this.pose = "jump";
      this.poseTimer = 2.1;
      this.jumpVy = -200;
      this.speechText = CUTE_LINES[this.lineIndex % CUTE_LINES.length];
      this.lineIndex++;
      this.spawnBurstBubbles(5, false);
    }
    this.speechTimer = 2.5;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 52);
    return true;
  }

  private spawnSplash(x: number, y: number, maxR: number): void {
    this.splashRings.push({ x, y, r: 8, maxR, age: 0, life: 0.92 });
  }

  private spawnBurstBubbles(count: number, includeHearts: boolean): void {
    for (let i = 0; i < count; i++) {
      this.bubbles.push({
        x: this.x + rand(-26, 26) * this.scale,
        y: this.baseY + this.jumpY - rand(10, 26) * this.scale,
        vx: rand(-20, 20),
        vy: rand(-62, -34),
        r: rand(3.8, 7.2),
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
      this.driftTimer = rand(6.0, 10.5);
      this.targetX = rand(this.width * 0.18, this.width * 0.82);
    }
    const speedFactor = this.pose === "fin" ? 0.42 : 0.24;
    this.x += (this.targetX - this.x) * Math.min(1, dt * speedFactor);

    // Jump physics
    if (this.jumpY < 0 || this.jumpVy !== 0) {
      this.jumpVy += 490 * dt;
      this.jumpY += this.jumpVy * dt;
      if (this.jumpY >= 0) {
        this.jumpY = 0;
        if (this.jumpVy > 95) {
          this.spawnSplash(this.x, this.baseY + 22 * this.scale, 40);
        }
        this.jumpVy = 0;
      }
    }

    // Pose timers & smooth waterline emerge spring (`0` submerged → `1` emerged)
    if (this.pose === "fin") {
      this.emergeT += (0 - this.emergeT) * Math.min(1, dt * 6.5);
      this.nextAutoPopTimer -= dt;
      if (this.nextAutoPopTimer <= 0) {
        this.nextAutoPopTimer = rand(6.0, 9.0);
        this.pose = "happy";
        this.poseTimer = 2.9;
        this.jumpVy = -145;
        this.spawnSplash(this.x, this.baseY + 22 * this.scale, 50);
        this.spawnBurstBubbles(4, false);
      }
    } else {
      this.emergeT += (1 - this.emergeT) * Math.min(1, dt * 11.5);
      if (this.poseTimer > 0) {
        this.poseTimer -= dt;
        if (this.poseTimer <= 0) {
          this.pose = "fin";
          this.nextAutoPopTimer = rand(6.0, 9.0);
          this.spawnSplash(this.x, this.baseY + 22 * this.scale, 36);
        }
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
    const bob = Math.sin(timeSec * 2.6) * 3.4;
    const drawY = this.baseY + bob + this.jumpY;
    const waterLineY = this.baseY + 22 * this.scale;
    const s = this.scale;

    ctx.save();

    // 1. Soft water reflection & gentle ripples beneath the shark
    const shadowScale = clamp(1 + this.jumpY / 160, 0.55, 1.0);
    ctx.fillStyle = "rgba(130, 198, 255, 0.16)";
    ctx.beginPath();
    ctx.ellipse(this.x, waterLineY, 26 * s * shadowScale, 6.5 * s * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Active splash rings
    for (const sr of this.splashRings) {
      const a = (1 - sr.age / sr.life) * 0.65;
      ctx.strokeStyle = `rgba(216, 244, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.ellipse(sr.x, sr.y, sr.r * s, sr.r * 0.26 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Cute Shark (or gliding dorsal fin / shark + baby seal hug)
    drawCuteShark(ctx, this.x, drawY, s, this.pose, timeSec, {
      lookX: this.lookX,
      lookY: this.lookY,
      blink: this.isBlinking,
      emerge: this.emergeT
    });

    // 3. Rising bubbles & mini hearts
    for (const b of this.bubbles) {
      const a = 1 - b.age / b.life;
      ctx.save();
      ctx.globalAlpha = a;
      if (b.isHeart) {
        ctx.font = `${Math.round(b.r * 2.1)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("💗", b.x, b.y);
      } else {
        ctx.strokeStyle = "rgba(216, 244, 255, 0.9)";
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
      const by = drawY - 62 * s - bh * 0.5;

      ctx.fillStyle = "rgba(14, 24, 42, 0.74)";
      ctx.strokeStyle = "rgba(182, 218, 255, 0.56)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f2f7ff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.speechText, bx + bw / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }
}
