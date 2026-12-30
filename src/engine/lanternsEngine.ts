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
  pendingLocal?: boolean;
  x: number;
  y: number;
  vy: number;
  driftAmp: number;
  phase: number;
  text: string;
  senderName: string;
  tint: LanternTint;
  age: number;
  boostTimer: number;
}

interface LanternSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rgb: string;
  size: number;
}

const MAX_LANTERN_SPARKS = 32;

const thaiGraphemeSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "grapheme" })
    : null;
const thaiWordSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;

const COMBINING_START_RE = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\p{M}\uFE0E\uFE0F]/u;
const THAI_LEADING_VOWEL_END_RE = /[เแโใไ]$/;
const NON_LINE_START_TOKEN_RE = /^[:;.,!?)\]}”’ๆฯ]+$/;
const OPENING_PUNCT_END_RE = /[(\[{“‘]$/;
const THAI_NON_LINE_START_CHAR_RE = /^[ะาำๅๆฯ\u0E31\u0E34-\u0E3A\u0E47-\u0E4E:;.,!?)\]}”’]/;

function splitGraphemes(text: string): string[] {
  const raw = thaiGraphemeSegmenter
    ? Array.from(thaiGraphemeSegmenter.segment(text), (part) => part.segment)
    : Array.from(text);

  const clusters: string[] = [];
  for (const seg of raw) {
    const prev = clusters[clusters.length - 1];
    if (
      prev !== undefined &&
      (COMBINING_START_RE.test(seg) ||
        seg === "\u0E33" ||
        (seg === "\u0E32" && prev.endsWith("\u0E4D")) ||
        prev.endsWith("\u200D") ||
        seg === "\u200D")
    ) {
      clusters[clusters.length - 1] = prev + seg;
    } else {
      clusters.push(seg);
    }
  }
  return clusters;
}

function segmentBreakTokens(
  text: string
): Array<{ text: string; graphemes: number; isSpace: boolean }> {
  const raw = thaiWordSegmenter
    ? Array.from(thaiWordSegmenter.segment(text), (part) => part.segment)
    : (text.match(/\s+|\S+/g) ?? []);

  const merged: string[] = [];
  for (const seg of raw) {
    const isSpace = /^\s+$/.test(seg);
    const prev = merged[merged.length - 1];
    const prevIsSpace = prev !== undefined && /^\s+$/.test(prev);

    if (prev !== undefined && !isSpace && !prevIsSpace) {
      const attachToPrev =
        COMBINING_START_RE.test(seg) ||
        seg === "\u0E33" ||
        (seg === "\u0E32" && prev.endsWith("\u0E4D")) ||
        NON_LINE_START_TOKEN_RE.test(seg) ||
        OPENING_PUNCT_END_RE.test(prev) ||
        THAI_LEADING_VOWEL_END_RE.test(prev);

      if (attachToPrev) {
        merged[merged.length - 1] = prev + seg;
        continue;
      }
    }
    merged.push(seg);
  }

  return merged.map((part) => ({
    text: part,
    graphemes: splitGraphemes(part).length,
    isSpace: /^\s+$/.test(part)
  }));
}

function findSafeGraphemeSplit(
  graphemes: string[],
  maxCount: number,
  minCount = 1
): number {
  let cut = Math.min(maxCount, graphemes.length);
  while (
    cut > minCount &&
    (THAI_LEADING_VOWEL_END_RE.test(graphemes[cut - 1]) ||
      (cut < graphemes.length && THAI_NON_LINE_START_CHAR_RE.test(graphemes[cut])))
  ) {
    cut--;
  }
  return cut;
}

function truncateLineWithEllipsis(text: string, limit: number): string {
  const graphemes = splitGraphemes(text);
  if (graphemes.length <= limit) return text;

  const maxBody = Math.max(1, limit - 1);
  const tokens = segmentBreakTokens(text);
  let acc = "";
  let accCount = 0;
  let bestWordAcc = "";
  let bestWordCount = 0;

  for (const token of tokens) {
    if (accCount + token.graphemes > maxBody) break;
    acc += token.text;
    accCount += token.graphemes;
    if (!token.isSpace) {
      bestWordAcc = acc.trimEnd();
      bestWordCount = splitGraphemes(bestWordAcc).length;
    }
  }

  if (bestWordAcc && bestWordCount >= Math.floor(maxBody * 0.65)) {
    const stripped = bestWordAcc.replace(/[เแโใไ]+$/, "");
    const cleanWord = stripped.length > 0 ? stripped : bestWordAcc;
    return `${cleanWord}…`;
  }

  let cut = maxBody;
  while (cut > 1 && THAI_LEADING_VOWEL_END_RE.test(graphemes[cut - 1])) {
    cut--;
  }
  const body = graphemes.slice(0, cut).join("").trimEnd();
  return `${body || graphemes[0]}…`;
}

