export type SharkPose = "fin" | "idle" | "happy" | "heart" | "cheer" | "jump";

export interface DrawSharkOptions {
  lookX?: number;
  lookY?: number;
  blink?: boolean;
  /** 0 = fully submerged, 1 = fully emerged above waterline */
  emerge?: number;
}

const OUTLINE = "#3b2420";
const SHARK_BACK = "#adc4e2";
const SHARK_SHADE = "#97b2d6";
const SHARK_BELLY = "#f9fafd";
const MOUTH_BG = "#cf5c6e";
const MOUTH_TONGUE = "#ff99ac";
const SEAL_CREAM = "#eeebe2";
const SEAL_SPOT = "#dbd5c6";
const SPLASH_BLUE = "#8ec8f6";

function drawMiniHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.72);
  ctx.bezierCurveTo(-size * 1.18, size * 0.05, -size * 1.12, -size * 0.90, 0, -size * 0.34);
  ctx.bezierCurveTo(size * 1.12, -size * 0.90, size * 1.18, size * 0.05, 0, size * 0.72);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Clean, spacious rounded shark mouth with short neat white zigzag teeth
 * lining ONLY the upper arch and lower rim (leaving ~60% clean dark interior).
 */
function drawSharkMouth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  toothCount = 4
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const traceMouth = () => {
    ctx.beginPath();
    ctx.moveTo(-rx, ry * 0.08);
    ctx.bezierCurveTo(-rx, -ry * 1.05, rx, -ry * 1.05, rx, ry * 0.08);
    ctx.bezierCurveTo(rx, ry * 1.0, -rx, ry * 1.0, -rx, ry * 0.08);
    ctx.closePath();
  };

  // 1. Clean warm rosy-coral mouth interior (friendly & readable on mobile)
  traceMouth();
  ctx.fillStyle = MOUTH_BG;
  ctx.fill();

  // 2. Draw soft pink tongue + crisp short white zigzag teeth inside mouth clip
  ctx.save();
  traceMouth();
  ctx.clip();

  // Soft rounded pink tongue at bottom of mouth
  ctx.fillStyle = MOUTH_TONGUE;
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.62, rx * 0.72, ry * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  const span = rx * 1.66;
  const startX = -span * 0.5;
  const step = span / toothCount;
  const upperTipY = -ry * 0.42;
  const upperBaseY = -ry * 0.98;

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(startX - 4, -ry * 1.15);
  ctx.lineTo(startX - 1, upperBaseY);
  for (let i = 0; i < toothCount; i++) {
    const x0 = startX + i * step;
    const midX = x0 + step * 0.5;
    const tipDrop = i === 0 || i === toothCount - 1 ? 0.09 * ry : 0;
    ctx.lineTo(midX, upperTipY + tipDrop);
    ctx.lineTo(x0 + step, upperBaseY + (i < toothCount - 1 ? 0.16 * ry : 0));
  }
  ctx.lineTo(startX + span + 4, -ry * 1.15);
  ctx.closePath();
  ctx.fill();

  // Lower short neat teeth
  const lowerTipY = ry * 0.48;
  const lowerBaseY = ry * 0.96;
  ctx.beginPath();
  ctx.moveTo(startX - 4, ry * 1.15);
  ctx.lineTo(startX - 1, lowerBaseY);
  for (let i = 0; i < toothCount; i++) {
    const x0 = startX + i * step;
    const midX = x0 + step * 0.5;
    const tipLift = i === 0 || i === toothCount - 1 ? 0.08 * ry : 0;
    ctx.lineTo(midX, lowerTipY - tipLift);
    ctx.lineTo(x0 + step, lowerBaseY - (i < toothCount - 1 ? 0.14 * ry : 0));
  }
  ctx.lineTo(startX + span + 4, ry * 1.15);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // 3. Soft espresso outer mouth rim
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.9;
  traceMouth();
  ctx.stroke();

  ctx.restore();
}

/** Tiny hand-drawn gill dashes (`=`). */
function drawGills(ctx: CanvasRenderingContext2D, x: number, y: number, flip = 1): void {
  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 4.4 * flip, y - 0.9);
  ctx.moveTo(x + 0.4 * flip, y + 3.1);
  ctx.lineTo(x + 4.6 * flip, y + 2.2);
  ctx.stroke();
  ctx.restore();
}

