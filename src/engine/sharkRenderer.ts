export type SharkPose = "idle" | "happy" | "heart" | "cheer" | "jump";

export interface DrawSharkOptions {
  lookX?: number;
  lookY?: number;
  blink?: boolean;
}

function drawMiniHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke?: string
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
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(0.9, size * 0.12);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Original charming chubby blue-grey shark vector renderer.
 * Used across the interactive Shark Buddy, floating room reactions, and shark wish lanterns.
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
  const lookX = Math.max(-2.6, Math.min(2.6, opts?.lookX ?? 0));
  const lookY = Math.max(-2.0, Math.min(2.0, opts?.lookY ?? 0));
  const blink = Boolean(opts?.blink);
  const wave = Math.sin(timeSec * 8.5);
  const outline = "#283446";

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. Dorsal fin peeking gracefully on upper right-back
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(10, -18);
  ctx.quadraticCurveTo(26, -34, 30, -16);
  ctx.quadraticCurveTo(27, -6, 18, 2);
  ctx.closePath();
  ctx.fillStyle = "#6f86a4";
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  // 2. Tail tip subtly wagging on right behind chubby body
  const tailWag = Math.sin(timeSec * (pose === "cheer" || pose === "jump" ? 10 : 3.2)) * 3;
  ctx.beginPath();
  ctx.moveTo(17, 14);
  ctx.quadraticCurveTo(32, 10 + tailWag * 0.6, 33, 2 + tailWag);
  ctx.quadraticCurveTo(28, 18 + tailWag * 0.4, 18, 24);
  ctx.closePath();
  ctx.fillStyle = "#6f86a4";
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // 3. Back flippers (when raised for happy / jump / cheer)
  const flipperColor = "#7d92ad";
  if (pose === "happy" || pose === "jump" || pose === "cheer") {
    const raise = pose === "cheer" ? wave * 0.14 : Math.sin(timeSec * 5.2) * 0.08;
    // Left raised flipper
    ctx.save();
    ctx.translate(-21, -2);
    ctx.rotate(-0.62 + raise);
    ctx.beginPath();
    ctx.ellipse(-7, 0, 10, 5.4, -0.1, 0, Math.PI * 2);
    ctx.fillStyle = flipperColor;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.restore();

    // Right raised flipper
    ctx.save();
    ctx.translate(21, -2);
    ctx.rotate(0.62 - raise);
    ctx.beginPath();
    ctx.ellipse(7, 0, 10, 5.4, 0.1, 0, Math.PI * 2);
    ctx.fillStyle = flipperColor;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Chubby rounded blue-grey body
  const bodyGrad = ctx.createLinearGradient(-18, -32, 18, 28);
  bodyGrad.addColorStop(0.0, "#91a7c4");
  bodyGrad.addColorStop(0.55, "#7d92ad");
  bodyGrad.addColorStop(1.0, "#667c98");

  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.bezierCurveTo(18, -32, 26, -12, 25, 10);
  ctx.bezierCurveTo(25, 25, 14, 29, 0, 29);
  ctx.bezierCurveTo(-14, 29, -25, 25, -25, 10);
  ctx.bezierCurveTo(-26, -12, -18, -32, 0, -32);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.3;
  ctx.stroke();

  // Soft glossy highlight on forehead
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.ellipse(-7, -21, 6.5, 3.0, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // 5. Crisp soft-white oval belly patch
  ctx.beginPath();
  ctx.ellipse(0, 11, 15.5, 16.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#edf3fa";
  ctx.fill();

  // 6. Idle / Heart flippers resting or hugging
  if (pose === "idle") {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 22, 6);
      ctx.rotate(side * 0.48 + side * Math.sin(timeSec * 2.8) * 0.06);
      ctx.beginPath();
      ctx.ellipse(side * 4, 2, 8.5, 4.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = flipperColor;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();
    }
  } else if (pose === "cheer") {
    // Glowing pink concert glowsticks waved joyfully
    for (const side of [-1, 1]) {
      const gx = side * 28;
      const gy = -15 + (side === 1 ? wave * 2.2 : -wave * 2.2);
      const ang = side * (0.28 + wave * 0.14);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(ang);

      // Additive pink halo aura
      const aura = ctx.createRadialGradient(0, -6, 1, 0, -6, 18);
      aura.addColorStop(0, "rgba(255, 126, 182, 0.72)");
      aura.addColorStop(1, "rgba(255, 126, 182, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -6, 18, 0, Math.PI * 2);
      ctx.fill();

      // Stick body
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

  // 7. Rosy cheeks
  ctx.fillStyle = "rgba(255, 158, 181, 0.62)";
  ctx.beginPath();
  ctx.ellipse(-13.5, -5.5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.ellipse(13.5, -5.5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // 8. Expressive eyes
  const exLeft = -10 + lookX * 0.75;
  const exRight = 10 + lookX * 0.75;
  const ey = -11.5 + lookY * 0.6;

  if (pose === "happy" || pose === "jump" || pose === "cheer") {
    // Joyful ^ ^ curved eyes
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(exLeft, ey + 2.2, 4.2, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(exRight, ey + 2.2, 4.2, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (blink) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(exLeft - 3.6, ey);
    ctx.lineTo(exLeft + 3.6, ey);
    ctx.moveTo(exRight - 3.6, ey);
    ctx.lineTo(exRight + 3.6, ey);
    ctx.stroke();
  } else {
    for (const ex of [exLeft, exRight]) {
      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - 1.0, ey - 1.1, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 9. Cute mouth
  if (pose === "happy" || pose === "jump" || pose === "cheer") {
    // Wide joyful open mouth
    ctx.beginPath();
    ctx.arc(0, -6.5, 6.4, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = "#e66c7e";
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Tiny adorable top tooth
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-2.5, -6.2);
    ctx.lineTo(-0.8, -3.5);
    ctx.lineTo(0.8, -6.2);
    ctx.closePath();
    ctx.fill();
  } else {
    // Gentle closed smile + tiny cute fang
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.arc(0, -7.2, 5.2, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(1.6, -2.5);
    ctx.lineTo(2.8, 0.2);
    ctx.lineTo(3.8, -2.8);
    ctx.closePath();
    ctx.fill();
  }

  // 10. Heart hug pose (drawn in front of belly with flippers hugging)
  if (pose === "heart") {
    const beat = 1 + Math.sin(timeSec * 6.5) * 0.08;
    const glow = ctx.createRadialGradient(0, 7, 2, 0, 7, 20);
    glow.addColorStop(0, "rgba(255, 82, 119, 0.45)");
    glow.addColorStop(1, "rgba(255, 82, 119, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 7, 20, 0, Math.PI * 2);
    ctx.fill();

    drawMiniHeart(ctx, 0, 7, 11 * beat, "#ff5277", "#b52849");

    // Cute hugging flippers curled around heart sides
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 12, 8);
      ctx.rotate(side * -0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.2, 4.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = flipperColor;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}
