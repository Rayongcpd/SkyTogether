import type { QualityLevel } from "../../types";

export interface WebGLQualityProfile {
  maxDpr: number;
  offscreenMaxDpr: number;
  reflectionScale: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  waveOctaves: number;
}

const QUALITY_PROFILES: Record<QualityLevel, WebGLQualityProfile> = {
  high: {
    maxDpr: 2,
    offscreenMaxDpr: 1.5,
    reflectionScale: 0.58,
    bloomEnabled: true,
    bloomStrength: 0.36,
    bloomRadius: 0.42,
    bloomThreshold: 0.92,
    waveOctaves: 4
  },
  medium: {
    maxDpr: 1.5,
    offscreenMaxDpr: 1.15,
    reflectionScale: 0.45,
    bloomEnabled: true,
    bloomStrength: 0.28,
    bloomRadius: 0.36,
    bloomThreshold: 0.95,
    waveOctaves: 3
  },
  low: {
    maxDpr: 1,
    offscreenMaxDpr: 1,
    reflectionScale: 0.32,
    bloomEnabled: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1,
    waveOctaves: 2
  }
};

export function getWebGLQualityProfile(quality: QualityLevel): WebGLQualityProfile {
  return QUALITY_PROFILES[quality] ?? QUALITY_PROFILES.medium;
}

/**
 * Parse a comma-separated RGB string (e.g. "255, 202, 98") into normalized 0..1 floats.
 */
export function parseRgbString(rgb: string): [number, number, number] {
  const parts = rgb.split(",").map((s) => Number(s.trim()));
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) {
    return [1, 0.8, 0.4];
  }
  return [
    Math.max(0, Math.min(1, parts[0] / 255)),
    Math.max(0, Math.min(1, parts[1] / 255)),
    Math.max(0, Math.min(1, parts[2] / 255))
  ];
}

/**
 * Parse a hex color (e.g. "#0b1e34" or "#fff") into normalized 0..1 floats.
 */
export function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [0, 0, 0];
    return [r / 255, g / 255, b / 255];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [0, 0, 0];
    return [r / 255, g / 255, b / 255];
  }
  return [0, 0, 0];
}