/** Crisp pastel-blue & white comic splash crest (`ざぱぁ`) right at the waterline. */
function drawSplashWave(ctx: CanvasRenderingContext2D, yLine: number, timeSec: number, intensity = 1): void {
  const wave = Math.sin(timeSec * 9.5) * 1.5;
  ctx.save();
  ctx.translate(0, yLine);
  ctx.scale(0.88 + intensity * 0.12, 0.72 + intensity * 0.28);

  // Outer sky-blue jagged splash crown
  ctx.fillStyle = SPLASH_BLUE;
  ctx.beginPath();
  ctx.moveTo(-40, 2);
  ctx.quadraticCurveTo(-36, -16 - wave, -27, -6);
  ctx.quadraticCurveTo(-22, -22 + wave, -14, -7);
  ctx.quadraticCurveTo(-7, -14, -1, -3);
  ctx.quadraticCurveTo(6, -14, 14, -7);
  ctx.quadraticCurveTo(22, -22 - wave, 27, -6);
  ctx.quadraticCurveTo(36, -16 + wave, 40, 2);
  ctx.quadraticCurveTo(24, 9, 0, 10);
  ctx.quadraticCurveTo(-24, 9, -40, 2);
  ctx.closePath();
  ctx.fill();

  // Soft white inner foam crest
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.beginPath();
  ctx.moveTo(-32, 1);
  ctx.quadraticCurveTo(-26, -11 - wave * 0.6, -19, -2);
  ctx.quadraticCurveTo(-13, -12 + wave * 0.6, -6, 0);
  ctx.quadraticCurveTo(0, -6, 6, 0);
  ctx.quadraticCurveTo(13, -12 - wave * 0.6, 19, -2);
  ctx.quadraticCurveTo(26, -11 + wave * 0.6, 32, 1);
  ctx.quadraticCurveTo(0, 6, -32, 1);
  ctx.closePath();
  ctx.fill();

  // Flying droplets on both sides
  const drops: Array<[number, number, number]> = [
    [-34, -20, 2.2],
    [-26, -27, 1.7],
    [26, -26, 1.8],
    [35, -19, 2.3],
    [-16, -18, 1.4],
    [16, -19, 1.5]
  ];
  ctx.fillStyle = SPLASH_BLUE;
  for (const [dx, dy, r] of drops) {
    ctx.beginPath();
    ctx.arc(dx, dy - Math.abs(wave) * 0.8, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(-34, -20.5 - Math.abs(wave) * 0.8, 1.0, 0, Math.PI * 2);
  ctx.arc(35, -19.5 - Math.abs(wave) * 0.8, 1.0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Upright chubby cream baby seal matching the original sticker proportions. */
function drawBabySeal(ctx: CanvasRenderingContext2D, x: number, y: number, timeSec: number): void {
  const squish = Math.sin(timeSec * 4.8) * 0.025;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.08);
  ctx.scale(1 + squish, 1 - squish);

  // Plump upright body with two cute stubby rounded feet at bottom
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.bezierCurveTo(14.5, -18, 19.5, -6, 18.5, 9);
  ctx.bezierCurveTo(17.5, 19, 10, 22, 5.5, 19.5);
  ctx.quadraticCurveTo(3.5, 18, 2.0, 18);
  ctx.quadraticCurveTo(0.2, 22, -6.5, 20.5);
  ctx.bezierCurveTo(-13.5, 19, -15.5, 7, -14.5, -6);
  ctx.bezierCurveTo(-13.5, -14, -8, -18, 0, -18);
  ctx.closePath();
  ctx.fillStyle = SEAL_CREAM;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Soft beige speckles along right back
  ctx.fillStyle = SEAL_SPOT;
  ctx.beginPath();
  ctx.ellipse(10.5, -1.5, 2.0, 1.5, 0.25, 0, Math.PI * 2);
  ctx.ellipse(12.2, 5.0, 1.7, 1.3, 0.1, 0, Math.PI * 2);
  ctx.ellipse(7.8, 11.2, 2.1, 1.4, 0, 0, Math.PI * 2);
  ctx.ellipse(1.5, 11.8, 1.4, 1.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cute tiny dark eyes + happy rounded muzzle
  ctx.fillStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(-4.2, -7.2, 1.45, 0, Math.PI * 2);
  ctx.arc(4.8, -6.2, 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Little nose & cheerful smiling curve
  ctx.beginPath();
  ctx.arc(0.4, -4.6, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0.4, -3.5);
  ctx.lineTo(0.2, -0.5);
  ctx.moveTo(-2.6, -1.4);
  ctx.quadraticCurveTo(0.3, 1.5, 3.0, -1.8);
  ctx.stroke();

  // Tiny twin cheek dashes (`=`) on both cheeks
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(-8.8, -5.0);
  ctx.lineTo(-11.2, -6.0);
  ctx.moveTo(-8.4, -2.6);
  ctx.lineTo(-10.8, -3.3);
  ctx.moveTo(8.8, -2.4);
  ctx.lineTo(11.3, -2.0);
  ctx.moveTo(8.4, 0.0);
  ctx.lineTo(10.8, 0.5);
  ctx.stroke();

  // Tiny seal paw resting sweetly forward
  ctx.beginPath();
  ctx.moveTo(-12.5, 3.5);
  ctx.quadraticCurveTo(-7.2, 2.0, -6.8, 6.2);
  ctx.quadraticCurveTo(-9.5, 9.2, -13.0, 7.6);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}

/**
 * Original-inspired cute Japanese chubby pastel-blue shark & baby seal renderer.
 * - Clean wide-open dark-cocoa mouth with short neat white zigzag teeth
 * - Genuine waterline clipping + sky-blue frothy splash crest for pop-up emerge
 * - Accurate sitting shark hugging baby cream seal pose (`heart`)
 */
export function drawCuteShark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  pose: SharkPose,
  timeSec: number,
  opts?: DrawSharkOptions
): void {
  const lookX = Math.max(-1.8, Math.min(1.8, opts?.lookX ?? 0));
  const lookY = Math.max(-1.4, Math.min(1.4, opts?.lookY ?? 0));
  const blink = Boolean(opts?.blink);
  const emerge = Math.max(0, Math.min(1, opts?.emerge ?? 1));
  const wave = Math.sin(timeSec * 8.5);
  const waterY = 20;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // --------------------------------------------------------------------------
  // POSE: "fin" — Crisp pastel dorsal fin slicing through bright blue ripples
  // --------------------------------------------------------------------------
  if (pose === "fin") {
    const tilt = Math.sin(timeSec * 3.0) * 0.08;
    const ripple = (timeSec * 0.85) % 1;

    // Expanding outer ripple ring
    ctx.strokeStyle = `rgba(154, 212, 250, ${((1 - ripple) * 0.65).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, waterY, 15 + ripple * 16, 4.5 + ripple * 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Bright sky-blue puddle base around dorsal fin (just like original fin sticker!)
    ctx.fillStyle = "rgba(138, 202, 248, 0.82)";
    ctx.beginPath();
    ctx.ellipse(0, waterY, 16.5, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Little white foam flecks trailing the fin
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.beginPath();
    ctx.ellipse(-8, waterY + 1.5, 4.2, 1.5, -0.1, 0, Math.PI * 2);
    ctx.ellipse(9, waterY - 1.2, 3.2, 1.2, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Cute curved pastel dorsal fin
    ctx.save();
    ctx.translate(0, waterY + 1);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(-5, -18, 5, -22);
    ctx.quadraticCurveTo(9, -11, 10, 0);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Soft glossy highlight along front curve
    ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-5.5, -4);
    ctx.quadraticCurveTo(-1.5, -14, 2.5, -18);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSE: "heart" — Sitting shark hugging & gently nomming baby cream seal ❤️
  // --------------------------------------------------------------------------
  if (pose === "heart") {
    const bob = Math.sin(timeSec * 4.2) * 1.3;
    const sinkY = (1 - emerge) * 34;
    ctx.save();

    // Clip cleanly along waterline while rising/submerging
    if (emerge < 0.99) {
      ctx.beginPath();
      ctx.rect(-70, -85, 140, waterY + 88);
      ctx.clip();
    }

    ctx.translate(-3, bob + sinkY);

    // Floating coral-pink heart right above shark & seal
    const beat = 1 + Math.sin(timeSec * 6.0) * 0.09;
    const hGlow = ctx.createRadialGradient(8, -36, 1, 8, -36, 16);
    hGlow.addColorStop(0, "rgba(255, 104, 139, 0.42)");
    hGlow.addColorStop(1, "rgba(255, 104, 139, 0)");
    ctx.fillStyle = hGlow;
    ctx.beginPath();
    ctx.arc(8, -36, 16, 0, Math.PI * 2);
    ctx.fill();
    drawMiniHeart(ctx, 8, -36, 7.2 * beat, "#ff688b");

    // Small dorsal fin sticking out lower-left
    ctx.beginPath();
    ctx.moveTo(-18, 7);
    ctx.quadraticCurveTo(-29, 0, -28, 13);
    ctx.quadraticCurveTo(-23, 19, -17, 17);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Shark right stubby foot behind seal
    ctx.beginPath();
    ctx.ellipse(13, 21, 10, 7.5, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = SHARK_BELLY;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.fillStyle = SHARK_BACK;
    ctx.beginPath();
    ctx.ellipse(16, 20, 5.5, 6.2, 0.1, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();

    // Main sitting shark body (blue back + smooth rounded white front/feet)
    ctx.beginPath();
    ctx.moveTo(-1, -26);
    ctx.bezierCurveTo(15, -26, 20, -10, 20, 8);
    ctx.bezierCurveTo(20, 22, 10, 29, -3, 28);
    ctx.bezierCurveTo(-15, 27, -22, 18, -22, 5);
    ctx.bezierCurveTo(-22, -13, -15, -26, -1, -26);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();

    // Clean seamless white belly / face wrap
    ctx.beginPath();
    ctx.moveTo(-1, -24.5);
    ctx.bezierCurveTo(12, -24.5, 17, -10, 17, 7);
    ctx.bezierCurveTo(17, 19, 8, 26.5, -3, 26);
    ctx.bezierCurveTo(-12, 25.5, -16, 19, -15, 12);
    ctx.bezierCurveTo(-12, 11, -13, -10, -12, -16);
    ctx.bezierCurveTo(-10, -22, -6, -24.5, -1, -24.5);
    ctx.closePath();
    ctx.fillStyle = SHARK_BELLY;
    ctx.fill();

    // Crisp espresso body outline
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-1, -26);
    ctx.bezierCurveTo(15, -26, 20, -10, 20, 8);
    ctx.bezierCurveTo(20, 22, 10, 29, -3, 28);
    ctx.bezierCurveTo(-15, 27, -22, 18, -22, 5);
    ctx.bezierCurveTo(-22, -13, -15, -26, -1, -26);
    ctx.closePath();
    ctx.stroke();

    // Clean spacious tall open mouth with neat short zigzag teeth
    drawSharkMouth(ctx, -1.5, -4.5, 11.2, 13.8, 4);

    // One crisp eye dot on left blue cheek + two tiny nostril dots on white forehead
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-15.5, -9.0, 2.2, 0, Math.PI * 2);
    ctx.arc(-3.2, -20.5, 1.05, 0, Math.PI * 2);
    ctx.arc(3.0, -20.0, 1.05, 0, Math.PI * 2);
    ctx.fill();

    // Cute gill dashes (`=`) on left side
    drawGills(ctx, -18.5, 2.5, 1);

    // Adorable cream baby seal being hugged right next to shark's open mouth!
    drawBabySeal(ctx, 20.5, 0.5, timeSec);

    // Shark's cute blue flipper hugging affectionately across the seal's belly
    ctx.beginPath();
    ctx.moveTo(-8, 8.5);
    ctx.quadraticCurveTo(4, 6.2, 14, 10.5);
    ctx.quadraticCurveTo(16, 15.0, 11, 16.5);
    ctx.quadraticCurveTo(1, 16.8, -8, 12.2);
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    ctx.restore();

    if (emerge < 0.96 && emerge > 0.08) {
      drawSplashWave(ctx, waterY, timeSec, Math.sin(emerge * Math.PI));
    }

    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSES: "idle" | "happy" | "jump" | "cheer" — Waterline Pop-Up (`ざぱぁ`)
  // --------------------------------------------------------------------------
  const raised = pose === "jump" || pose === "happy" || pose === "cheer";
  const sinkY = (1 - emerge) * 38;

  ctx.save();
  // Clip lower body cleanly below waterline so shark truly emerges from the sea!
  if (pose === "happy" || pose === "jump" || emerge < 0.99) {
    ctx.beginPath();
    ctx.rect(-70, -85, 140, waterY + 86);
    ctx.clip();
  }

  ctx.translate(0, sinkY);

  // 1. Back dorsal fin peeking right
  ctx.beginPath();
  ctx.moveTo(14, -10);
  ctx.quadraticCurveTo(28, -22, 29, -8);
  ctx.quadraticCurveTo(26, 2, 18, 7);
  ctx.closePath();
  ctx.fillStyle = SHARK_SHADE;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // 2. Side flippers (raised high `\ ( O ) /` for joyful pop-up & cheer)
  if (raised) {
    const flap = pose === "cheer" ? wave * 0.16 : Math.sin(timeSec * 6.0) * 0.08;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 19, 1);
      ctx.rotate(side * (0.72 - flap));
      ctx.beginPath();
      ctx.ellipse(side * 9.5, -1, 10.5, 5.6, side * -0.08, 0, Math.PI * 2);
      ctx.fillStyle = SHARK_BACK;
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Chubby rounded pastel blue-grey shark body
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.bezierCurveTo(17, -30, 24, -11, 23, 12);
  ctx.bezierCurveTo(23, 25, 13, 28, 0, 26);
  ctx.bezierCurveTo(-13, 28, -23, 25, -23, 12);
  ctx.bezierCurveTo(-24, -11, -17, -30, 0, -30);
  ctx.closePath();
  ctx.fillStyle = SHARK_BACK;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // 4. Clean warm-white belly & lower face oval
  ctx.beginPath();
  ctx.moveTo(-16, 23);
  ctx.bezierCurveTo(-18, -5, -12, -23, 0, -24);
  ctx.bezierCurveTo(12, -23, 18, -5, 16, 23);
  ctx.quadraticCurveTo(0, 27, -16, 23);
  ctx.closePath();
  ctx.fillStyle = SHARK_BELLY;
  ctx.fill();

  // 5. Idle flippers tucked gently at sides
  if (!raised) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 20, 7);
      ctx.rotate(side * 0.45 + side * Math.sin(timeSec * 2.8) * 0.06);
      ctx.beginPath();
      ctx.ellipse(side * 4, 2, 8.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = SHARK_BACK;
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 6. Glowing pink concert glowsticks for "cheer"
  if (pose === "cheer") {
    for (const side of [-1, 1]) {
      const gx = side * 29;
      const gy = -15 + (side === 1 ? wave * 2.5 : -wave * 2.5);
      const ang = side * (0.28 + wave * 0.14);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(ang);

      const aura = ctx.createRadialGradient(0, -6, 1, 0, -6, 18);
      aura.addColorStop(0, "rgba(255, 126, 182, 0.72)");
      aura.addColorStop(1, "rgba(255, 126, 182, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -6, 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ff6ea8";
      ctx.strokeStyle = "#fff0f6";
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.roundRect(-2.4, -14, 4.8, 17, 2.4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Tiny snout nostrils (`..`) + tiny dot eyes
  ctx.fillStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(-2.6 + lookX * 0.35, -22 + lookY * 0.3, 1.05, 0, Math.PI * 2);
  ctx.arc(2.6 + lookX * 0.35, -22 + lookY * 0.3, 1.05, 0, Math.PI * 2);
  ctx.fill();

  const ey = -14.5 + lookY * 0.5;
  if (blink) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-16.0, ey);
    ctx.lineTo(-11.0, ey);
    ctx.moveTo(11.0, ey);
    ctx.lineTo(16.0, ey);
    ctx.stroke();
  } else {
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-13.8 + lookX * 0.5, ey, 2.1, 0, Math.PI * 2);
    ctx.arc(13.8 + lookX * 0.5, ey, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 8. Clean wide-open mouth with neat short white zigzag teeth!
  const mouthRy = pose === "jump" || pose === "cheer" ? 13.8 : pose === "happy" ? 12.6 : 11.2;
  drawSharkMouth(ctx, 0, -2.0, 11.4, mouthRy, 4);

  // 9. Cute gill dashes on left cheek
  drawGills(ctx, -20.5, 5.5, 1);

  ctx.restore();

  // 10. Crisp frothy splash wave masking waterline on pop-up / jump
  if (pose === "jump" || pose === "happy" || (emerge > 0.08 && emerge < 0.96)) {
    drawSplashWave(ctx, waterY, timeSec, pose === "jump" ? 1.05 : 0.85);
  }

  ctx.restore();
}