/**
 * Wrap a lantern message label neatly into at most 2 lines at Thai word/grapheme
 * boundaries so vowels, tone marks, and emojis never split across lines.
 */
export function wrapLanternLabel(label: string, maxCharsPerLine: number): string[] {
  const clean = label.trim().replace(/\s+/g, " ");
  if (!clean) return [];
  const limit = Math.max(6, Math.floor(maxCharsPerLine));
  const allGraphemes = splitGraphemes(clean);
  if (allGraphemes.length <= limit) return [clean];

  const tokens = segmentBreakTokens(clean);
  let usedGraphemes = 0;
  let bestSpaceIdx = -1;
  let bestSpaceCount = 0;
  let bestWordIdx = -1;
  let bestWordCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.isSpace) {
      if (usedGraphemes > 0 && usedGraphemes <= limit) {
        bestSpaceIdx = i;
        bestSpaceCount = usedGraphemes;
      }
      if (usedGraphemes + token.graphemes > limit) break;
      usedGraphemes += token.graphemes;
      continue;
    }
    if (usedGraphemes + token.graphemes > limit) break;
    usedGraphemes += token.graphemes;
    bestWordIdx = i + 1;
    bestWordCount = usedGraphemes;
  }

  let line1 = "";
  let rest = "";

  const restAfterSpace =
    bestSpaceIdx > 0
      ? tokens
          .slice(bestSpaceIdx + 1)
          .map((t) => t.text)
          .join("")
          .trim()
      : "";

  if (
    bestSpaceIdx > 0 &&
    bestSpaceCount >= Math.floor(limit * 0.55) &&
    splitGraphemes(restAfterSpace).length <= limit
  ) {
    line1 = tokens
      .slice(0, bestSpaceIdx)
      .map((t) => t.text)
      .join("")
      .trim();
    rest = restAfterSpace;
  } else if (bestWordIdx > 0 && bestWordCount >= Math.floor(limit * 0.45)) {
    line1 = tokens
      .slice(0, bestWordIdx)
      .map((t) => t.text)
      .join("")
      .trim();
    rest = tokens
      .slice(bestWordIdx)
      .map((t) => t.text)
      .join("")
      .trim();
  } else {
    const cut = findSafeGraphemeSplit(
      allGraphemes,
      limit,
      Math.max(1, Math.floor(limit * 0.45))
    );
    line1 = allGraphemes.slice(0, cut).join("").trim();
    rest = allGraphemes.slice(cut).join("").trim();
  }

  if (!rest) return [line1];
  if (splitGraphemes(rest).length <= limit) {
    return [line1, rest];
  }
  return [line1, truncateLineWithEllipsis(rest, limit)];
}

/**
 * Clamp a message pill center X coordinate so it never clips off narrow viewports.
 */
