export type SharkPose =
  | "fin"
  | "idle"
  | "happy"
  | "heart"
  | "cheer"
  | "jump"
  | "chill"
  | "sleep"
  | "music"
  | "photo"
  | "wave"
  | "wish"
  | "cozy"
  | "peek"
  | "more"
  | "toss"
  | "belly";

export interface DrawSharkOptions {
  lookX?: number;
  lookY?: number;
  blink?: boolean;
  /** 0 = fully submerged, 1 = fully emerged above waterline */
  emerge?: number;
  /** Show cute tear drops when waving goodbye */
  sad?: boolean;
  /** 0..1 radial white camera flash on photo pose */
  flash?: number;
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

function fillDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function fillOval(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot = 0
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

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

function drawMusicNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  rot = 0
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, size * 0.22);
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.56, size * 0.42, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(size * 0.46, -size * 0.1);
  ctx.lineTo(size * 0.46, -size * 1.65);
  ctx.quadraticCurveTo(size * 1.15, -size * 1.25, size * 0.98, -size * 0.78);
  ctx.stroke();
  ctx.restore();
}

function drawStarSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Clean, spacious rounded shark mouth with rosy-coral interior, soft pink tongue,
 * and short neat white zigzag teeth lining ONLY upper and lower rims.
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

  traceMouth();
  ctx.fillStyle = MOUTH_BG;
  ctx.fill();

  ctx.save();
  traceMouth();
  ctx.clip();

  // Soft rounded pink tongue
  ctx.fillStyle = MOUTH_TONGUE;
  fillOval(ctx, 0, ry * 0.62, rx * 0.72, ry * 0.48);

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
function drawSplashWave(
  ctx: CanvasRenderingContext2D,
  yLine: number,
  timeSec: number,
  intensity = 1
): void {
  const wave = Math.sin(timeSec * 9.5) * 1.5;
  ctx.save();
  ctx.translate(0, yLine);
  ctx.scale(0.88 + intensity * 0.12, 0.72 + intensity * 0.28);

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
    fillDot(ctx, dx, dy - Math.abs(wave) * 0.8, r);
  }
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  fillDot(ctx, -34, -20.5 - Math.abs(wave) * 0.8, 1.0);
  fillDot(ctx, 35, -19.5 - Math.abs(wave) * 0.8, 1.0);

  ctx.restore();
}

/** Upright chubby cream baby seal matching the original sticker proportions. */
function drawBabySeal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  timeSec: number,
  scale = 1,
  rot = -0.08
): void {
  const squish = Math.sin(timeSec * 4.8) * 0.025;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale * (1 + squish), scale * (1 - squish));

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

  ctx.fillStyle = SEAL_SPOT;
  fillOval(ctx, 10.5, -1.5, 2.0, 1.5, 0.25);
  fillOval(ctx, 12.2, 5.0, 1.7, 1.3, 0.1);
  fillOval(ctx, 7.8, 11.2, 2.1, 1.4, 0);
  fillOval(ctx, 1.5, 11.8, 1.4, 1.0, 0);

  ctx.fillStyle = OUTLINE;
  fillDot(ctx, -4.2, -7.2, 1.45);
  fillDot(ctx, 4.8, -6.2, 1.65);
  fillDot(ctx, 0.4, -4.6, 1.4);

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0.4, -3.5);
  ctx.lineTo(0.2, -0.5);
  ctx.moveTo(-2.6, -1.4);
  ctx.quadraticCurveTo(0.3, 1.5, 3.0, -1.8);
  ctx.stroke();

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

  ctx.beginPath();
  ctx.moveTo(-12.5, 3.5);
  ctx.quadraticCurveTo(-7.2, 2.0, -6.8, 6.2);
  ctx.quadraticCurveTo(-9.5, 9.2, -13.0, 7.6);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}

