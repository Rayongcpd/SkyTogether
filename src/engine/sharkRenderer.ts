export type SharkPose = "fin" | "idle" | "happy" | "heart" | "cheer" | "jump";

export interface DrawSharkOptions {
  lookX?: number;
  lookY?: number;
  blink?: boolean;
}

const OUTLINE = "#3b2a26";
const SHARK_BACK = "#a6bedc";
const SHARK_SHADE = "#8ea9cb";
const SHARK_BELLY = "#f8f9fc";
const MOUTH_DARK = "#3b201c";
const SEAL_CREAM = "#edeae0";
const SEAL_SPOT = "#dcd6c8";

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
  ctx.moveTo(0, size * 0.65);
  ctx.bezierCurveTo(-size * 1.15, size * 0.02, -size * 1.1, -size * 0.85, 0, -size * 0.32);
  ctx.bezierCurveTo(size * 1.1, -size * 0.85, size * 1.15, size * 0.02, 0, size * 0.65);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/** Signature wide-open shark mouth with crisp white zigzag teeth on top and bottom. */
function drawZigzagMouth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Dark mouth interior (rounded arch on top, gentle curve below)
  ctx.beginPath();
  ctx.moveTo(-w, h * 0.1);
  ctx.bezierCurveTo(-w, -h * 0.92, w, -h * 0.92, w, h * 0.1);
  ctx.quadraticCurveTo(w * 0.85, h * 0.88, 0, h * 0.92);
  ctx.quadraticCurveTo(-w * 0.85, h * 0.88, -w, h * 0.1);
  ctx.closePath();
  ctx.fillStyle = MOUTH_DARK;
  ctx.fill();

  // Clip inside mouth so zigzag teeth sit cleanly along the gums
  ctx.save();
  ctx.clip();

  // Upper zigzag teeth
  const teeth = 5;
  const tw = (w * 1.92) / teeth;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(-w, -h);
  for (let i = 0; i < teeth; i++) {
    const x0 = -w * 0.96 + i * tw;
    ctx.lineTo(x0 + tw * 0.5, -h * 0.18 + (i === 0 || i === teeth - 1 ? 1.5 : 0));
    ctx.lineTo(x0 + tw, -h * 0.54);
  }
  ctx.lineTo(w, -h);
  ctx.closePath();
  ctx.fill();

  // Lower zigzag teeth
  ctx.beginPath();
  ctx.moveTo(-w, h);
  for (let i = 0; i < teeth; i++) {
    const x0 = -w * 0.96 + i * tw;
    ctx.lineTo(x0 + tw * 0.5, h * 0.34 - (i === 0 || i === teeth - 1 ? 1.5 : 0));
    ctx.lineTo(x0 + tw, h * 0.72);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Crisp espresso outline around mouth
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-w, h * 0.1);
  ctx.bezierCurveTo(-w, -h * 0.92, w, -h * 0.92, w, h * 0.1);
  ctx.quadraticCurveTo(w * 0.85, h * 0.88, 0, h * 0.92);
  ctx.quadraticCurveTo(-w * 0.85, h * 0.88, -w, h * 0.1);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

/** Tiny hand-drawn gill dashes (`=`). */
function drawGills(ctx: CanvasRenderingContext2D, x: number, y: number, flip = 1): void {
  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 4.2 * flip, y - 0.8);
  ctx.moveTo(x, y + 3.2);
  ctx.lineTo(x + 4.2 * flip, y + 2.4);
  ctx.stroke();
  ctx.restore();
}