export function clampPillCenterX(
  anchorX: number,
  pillWidth: number,
  viewportWidth: number,
  margin = 14
): number {
  const half = pillWidth / 2;
  const minCenter = margin + half;
  const maxCenter = viewportWidth - margin - half;
  if (minCenter >= maxCenter) {
    return viewportWidth / 2;
  }
  return Math.max(minCenter, Math.min(maxCenter, anchorX));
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
  private sparks: LanternSpark[] = [];
  private width = 1280;
  private horizonY = 490;

  private emitSparks(x: number, y: number, rgb: string, count: number, burstSpeed = 18): void {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_LANTERN_SPARKS) {
        this.sparks.shift();
      }
      const angle = rand(-Math.PI * 0.85, -Math.PI * 0.15);
      const speed = rand(burstSpeed * 0.4, burstSpeed);
      this.sparks.push({
        x: x + rand(-8, 8),
        y: y + rand(-4, 6),
        vx: Math.cos(angle) * speed * 0.8 + rand(-6, 6),
        vy: Math.sin(angle) * speed - rand(4, 14),
        life: 0,
        maxLife: rand(0.75, 1.45),
        rgb,
        size: rand(1.1, 2.2)
      });
    }
  }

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
    options?: { id?: string; persistent?: boolean; pendingLocal?: boolean; startY?: number; xNorm?: number }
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
        existing.pendingLocal = false;
        return;
      }
    }
    const minX = this.width * 0.16;
    const maxX = this.width * 0.84;
    const x =
      options?.xNorm !== undefined
        ? minX + options.xNorm * (maxX - minX)
        : rand(this.width * 0.22, this.width * 0.78);
    const y = options?.startY ?? (options?.pendingLocal ? this.horizonY - 6 : this.horizonY - 8);
    const pendingLocal = Boolean(options?.pendingLocal);

    this.wishes.push({
      id: options?.id,
      persistent: options?.persistent,
      pendingLocal,
      x,
      y,
      vy: options?.persistent ? rand(11, 16) : rand(19, 27),
      driftAmp: rand(12, 24),
      phase: Math.random() * Math.PI * 2,
      text: cleanText,
      senderName: senderName.trim().slice(0, 18),
      tint,
      age: 0,
      boostTimer: pendingLocal ? 0.9 : 0
    });

    if (options?.startY === undefined) {
      this.emitSparks(x, y + 10, TINT_STYLES[tint].glowRgb, pendingLocal ? 6 : 5, 20);
    }
  }

  /**
   * Synchronize floating persistent wish lanterns in the sky so the latest saved
   * messages gently float and loop for friends who arrive later.
   */
  syncPersistentLanterns(saved: SavedLantern[]): void {
    const MAX_SKY_LANTERNS = 10;
    const visible = saved.slice(-MAX_SKY_LANTERNS);
    const keepIds = new Set(visible.map((s) => s.id));

    // Adopt matching pendingLocal lanterns in place before pruning so newly released
    // lanterns rise smoothly from the horizon without teleporting or duplicating.
    const matchedIds = new Set<string>();
    for (const item of visible) {
      const byId = this.wishes.find((w) => w.id === item.id);
      if (byId) {
        byId.text = item.text;
        byId.senderName = item.senderName;
        byId.tint = item.tint;
        byId.persistent = true;
        byId.pendingLocal = false;
        matchedIds.add(item.id);
        continue;
      }

      const pendingMatch = this.wishes.find(
        (w) => w.pendingLocal && !w.id && w.text === item.text && w.tint === item.tint
      );
      if (pendingMatch) {
        pendingMatch.id = item.id;
        pendingMatch.senderName = item.senderName;
        pendingMatch.persistent = true;
        pendingMatch.pendingLocal = false;
        matchedIds.add(item.id);
      }
    }

    // Remove deleted persistent lanterns (keep ephemeral local-only and pendingLocal ones)
    this.wishes = this.wishes.filter(
      (w) => !w.persistent || w.pendingLocal || (w.id && keepIds.has(w.id))
    );

    const total = visible.length;
    visible.forEach((item, idx) => {
      if (matchedIds.has(item.id)) return;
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

  /**
   * Detect a tap on a floating wish lantern (body or message pill), boost its glow,
   * emit gentle sparkles, and return its metadata.
   */
  handleTap(
    x: number,
    y: number,
    timeSec: number
  ): { id?: string; text: string; senderName: string; tint: LanternTint } | null {
    const isMobile = this.width < 640;
    for (let i = this.wishes.length - 1; i >= 0; i--) {
      const wl = this.wishes[i];
      const lx = wl.x + Math.sin(timeSec * 0.72 + wl.phase) * wl.driftAmp;
      const ly = wl.y;
      const scale = Math.max(0.62, 0.72 + (ly / this.horizonY) * 0.42);
      const dx = x - lx;
      const dy = y - ly;
      const hitBody = dx * dx + dy * dy <= 36 * 36;

      let hitPill = false;
      if (wl.text) {
        const label = wl.senderName ? `${wl.senderName}: ${wl.text}` : wl.text;
        const lines = wrapLanternLabel(label, isMobile ? 24 : 38);
        const maxLineChars = Math.max(...lines.map((l) => splitGraphemes(l).length), 6);
        const estWidth = Math.min(this.width - 28, Math.max(84, maxLineChars * 7.2 + 24));
        const pillCenterX = clampPillCenterX(lx, estWidth, this.width, 14);
        const pillTop = ly + 22 * scale - 6;
        const pillBottom = pillTop + (lines.length > 1 ? 42 : 28) + 12;
        hitPill =
          x >= pillCenterX - estWidth / 2 - 8 &&
          x <= pillCenterX + estWidth / 2 + 8 &&
          y >= pillTop &&
          y <= pillBottom;
      }

      if (hitBody || hitPill) {
        wl.boostTimer = 1.6;
        wl.y -= 4;
        this.emitSparks(lx, ly + 8, TINT_STYLES[wl.tint].glowRgb, 8, 28);
        return {
          id: wl.id,
          text: wl.text,
          senderName: wl.senderName,
          tint: wl.tint
        };
      }
    }
    return null;
  }

  /**
   * Bring a saved persistent lantern gently into the lower-center sky viewing band
   * and highlight it with a warm pulse and soft sparkles.
   */
  spotlightLantern(id: string): boolean {
    const wl = this.wishes.find((w) => w.id === id);
    if (!wl) return false;
    const minX = this.width * 0.28;
    const maxX = this.width * 0.72;
    wl.x = Math.max(minX, Math.min(maxX, this.width * 0.5 + rand(-36, 36)));
    wl.y = this.horizonY * 0.72;
    wl.boostTimer = 2.0;
    this.emitSparks(wl.x, wl.y + 8, TINT_STYLES[wl.tint].glowRgb, 6, 24);
    return true;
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
      if (wl.boostTimer > 0) {
        wl.boostTimer = Math.max(0, wl.boostTimer - dt);
      }
      if (wl.y < this.horizonY && wl.y > 0 && Math.random() < dt * 0.85 && this.sparks.length < MAX_LANTERN_SPARKS) {
        this.emitSparks(wl.x, wl.y + 10, TINT_STYLES[wl.tint].glowRgb, 1, 10);
      }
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

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.98;
      s.vy -= 4 * dt;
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
    // Draw gentle rising ember sparks behind/around wish lanterns
    for (const s of this.sparks) {
      const t = s.life / s.maxLife;
      const alpha = (1 - t) * (1 - t) * 0.72;
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(${s.rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (1 - t * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }

    const isMobile = this.width < 640;

    for (const wl of this.wishes) {
      const lx = wl.x + Math.sin(timeSec * 0.72 + wl.phase) * wl.driftAmp;
      const ly = wl.y;
      const flick = 0.86 + 0.14 * Math.sin(timeSec * 4.5 + wl.phase);
      const scale = Math.max(0.62, 0.72 + (ly / this.horizonY) * 0.42);
      const style = TINT_STYLES[wl.tint];
      const enterAlpha = wl.age < 0.65 ? Math.min(1, wl.age / 0.65) : 1;
      const boost = wl.boostTimer > 0 ? Math.sin(Math.min(1, wl.boostTimer) * Math.PI) * 0.45 : 0;

      ctx.save();
      ctx.globalAlpha = enterAlpha;
      ctx.translate(lx, ly);
      ctx.scale(scale, scale);

      // Soft atmospheric halo (amplifies gently when tapped or spotlighted)
      const haloRadius = 52 + boost * 28;
      const halo = ctx.createRadialGradient(0, 2, 2, 0, 2, haloRadius);
      halo.addColorStop(0, `rgba(${style.glowRgb}, ${Math.min(0.95, 0.58 * flick + boost * 0.45).toFixed(3)})`);
      halo.addColorStop(0.45, style.outer);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 2, haloRadius, 0, Math.PI * 2);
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
      ctx.restore();

      // Crisp un-squished frosted message pill clamped inside viewport edges
      if (wl.text) {
        const label = wl.senderName ? `${wl.senderName}: ${wl.text}` : wl.text;
        const fontSize = isMobile ? 11.5 : 12;
        const lineHeight = isMobile ? 16 : 16.5;
        const lines = wrapLanternLabel(label, isMobile ? 24 : 38);

        ctx.save();
        ctx.globalAlpha = enterAlpha;
        ctx.font = `400 ${fontSize}px "Sarabun", "Noto Sans Thai", sans-serif`;
        let maxLineW = 0;
        for (const line of lines) {
          const w = ctx.measureText(line).width;
          if (w > maxLineW) maxLineW = w;
        }
        const padX = isMobile ? 10 : 11;
        const padY = 5.5;
        const bw = Math.min(this.width - 28, maxLineW + padX * 2);
        const bh = lines.length * lineHeight + padY * 2;
        const pillCenterX = clampPillCenterX(lx, bw, this.width, 14);
        const bx = pillCenterX - bw / 2;
        const by = ly + 22 * scale;

        ctx.fillStyle = boost > 0.05 ? "rgba(10, 20, 38, 0.78)" : "rgba(6, 14, 28, 0.66)";
        ctx.strokeStyle = boost > 0.05 ? `rgba(${style.glowRgb}, 0.88)` : style.border;
        ctx.lineWidth = boost > 0.05 ? 1.35 : 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, Math.min(13, bh / 2));
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(255, 244, 214, 0.96)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const maxTextW = Math.max(24, bw - padX * 2);
        lines.forEach((line, idx) => {
          const textY = by + padY + lineHeight * (idx + 0.5) + 0.5;
          ctx.fillText(line, pillCenterX, textY, maxTextW);
        });
        ctx.restore();
      }
    }
  }
}