/** Shared upright shark torso base (dorsal fin, blue body, white belly, outline, gills). */
function drawStandardSharkBody(ctx: CanvasRenderingContext2D, showDorsal = true): void {
  if (showDorsal) {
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
  }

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

  ctx.beginPath();
  ctx.moveTo(-16, 23);
  ctx.bezierCurveTo(-18, -5, -12, -23, 0, -24);
  ctx.bezierCurveTo(12, -23, 18, -5, 16, 23);
  ctx.quadraticCurveTo(0, 27, -16, 23);
  ctx.closePath();
  ctx.fillStyle = SHARK_BELLY;
  ctx.fill();

  drawGills(ctx, -20.5, 5.5, 1);
}

function drawSharkFace(
  ctx: CanvasRenderingContext2D,
  lookX: number,
  lookY: number,
  blink: boolean,
  mouthRy: number
): void {
  ctx.fillStyle = OUTLINE;
  fillDot(ctx, -2.6 + lookX * 0.35, -22 + lookY * 0.3, 1.05);
  fillDot(ctx, 2.6 + lookX * 0.35, -22 + lookY * 0.3, 1.05);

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
    fillDot(ctx, -13.8 + lookX * 0.5, ey, 2.1);
    fillDot(ctx, 13.8 + lookX * 0.5, ey, 2.1);
  }

  drawSharkMouth(ctx, 0, -2.0, 11.4, mouthRy, 4);
}

