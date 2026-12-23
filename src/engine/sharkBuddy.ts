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

const COLD_SCENES = new Set(["iceland", "fuji"]);

/**
 * Interactive Cute Japanese-Style Shark Buddy with event-driven & scene-aware poses:
 * - Cruises calmly as a dorsal fin poking above ripples ("fin")
 * - Pops up with splash wave on fireworks ("happy"/"jump") or wakes startled from "sleep"
 * - Waves pink glowsticks during Grand Finale ("cheer") & begs for more after ("more")
 * - Hugs/noms baby seal on hearts ("heart"), tosses seal ("toss"), rolls belly-up ("belly")
 * - Dances with music notes when music plays ("music")
 * - Sips green tea when calm ("chill"), wears polka-dot blanket in Iceland/Fuji ("cozy")
 * - Falls asleep belly-up after long quiet periods ("sleep")
 * - Snaps photo with flash ("photo"), waves pink handkerchief for friends ("wave"), wishes on lanterns ("wish")
 * - Peeks curiously above waterline during countdowns ("peek")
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
  private quietTimer = 0;
  private tapIndex = 0;

  private isColdScene = false;
  private musicPlaying = false;
  private waveIsSad = false;
  private photoFlash = 0;

  private lookX = 0;
  private lookY = 0;
  private blinkTimer = 3.2;
  private isBlinking = false;

  private speechText = "";
  private speechTimer = 0;

  private bubbles: Bubble[] = [];
  private splashRings: SplashRing[] = [];
  private scale = 1.08;

  init(width: number, height: number, horizonY: number): void {
    this.width = width;
    const isMobile = width < 640;
    this.scale = isMobile ? 0.90 : 1.12;

    const waterSpace = height - horizonY;
    const dockSafeBottom = height - 104;
    this.baseY = clamp(horizonY + waterSpace * 0.40, horizonY + 34, dockSafeBottom);
    this.x = clamp(this.x, width * 0.16, width * 0.84) || width * 0.24;
    if (this.x <= 10 || !Number.isFinite(this.x)) this.x = width * 0.24;
    this.targetX = clamp(width * 0.24, width * 0.16, width * 0.84);
  }

  setScene(destId: string): void {
    const nextCold = COLD_SCENES.has(destId);
    const changedToCold = nextCold && !this.isColdScene;
    this.isColdScene = nextCold;
    if (changedToCold && !this.musicPlaying) {
      this.pose = "cozy";
      this.poseTimer = 5.0;
      this.speechText = "หนาวจัง แต่อุ่นใจ 🧣";
      this.speechTimer = 3.0;
      this.emergeT = 1;
    }
  }

  setMusicPlaying(playing: boolean): void {
    const wasPlaying = this.musicPlaying;
    this.musicPlaying = playing;
    if (playing && !wasPlaying) {
      this.quietTimer = 0;
      this.pose = "music";
      this.poseTimer = 0; // stays in music mode until paused or interrupted
      this.speechText = "โยกๆ ตามเพลง ♪";
      this.speechTimer = 2.6;
      this.spawnSplash(this.x, this.baseY + 22 * this.scale, 46);
    } else if (!playing && this.pose === "music") {
      this.pose = "fin";
      this.nextAutoPopTimer = 6.5;
    }
  }

  reactToFirework(fx: number, fy: number): void {
    this.quietTimer = 0;
    const dx = fx - this.x;
    const dy = fy - this.baseY;
    this.lookX = clamp(dx / 180, -1.8, 1.8);
    this.lookY = clamp(dy / 180, -1.4, 1.4);

    if (this.pose === "sleep") {
      this.pose = "jump";
      this.poseTimer = 2.4;
      this.jumpVy = -195;
      this.speechText = "เอ๊ะ! พลุ! 🎆";
      this.speechTimer = 2.2;
      this.spawnSplash(this.x, this.baseY + 22 * this.scale, 56);
      this.spawnBurstBubbles(6, false);
      return;
    }

    if (this.pose === "fin" || this.pose === "idle" || this.pose === "chill") {
      const wasSubmerged = this.pose === "fin";
      this.pose = "happy";
      this.poseTimer = wasSubmerged ? 3.1 : 2.1;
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
    this.quietTimer = 0;
    this.pose = "cheer";
    this.poseTimer = 5.6;
    this.speechText = "ว้าว!! ชุดใหญ่ 🎆";
    this.speechTimer = 3.4;
    this.jumpVy = -165;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 54);
    this.spawnBurstBubbles(5, false);
  }

  reactToFinaleComplete(): void {
    this.quietTimer = 0;
    this.pose = "more";
    this.poseTimer = 4.2;
    this.speechText = "เอาอีกๆ! 🎆";
    this.speechTimer = 3.0;
    this.jumpVy = -110;
  }

  reactToHeart(): void {
    this.quietTimer = 0;
    this.pose = "heart";
    this.poseTimer = 4.6;
    this.speechText = "ง่ำๆ น้องแมวน้ำ 🦭";
    this.speechTimer = 3.0;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 44);
    this.spawnBurstBubbles(5, true);
  }

  reactToToss(): void {
    this.quietTimer = 0;
    this.pose = "toss";
    this.poseTimer = 4.2;
    this.speechText = "ฮึบ! โยนน้องแมวน้ำ 🦭♪";
    this.speechTimer = 2.8;
    this.jumpVy = -130;
  }

  reactToLantern(): void {
    this.quietTimer = 0;
    this.pose = "wish";
    this.poseTimer = 3.8;
    this.speechText = "ขอให้สมหวังนะ 🏮";
    this.speechTimer = 2.8;
  }

  reactToPhoto(): void {
    this.quietTimer = 0;
    this.pose = "photo";
    this.poseTimer = 3.2;
    this.photoFlash = 1.0;
    this.speechText = "แชะ! สวยมาก 📸";
    this.speechTimer = 2.6;
  }

  reactToMemberChange(kind: "join" | "leave"): void {
    this.quietTimer = 0;
    this.pose = "wave";
    this.waveIsSad = kind === "leave";
    this.poseTimer = 4.2;
    this.speechText = kind === "join" ? "ยินดีต้อนรับ! 👋" : "ไว้มาดูอีกนะ 🥺";
    this.speechTimer = 3.2;
  }

  reactToCountdown(seconds: number): void {
    this.quietTimer = 0;
    this.pose = "peek";
    this.poseTimer = Math.max(2.5, seconds + 0.3);
    this.speechText = `ลุ้นๆ... ${seconds}.. 👀`;
    this.speechTimer = Math.min(3.5, seconds);
  }

  handleTap(px: number, py: number): boolean {
    const currentY = this.baseY + this.jumpY;
    const hitRadius = (this.pose === "fin" ? 42 : 52) * this.scale;
    if (Math.hypot(px - this.x, py - currentY) > hitRadius) {
      return false;
    }

    this.quietTimer = 0;

    if (this.pose === "fin" || this.pose === "sleep" || this.pose === "peek") {
      this.pose = "jump";
      this.poseTimer = 2.6;
      this.jumpVy = -205;
      this.speechText = "ซ่าาา! 🌊";
      this.speechTimer = 2.2;
      this.spawnSplash(this.x, this.baseY + 22 * this.scale, 56);
      this.spawnBurstBubbles(6, false);
      return true;
    }

    // Cycle playfully through 4 adorable interactive poses
    const cycle: Array<{ pose: SharkPose; text: string; jump: number; hearts: boolean }> = [
      { pose: "heart", text: "ง่ำๆ น้องแมวน้ำ 🦭", jump: -115, hearts: true },
      { pose: "toss", text: "ฮึบ! โยนน้องแมวน้ำ 🦭♪", jump: -140, hearts: false },
      { pose: "belly", text: "สวัสดี~ พุงกลม 🦈", jump: -105, hearts: true },
      { pose: "jump", text: "ซ่าาา! 🌊", jump: -200, hearts: false }
    ];
    const pick = cycle[this.tapIndex % cycle.length];
    this.tapIndex++;

    this.pose = pick.pose;
    this.poseTimer = 3.4;
    this.speechText = pick.text;
    this.speechTimer = 2.6;
    this.jumpVy = pick.jump;
    this.spawnSplash(this.x, this.baseY + 22 * this.scale, 52);
    this.spawnBurstBubbles(5, pick.hearts);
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
    if (this.photoFlash > 0) {
      this.photoFlash = Math.max(0, this.photoFlash - dt * 2.4);
    }

    // Gentle horizontal cruising along the foreground water
    if (this.pose !== "sleep" && this.pose !== "chill" && this.pose !== "cozy") {
      this.driftTimer -= dt;
      if (this.driftTimer <= 0) {
        this.driftTimer = rand(6.0, 10.5);
        this.targetX = rand(this.width * 0.18, this.width * 0.82);
      }
      const speedFactor = this.pose === "fin" ? 0.42 : 0.22;
      this.x += (this.targetX - this.x) * Math.min(1, dt * speedFactor);
    }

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

    // Pose state machine
    if (this.poseTimer > 0) {
      this.poseTimer -= dt;
      this.emergeT += (1 - this.emergeT) * Math.min(1, dt * 11.5);
      if (this.poseTimer <= 0) {
        if (this.musicPlaying) {
          this.pose = "music";
        } else if (this.quietTimer >= 28) {
          this.pose = "sleep";
          this.speechText = "คร่อกฟี้... zZz 😴";
          this.speechTimer = 2.6;
        } else if (this.quietTimer >= 14) {
          this.pose = this.isColdScene ? "cozy" : "chill";
        } else {
          this.pose = "fin";
          this.nextAutoPopTimer = rand(6.0, 9.0);
          this.spawnSplash(this.x, this.baseY + 22 * this.scale, 36);
        }
      }
    } else if (this.musicPlaying) {
      this.pose = "music";
      this.emergeT += (1 - this.emergeT) * Math.min(1, dt * 9.0);
    } else {
      this.quietTimer += dt;
      if (this.pose === "sleep") {
        this.emergeT += (1 - this.emergeT) * Math.min(1, dt * 6.0);
      } else if (this.quietTimer >= 28) {
        this.pose = "sleep";
        this.speechText = "คร่อกฟี้... zZz 😴";
        this.speechTimer = 2.8;
      } else if (this.pose === "chill" || this.pose === "cozy") {
        this.emergeT += (1 - this.emergeT) * Math.min(1, dt * 8.0);
      } else if (this.quietTimer >= 14) {
        this.pose = this.isColdScene ? "cozy" : "chill";
        this.speechText = this.isColdScene ? "หนาวจัง แต่อุ่นใจ 🧣" : "จิบชาดูดาว 🍵";
        this.speechTimer = 2.8;
      } else if (this.pose === "fin") {
        this.emergeT += (0 - this.emergeT) * Math.min(1, dt * 6.5);
        this.nextAutoPopTimer -= dt;
        if (this.nextAutoPopTimer <= 0) {
          this.nextAutoPopTimer = rand(6.0, 9.0);
          if (this.isColdScene && Math.random() < 0.5) {
            this.pose = "cozy";
            this.poseTimer = 3.6;
          } else {
            this.pose = "happy";
            this.poseTimer = 2.9;
            this.jumpVy = -145;
            this.spawnSplash(this.x, this.baseY + 22 * this.scale, 50);
            this.spawnBurstBubbles(4, false);
          }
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

    // 1. Soft water reflection beneath shark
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

    // 2. Cute Shark with current expressive pose
    drawCuteShark(ctx, this.x, drawY, s, this.pose, timeSec, {
      lookX: this.lookX,
      lookY: this.lookY,
      blink: this.isBlinking,
      emerge: this.emergeT,
      sad: this.waveIsSad,
      flash: this.photoFlash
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

    // 4. Frosted mini speech bubble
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
      const by = drawY - (this.pose === "toss" ? 78 : 62) * s - bh * 0.5;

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