/** Blue-white comic splash crest around shark when popping out of water. */
function drawWaterSplash(ctx: CanvasRenderingContext2D, timeSec: number): void {
  const pulse = Math.sin(timeSec * 10) * 1.6;
  ctx.save();
  ctx.fillStyle = "rgba(134, 206, 255, 0.85)";
  ctx.beginPath();
  ctx.moveTo(-36, 20);
  ctx.quadraticCurveTo(-31, 4 - pulse, -22, 14);
  ctx.quadraticCurveTo(-14, 0 + pulse, -6, 15);
  ctx.quadraticCurveTo(0, 10, 8, 15);
  ctx.quadraticCurveTo(16, 0 - pulse, 24, 14);
  ctx.quadraticCurveTo(32, 4 + pulse, 37, 20);
  ctx.quadraticCurveTo(0, 28, -36, 20);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  const drops: Array<[number, number, number]> = [
    [-31, 1, 2.2],
    [-22, -4, 1.8],
    [23, -3, 2.0],
    [32, 2, 2.3],
    [-14, 14, 1.6],
    [14, 14, 1.6]
  ];
  for (const [dx, dy, r] of drops) {
    ctx.beginPath();
    ctx.arc(dx, dy - Math.abs(pulse) * 0.5, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Adorable chubby cream baby seal being hugged / gently nommed by the shark. */
function drawBabySeal(ctx: CanvasRenderingContext2D, x: number, y: number, timeSec: number): void {
  const squish = Math.sin(timeSec * 5.2) * 0.03;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.14);
  ctx.scale(1 + squish, 1 - squish);

  // Plump cream body
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.bezierCurveTo(14, -17, 17, -4, 15, 10);
  ctx.bezierCurveTo(13, 20, 4, 21, 1, 16);
  ctx.bezierCurveTo(-1, 21, -10, 20, -12, 10);
  ctx.bezierCurveTo(-14, -3, -12, -17, 0, -17);
  ctx.closePath();
  ctx.fillStyle = SEAL_CREAM;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Subtle beige spots on back
  ctx.fillStyle = SEAL_SPOT;
  ctx.beginPath();
  ctx.ellipse(8, -2, 2.2, 1.5, 0.3, 0, Math.PI * 2);
  ctx.ellipse(9, 4, 1.7, 1.3, 0.2, 0, Math.PI * 2);
  ctx.ellipse(4, 10, 2.0, 1.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiny dot eyes + cute little nose/mouth
  ctx.fillStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(-4.5, -5.5, 1.5, 0, Math.PI * 2);
  ctx.arc(4.0, -5.5, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Nose & gentle smiling muzzle
  ctx.beginPath();
  ctx.arc(-0.2, -3.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-0.2, -2.6);
  ctx.lineTo(-0.2, 0.6);
  ctx.moveTo(-2.8, -0.4);
  ctx.quadraticCurveTo(-0.2, 2.0, 2.6, -0.4);
  ctx.stroke();

  // Tiny whisker ticks
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-8.5, -2.2);
  ctx.lineTo(-11.0, -2.8);
  ctx.moveTo(-8.2, 0.2);
  ctx.lineTo(-10.8, 0.5);
  ctx.moveTo(7.8, -2.0);
  ctx.lineTo(10.5, -2.4);
  ctx.moveTo(7.6, 0.4);
  ctx.lineTo(10.2, 0.7);
  ctx.stroke();

  ctx.restore();
}

/**
 * Cozy Japanese-illustration style chubby pastel blue shark & baby seal renderer.
 * Features wide-open zigzag-tooth mouth, espresso outline, tiny dot eyes, gills,
 * dorsal fin cruise mode, splash pop-up, glowstick cheer, and shark+seal cuddle.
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
  const lookX = Math.max(-2.0, Math.min(2.0, opts?.lookX ?? 0));
  const lookY = Math.max(-1.6, Math.min(1.6, opts?.lookY ?? 0));
  const blink = Boolean(opts?.blink);
  const wave = Math.sin(timeSec * 8.5);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // --------------------------------------------------------------------------
  // POSE: "fin" — Cute dorsal fin gliding gracefully through water ripples
  // --------------------------------------------------------------------------
  if (pose === "fin") {
    const tilt = Math.sin(timeSec * 2.8) * 0.08;
    const ripple = (timeSec * 0.9) % 1;

    // Animated water wake ellipse
    ctx.strokeStyle = `rgba(176, 226, 255, ${((1 - ripple) * 0.65).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 18, 12 + ripple * 16, 4 + ripple * 5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(130, 198, 255, 0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 18, 15, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, 17);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(-10, 1);
    ctx.quadraticCurveTo(-5, -18, 5, -22);
    ctx.quadraticCurveTo(9, -11, 10, 1);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Soft highlight along leading edge
    ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-5, -3);
    ctx.quadraticCurveTo(-1, -14, 3, -18);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSE: "heart" — Chubby shark hugging & gently nomming cream baby seal ❤️
  // --------------------------------------------------------------------------
  if (pose === "heart") {
    const bob = Math.sin(timeSec * 4.5) * 1.4;
    ctx.save();
    ctx.translate(-3, bob);

    // Floating glowing pink heart above shark & seal
    const beat = 1 + Math.sin(timeSec * 6.5) * 0.1;
    const hGlow = ctx.createRadialGradient(8, -36, 1, 8, -36, 16);
    hGlow.addColorStop(0, "rgba(255, 102, 136, 0.45)");
    hGlow.addColorStop(1, "rgba(255, 102, 136, 0)");
    ctx.fillStyle = hGlow;
    ctx.beginPath();
    ctx.arc(8, -36, 16, 0, Math.PI * 2);
    ctx.fill();
    drawMiniHeart(ctx, 8, -36, 7.6 * beat, "#ff6688");

    // Small dorsal fin on lower left side
    ctx.beginPath();
    ctx.moveTo(-19, 4);
    ctx.quadraticCurveTo(-30, -4, -29, 10);
    ctx.quadraticCurveTo(-24, 17, -17, 15);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Chubby shark body facing slightly right
    ctx.beginPath();
    ctx.moveTo(-2, -26);
    ctx.bezierCurveTo(16, -26, 22, -8, 22, 10);
    ctx.bezierCurveTo(22, 23, 12, 27, 2, 23);
    ctx.bezierCurveTo(-8, 28, -22, 24, -22, 8);
    ctx.bezierCurveTo(-22, -11, -15, -26, -2, -26);
    ctx.closePath();
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // White belly patch
    ctx.beginPath();
    ctx.ellipse(2, 12, 14.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = SHARK_BELLY;
    ctx.fill();

    // Wide open zigzag mouth gently nomming the seal's cheek
    drawZigzagMouth(ctx, 1.5, -5.5, 12.5, 13.5);

    // Tiny eyes & snout dots above wide mouth
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-11.5, -8.5, 2.0, 0, Math.PI * 2);
    ctx.arc(-2.5, -20.5, 1.1, 0, Math.PI * 2);
    ctx.arc(3.5, -20.0, 1.1, 0, Math.PI * 2);
    ctx.fill();

    drawGills(ctx, -18, 2, 1);

    // Baby seal hugged on right side!
    drawBabySeal(ctx, 19.5, 1.5, timeSec);

    // Shark flipper wrapped affectionately across the seal's belly
    ctx.beginPath();
    ctx.ellipse(10.5, 10, 10.5, 4.8, 0.14, 0, Math.PI * 2);
    ctx.fillStyle = SHARK_BACK;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    ctx.restore();
    ctx.restore();
    return;
  }

  // --------------------------------------------------------------------------
  // POSES: "idle" | "happy" | "jump" | "cheer" — Iconic wide-open zigzag shark
  // --------------------------------------------------------------------------
  const raised = pose === "jump" || pose === "happy" || pose === "cheer";

  // 1. Back dorsal fin peeking right
  ctx.beginPath();
  ctx.moveTo(14, -10);
  ctx.quadraticCurveTo(28, -22, 29, -8);
  ctx.quadraticCurveTo(26, 2, 18, 7);
  ctx.closePath();
  ctx.fillStyle = SHARK_SHADE;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // 2. Side flippers (raised high in joyful pop-up / cheer)
  if (raised) {
    const flap = pose === "cheer" ? wave * 0.16 : Math.sin(timeSec * 6.0) * 0.09;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 20, 0);
      ctx.rotate(side * (0.62 - flap));
      ctx.beginPath();
      ctx.ellipse(side * 8.5, -1, 10.5, 5.5, side * -0.1, 0, Math.PI * 2);
      ctx.fillStyle = SHARK_BACK;
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.1;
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
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 4. Warm soft-white belly & lower face arc
  ctx.beginPath();
  ctx.moveTo(-16, 23);
  ctx.bezierCurveTo(-18, -6, -12, -23, 0, -24);
  ctx.bezierCurveTo(12, -23, 18, -6, 16, 23);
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
      const gy = -14 + (side === 1 ? wave * 2.5 : -wave * 2.5);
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

  const ey = -14 + lookY * 0.5;
  if (blink) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-15.5, ey);
    ctx.lineTo(-10.5, ey);
    ctx.moveTo(10.5, ey);
    ctx.lineTo(15.5, ey);
    ctx.stroke();
  } else {
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-13 + lookX * 0.6, ey, 2.2, 0, Math.PI * 2);
    ctx.arc(13 + lookX * 0.6, ey, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 8. Signature wide-open zigzag mouth!
  const mouthH = pose === "jump" || pose === "cheer" ? 13.5 : pose === "happy" ? 12.2 : 10.6;
  drawZigzagMouth(ctx, 0, -2.5, 11.8, mouthH);

  // 9. Cute gill dashes on side
  drawGills(ctx, -20.5, 6, 1);

  // 10. Blue-white splash crest when popping out / jumping
  if (pose === "jump" || pose === "happy") {
    drawWaterSplash(ctx, timeSec);
  }

  ctx.restore();
}