function drawSideFlippers(
  ctx: CanvasRenderingContext2D,
  raised: boolean,
  flapAngle = 0
): void {
  for (const side of [-1, 1]) {
    ctx.save();
    if (raised) {
      ctx.translate(side * 19, 1);
      ctx.rotate(side * (0.72 - flapAngle));
      ctx.beginPath();
      ctx.ellipse(side * 9.5, -1, 10.5, 5.6, side * -0.08, 0, Math.PI * 2);
    } else {
      ctx.translate(side * 20, 7);
      ctx.rotate(side * (0.45 + flapAngle));
      ctx.beginPath();
      ctx.ellipse(side * 4, 2, 8.2, 4.4, 0, 0, Math.PI * 2);
    }
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Cozy Japanese-illustration style chubby pastel-blue shark & baby seal renderer.
 * Supports 17 expressive poses with clean isolated `beginPath()` subpaths.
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
  const sad = Boolean(opts?.sad);
  const flash = Math.max(0, Math.min(1, opts?.flash ?? 0));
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

    ctx.strokeStyle = `rgba(154, 212, 250, ${((1 - ripple) * 0.65).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, waterY, 15 + ripple * 16, 4.5 + ripple * 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(138, 202, 248, 0.82)";
    fillOval(ctx, 0, waterY, 16.5, 5.8);

    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    fillOval(ctx, -8, waterY + 1.5, 4.2, 1.5, -0.1);
    fillOval(ctx, 9, waterY - 1.2, 3.2, 1.2, 0.15);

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
  // POSE: "sleep" — Iconic chubby shark leaning back peacefully with zZz & bubble
  // --------------------------------------------------------------------------
  if (pose === "sleep") {
    const breath = Math.sin(timeSec * 1.9);
    ctx.save();

    // Calm lullaby ripple rings at waterline
    ctx.strokeStyle = "rgba(166, 218, 255, 0.44)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, waterY, 30 + breath * 2.5, 6.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Clip lower body cleanly right at the water surface
    ctx.save();
    ctx.beginPath();
    ctx.rect(-70, -85, 140, waterY + 86);
    ctx.clip();

    ctx.translate(0, 6 + breath * 1.6);
    ctx.rotate(-0.24 + breath * 0.025);

    // Exact iconic chubby shark silhouette (dorsal fin, blue back, white belly, gills)
    drawStandardSharkBody(ctx, true);

    // Cute stubby flippers tucked peacefully across belly
    ctx.fillStyle = SHARK_BACK;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.ellipse(-12, 10, 7.6, 4.1, 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(12, 10, 7.6, 4.1, -0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Snout nostrils (`..`)
    ctx.fillStyle = OUTLINE;
    fillDot(ctx, -2.6, -22, 1.05);
    fillDot(ctx, 2.6, -22, 1.05);

    // Peaceful closed curved eyes (`︶ ︶`)
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-16.2, -14.2);
    ctx.quadraticCurveTo(-13.2, -11.4, -10.2, -14.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10.2, -14.2);
    ctx.quadraticCurveTo(13.2, -11.4, 16.2, -14.2);
    ctx.stroke();

    // Soft rosy sleepy cheeks
    ctx.fillStyle = "rgba(255, 152, 178, 0.56)";
    fillOval(ctx, -14.5, -8.5, 3.0, 1.6);
    fillOval(ctx, 14.5, -8.5, 3.0, 1.6);

    // Cute tiny rosy sleeping mouth + breathing translucent sleep bubble
    ctx.fillStyle = MOUTH_BG;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, -4.2, 4.0, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const bubbleR = 4.6 + (breath * 0.5 + 0.5) * 3.8;
    ctx.fillStyle = "rgba(206, 238, 255, 0.52)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.90)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(3.8 + bubbleR * 0.35, -6.2 - bubbleR * 0.25, bubbleR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    fillDot(ctx, 3.0 + bubbleR * 0.15, -7.2 - bubbleR * 0.45, Math.max(1.0, bubbleR * 0.22));

    ctx.restore();

    // Drifting z Z letters
    const zPhase = (timeSec * 0.55) % 1;
    ctx.save();
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = `rgba(220, 240, 255, ${(1 - zPhase).toFixed(3)})`;
    ctx.fillText("z", 16 + zPhase * 8, -22 - zPhase * 16);
    const z2 = (timeSec * 0.55 + 0.5) % 1;
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillStyle = `rgba(220, 240, 255, ${(1 - z2).toFixed(3)})`;
    ctx.fillText("Z", 23 + z2 * 10, -28 - z2 * 20);
    ctx.restore();

    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSE: "belly" — Playful rolling belly-up greeting (`よろしく` style)
  // --------------------------------------------------------------------------
  if (pose === "belly") {
    const wiggle = Math.sin(timeSec * 4.2) * 0.08;
    ctx.save();
    ctx.translate(0, 4);
    ctx.rotate(-0.48 + wiggle);

    drawStandardSharkBody(ctx, false);
    // Waving top flipper + relaxed lower flipper
    drawSideFlippers(ctx, true, Math.sin(timeSec * 7.0) * 0.2);
    drawSharkFace(ctx, lookX, lookY, blink, 12.2);

    ctx.restore();
    // Cute sparkling twinkle next to waving shark
    drawStarSparkle(ctx, -28, -16, 4.8 + Math.sin(timeSec * 6) * 1.2, "#ffe596");
    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSE: "peek" — Curious shark peeking just its top head & eyes above water
  // --------------------------------------------------------------------------
  if (pose === "peek") {
    const bob = Math.sin(timeSec * 3.8) * 1.8;
    ctx.save();

    // Clip sharply at the waterline
    ctx.beginPath();
    ctx.rect(-60, -70, 120, waterY + 70);
    ctx.clip();

    ctx.translate(0, 18 + bob);
    drawStandardSharkBody(ctx, false);
    // Wide curious round eyes staring up at the sky
    ctx.fillStyle = OUTLINE;
    fillDot(ctx, -2.6, -21, 1.0);
    fillDot(ctx, 2.6, -21, 1.0);
    fillDot(ctx, -12.5, -13, 2.8);
    fillDot(ctx, 12.5, -13, 2.8);
    ctx.fillStyle = "#ffffff";
    fillDot(ctx, -13.3, -13.9, 1.0);
    fillDot(ctx, 11.7, -13.9, 1.0);

    ctx.restore();

    // Clean waterline oval ripples
    ctx.fillStyle = "rgba(142, 200, 246, 0.72)";
    fillOval(ctx, 0, waterY + 1, 27, 4.6);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    fillOval(ctx, -12, waterY + 1, 7, 1.4);
    fillOval(ctx, 13, waterY + 0.5, 6, 1.3);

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

    if (emerge < 0.99) {
      ctx.beginPath();
      ctx.rect(-70, -85, 140, waterY + 88);
      ctx.clip();
    }

    ctx.translate(-3, bob + sinkY);

    const beat = 1 + Math.sin(timeSec * 6.0) * 0.09;
    const hGlow = ctx.createRadialGradient(8, -36, 1, 8, -36, 16);
    hGlow.addColorStop(0, "rgba(255, 104, 139, 0.42)");
    hGlow.addColorStop(1, "rgba(255, 104, 139, 0)");
    ctx.fillStyle = hGlow;
    fillDot(ctx, 8, -36, 16);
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

    // Right stubby foot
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

    // Sitting shark body
    ctx.beginPath();
    ctx.moveTo(-1, -26);
    ctx.bezierCurveTo(15, -26, 20, -10, 20, 8);
    ctx.bezierCurveTo(20, 22, 10, 29, -3, 28);
    ctx.bezierCurveTo(-15, 27, -22, 18, -22, 5);
    ctx.bezierCurveTo(-22, -13, -15, -26, -1, -26);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();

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

    drawSharkMouth(ctx, -1.5, -4.5, 11.2, 13.8, 4);

    ctx.fillStyle = OUTLINE;
    fillDot(ctx, -15.5, -9.0, 2.2);
    fillDot(ctx, -3.2, -20.5, 1.05);
    fillDot(ctx, 3.0, -20.0, 1.05);

    drawGills(ctx, -18.5, 2.5, 1);
    drawBabySeal(ctx, 20.5, 0.5, timeSec);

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
  // POSE: "toss" / "music" — Joyfully bouncing & tossing baby seal with notes ♪
  // --------------------------------------------------------------------------
  if (pose === "toss" || pose === "music") {
    const sway = Math.sin(timeSec * (pose === "music" ? 5.6 : 4.2));
    const tossT = Math.abs(Math.sin(timeSec * (pose === "toss" ? 3.2 : 2.6)));
    ctx.save();
    ctx.translate(0, Math.abs(sway) * -2.5);
    ctx.rotate(sway * (pose === "music" ? 0.08 : 0.04));

    drawStandardSharkBody(ctx, true);
    drawSideFlippers(ctx, true, Math.abs(sway) * 0.22);
    drawSharkFace(ctx, lookX, lookY, blink, 12.6);

    if (pose === "toss") {
      // Baby seal soaring gracefully in an arc overhead!
      const sealY = -36 - tossT * 18;
      const sealX = 20 + Math.sin(timeSec * 3.2) * 8;
      drawBabySeal(ctx, sealX, sealY, timeSec, 0.78, Math.sin(timeSec * 6.4) * 0.35);
      drawMusicNote(ctx, -28, -28 - tossT * 8, 6.2, "#ff7fa4", -0.18);
    } else {
      // Groovy twin music notes floating happily to the beat!
      drawMusicNote(ctx, -29, -24 + Math.sin(timeSec * 5.6) * 5, 6.4, "#ff8eb4", -0.15);
      drawMusicNote(ctx, 29, -26 + Math.cos(timeSec * 5.6) * 5, 5.8, "#ffe088", 0.15);
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSE: "cozy" — Wrapped warmly in a cream polka-dot blanket hood 🧣
  // --------------------------------------------------------------------------
  if (pose === "cozy") {
    const shiver = Math.sin(timeSec * 14) * 0.7;
    ctx.save();
    ctx.translate(shiver, 2);

    // Cream rounded blanket cocoon wrapping around shark
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.bezierCurveTo(24, -32, 30, -10, 27, 22);
    ctx.quadraticCurveTo(0, 31, -27, 22);
    ctx.bezierCurveTo(-30, -10, -24, -32, 0, -32);
    ctx.closePath();
    ctx.fillStyle = "#f4ede1";
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Cute pastel polka dots on blanket hood
    const dots: Array<[number, number, string]> = [
      [-18, -16, "#ffb299"],
      [18, -18, "#9ec6ea"],
      [-21, 8, "#9ec6ea"],
      [20, 4, "#ffb299"],
      [16, 17, "#c9b6e4"],
      [-15, 18, "#ffb299"]
    ];
    for (const [dx, dy, c] of dots) {
      ctx.fillStyle = c;
      fillDot(ctx, dx, dy, 3.0);
    }

    // Shark face peeking cozily out of blanket hood
    ctx.beginPath();
    ctx.ellipse(0, 0, 17.5, 20, 0, 0, Math.PI * 2);
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    ctx.fillStyle = SHARK_BELLY;
    fillOval(ctx, 0, 3, 13.5, 15.5);

    // Rosy cold cheeks + cute snug eyes & cozy mouth
    ctx.fillStyle = "rgba(255, 142, 168, 0.55)";
    fillOval(ctx, -10.5, -2.5, 3.0, 1.8);
    fillOval(ctx, 10.5, -2.5, 3.0, 1.8);

    ctx.fillStyle = OUTLINE;
    fillDot(ctx, -8.5, -9, 1.9);
    fillDot(ctx, 8.5, -9, 1.9);
    drawSharkMouth(ctx, 0, 4, 8.2, 7.6, 3);

    ctx.restore();
    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // Standard upright body base for: chill, photo, wave, wish, more,
  // plus idle / happy / jump / cheer (with waterline emergence)
  // --------------------------------------------------------------------------
  const raised = pose === "jump" || pose === "happy" || pose === "cheer" || pose === "more";
  const clipWater = pose === "happy" || pose === "jump" || emerge < 0.99;
  const sinkY = (1 - emerge) * 38;

  ctx.save();
  if (clipWater) {
    ctx.beginPath();
    ctx.rect(-75, -85, 150, waterY + 86);
    ctx.clip();
  }
  ctx.translate(0, sinkY);

  drawStandardSharkBody(ctx, true);

  if (pose === "chill") {
    // Relaxed sitting flippers + steaming green Japanese teacup
    drawSideFlippers(ctx, false, Math.sin(timeSec * 2.2) * 0.04);
    drawSharkFace(ctx, lookX, lookY, blink, 10.2);

    const cx = 25;
    const cy = 12;
    ctx.fillStyle = "#7fb274";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(cx - 7, cy - 5, 14, 15, [2, 2, 5, 5]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#a8d29d";
    fillOval(ctx, cx, cy - 5, 6.2, 1.8);

    // Animated rising steam wisps
    const st = (timeSec * 0.8) % 1;
    ctx.strokeStyle = `rgba(255, 255, 255, ${((1 - st) * 0.72).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 9 - st * 12);
    ctx.quadraticCurveTo(cx + 2, cy - 14 - st * 12, cx - 2, cy - 19 - st * 12);
    ctx.stroke();
  } else if (pose === "photo") {
    // Left flipper relaxed, right flipper raising a cute smartphone
    ctx.save();
    ctx.translate(-20, 7);
    ctx.rotate(-0.42);
    ctx.fillStyle = SHARK_BACK;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(-4, 2, 8.2, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawSharkFace(ctx, lookX, lookY, blink, 11.4);

    // Raised flipper holding mini smartphone
    ctx.save();
    ctx.translate(22, -4);
    ctx.rotate(-0.2);
    ctx.fillStyle = "#48586e";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.roundRect(-6, -12, 12, 19, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#a8ddff";
    ctx.fillRect(-4, -9, 8, 12);
    // Tiny camera lens
    ctx.fillStyle = "#ffffff";
    fillDot(ctx, 2.5, -6.5, 1.3);
    ctx.restore();

    if (flash > 0.05) {
      const fg = ctx.createRadialGradient(25, -10, 1, 25, -10, 28 * flash + 8);
      fg.addColorStop(0, `rgba(255, 255, 240, ${(flash * 0.95).toFixed(3)})`);
      fg.addColorStop(0.45, `rgba(255, 232, 168, ${(flash * 0.55).toFixed(3)})`);
      fg.addColorStop(1, "rgba(255, 232, 168, 0)");
      ctx.fillStyle = fg;
      fillDot(ctx, 25, -10, 28 * flash + 8);
      drawStarSparkle(ctx, 25, -10, 9 * flash + 4, "#ffffff");
    }
  } else if (pose === "wave") {
    // Left flipper relaxed, right flipper waving a ruffled pink handkerchief!
    drawSideFlippers(ctx, false, wave * 0.05);
    drawSharkFace(ctx, lookX, lookY, blink, 11.6);

    const hWave = Math.sin(timeSec * 8.2) * 0.28;
    ctx.save();
    ctx.translate(23, -8);
    ctx.rotate(0.25 + hWave);
    ctx.fillStyle = "#ffb2c8";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -8, 16, -2);
    ctx.quadraticCurveTo(19, 6, 12, 10);
    ctx.quadraticCurveTo(6, 13, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (sad) {
      // Cute glistening light-blue tear drops when waving goodbye
      ctx.fillStyle = "#88d4ff";
      fillOval(ctx, -16, -8, 2.1, 3.6, -0.35);
      fillOval(ctx, 16, -8, 2.1, 3.6, 0.35);
    }
  } else if (pose === "wish") {
    // Gazing upward with sparkling star eyes & clasped flippers
    ctx.fillStyle = OUTLINE;
    fillDot(ctx, -2.6, -22, 1.05);
    fillDot(ctx, 2.6, -22, 1.05);
    drawStarSparkle(ctx, -12.5, -13, 4.4, "#ffe680");
    drawStarSparkle(ctx, 12.5, -13, 4.4, "#ffe680");
    drawSharkMouth(ctx, 0, -2.5, 8.6, 8.2, 3);

    // Sweetly clasped flippers at chest
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 6.5, 11);
      ctx.rotate(side * -0.45);
      ctx.fillStyle = SHARK_BACK;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawStarSparkle(ctx, -24, -20, 3.8 + Math.sin(timeSec * 7) * 1.0, "#ffeaa0");
    drawStarSparkle(ctx, 24, -24, 3.2 + Math.cos(timeSec * 7) * 1.0, "#ffeaa0");
  } else if (pose === "more") {
    // Holding up cute sky-blue ceramic bowl asking for more fireworks! (`おかわり`)
    drawSideFlippers(ctx, true, Math.sin(timeSec * 5.8) * 0.08);
    drawSharkFace(ctx, lookX, lookY, blink, 12.8);

    const bx = 26;
    const by = -10 + Math.sin(timeSec * 5.8) * 2.0;
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = "#9cd2f9";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(10, -2);
    ctx.quadraticCurveTo(9, 8, 0, 8);
    ctx.quadraticCurveTo(-9, 8, -10, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    fillOval(ctx, 0, -2, 8.8, 2.2);
    ctx.restore();
  } else {
    // idle / happy / jump / cheer
    drawSideFlippers(ctx, raised, pose === "cheer" ? wave * 0.16 : Math.sin(timeSec * 6.0) * 0.08);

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
        fillDot(ctx, 0, -6, 18);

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

    const mouthRy = pose === "jump" || pose === "cheer" ? 13.8 : pose === "happy" ? 12.6 : 11.2;
    drawSharkFace(ctx, lookX, lookY, blink, mouthRy);
  }

  ctx.restore();

  if (pose === "happy" || pose === "jump" || (emerge > 0.08 && emerge < 0.96)) {
    drawSplashWave(ctx, waterY, timeSec, pose === "jump" ? 1.05 : 0.85);
  }

  ctx.restore();
}
