import * as THREE from "three";
import type { FireworksGpuState } from "../fireworksEngine";
import { clamp } from "../noise";
import { parseHexColor, parseRgbString } from "./config";

const MAX_POINTS = 2600;
const MAX_TRAIL_SEGS = 22000;
const MAX_PUFFS = 128;

const SPARK_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aFlare;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vFlare = aFlare;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize;
  }
`;

const SPARK_FRAG = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    // White-hot incandescent spark core + smooth optical exponential halo
    float core = exp(-d * d * 18.0);
    float halo = exp(-d * d * 4.2) * 0.62;

    // Subtle 4-point diffraction star glint on fresh/text firework stars
    float glint = 0.0;
    if (vFlare > 0.05) {
      float ax = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 5.2);
      float ay = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 5.2);
      glint = (ax + ay) * 0.52 * vFlare;
    }

    vec3 col = vColor * (halo + glint) + mix(vColor, vec3(1.0), 0.46) * core * 1.05;
    gl_FragColor = vec4(col * vAlpha, vAlpha);
  }
`;

const TRAIL_VERT = /* glsl */ `
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TRAIL_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

const PUFF_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize;
  }
`;

const PUFF_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float soft = pow(1.0 - d, 2.2);
    gl_FragColor = vec4(vColor * soft * vAlpha, soft * vAlpha);
  }
`;

/**
 * Zero-allocation pre-allocated GPU HDR Fireworks layer rendered with Three.js.
 * Emits HDR luminance values (>1.0) into HalfFloat render targets so UnrealBloomPass
 * produces authentic optical night-photography glow.
 */
export class WebGLFireworksLayer {
  public readonly group = new THREE.Group();

  private sparkGeo: THREE.BufferGeometry;
  private sparkPos: Float32Array;
  private sparkCol: Float32Array;
  private sparkSize: Float32Array;
  private sparkAlpha: Float32Array;
  private sparkFlare: Float32Array;
  private sparkPoints: THREE.Points;

  private trailGeo: THREE.BufferGeometry;
  private trailPos: Float32Array;
  private trailCol: Float32Array;
  private trailLines: THREE.LineSegments;

  private puffGeo: THREE.BufferGeometry;
  private puffPos: Float32Array;
  private puffCol: Float32Array;
  private puffSize: Float32Array;
  private puffAlpha: Float32Array;
  private puffPoints: THREE.Points;

  private rgbCache = new Map<string, [number, number, number]>();
  private hexCache = new Map<string, [number, number, number]>();

  constructor() {
    // 1. Pre-allocated additive smoke / mortar ignition flashes
    this.puffPos = new Float32Array(MAX_PUFFS * 3);
    this.puffCol = new Float32Array(MAX_PUFFS * 3);
    this.puffSize = new Float32Array(MAX_PUFFS);
    this.puffAlpha = new Float32Array(MAX_PUFFS);

    this.puffGeo = new THREE.BufferGeometry();
    this.puffGeo.setAttribute("position", new THREE.BufferAttribute(this.puffPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.puffGeo.setAttribute("aColor", new THREE.BufferAttribute(this.puffCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.puffGeo.setAttribute("aSize", new THREE.BufferAttribute(this.puffSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.puffGeo.setAttribute("aAlpha", new THREE.BufferAttribute(this.puffAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.puffGeo.setDrawRange(0, 0);

    const puffMat = new THREE.ShaderMaterial({
      vertexShader: PUFF_VERT,
      fragmentShader: PUFF_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    this.puffPoints = new THREE.Points(this.puffGeo, puffMat);
    this.puffPoints.frustumCulled = false;
    this.puffPoints.renderOrder = 1;
    this.group.add(this.puffPoints);

    // 2. Pre-allocated additive HDR motion trails
    this.trailPos = new Float32Array(MAX_TRAIL_SEGS * 2 * 3);
    this.trailCol = new Float32Array(MAX_TRAIL_SEGS * 2 * 3);

    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.trailGeo.setAttribute("aColor", new THREE.BufferAttribute(this.trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.trailGeo.setDrawRange(0, 0);

    const trailMat = new THREE.ShaderMaterial({
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    this.trailLines = new THREE.LineSegments(this.trailGeo, trailMat);
    this.trailLines.frustumCulled = false;
    this.trailLines.renderOrder = 2;
    this.group.add(this.trailLines);

    // 3. Pre-allocated additive HDR sparks & rocket heads
    this.sparkPos = new Float32Array(MAX_POINTS * 3);
    this.sparkCol = new Float32Array(MAX_POINTS * 3);
    this.sparkSize = new Float32Array(MAX_POINTS);
    this.sparkAlpha = new Float32Array(MAX_POINTS);
    this.sparkFlare = new Float32Array(MAX_POINTS);

    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute("aColor", new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute("aSize", new THREE.BufferAttribute(this.sparkSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute("aAlpha", new THREE.BufferAttribute(this.sparkAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute("aFlare", new THREE.BufferAttribute(this.sparkFlare, 1).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setDrawRange(0, 0);

    const sparkMat = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 3;
    this.group.add(this.sparkPoints);
  }

  private getRgb(str: string): [number, number, number] {
    let cached = this.rgbCache.get(str);
    if (!cached) {
      cached = parseRgbString(str);
      this.rgbCache.set(str, cached);
    }
    return cached;
  }

  private getHex(str: string): [number, number, number] {
    let cached = this.hexCache.get(str);
    if (!cached) {
      cached = parseHexColor(str);
      this.hexCache.set(str, cached);
    }
    return cached;
  }

  sync(state: FireworksGpuState, height: number, timeSec: number, dpr: number): void {
    let puffCount = 0;
    let trailCount = 0;
    let pointCount = 0;

    // 1. Pyrotechnic smoke puffs illuminated by nearby burst lights
    for (const s of state.smoke) {
      if (puffCount >= MAX_PUFFS) break;
      const t = s.age / s.life;
      const alpha = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.085;
      if (alpha < 0.004) continue;

      let litBoost = 0;
      let rgbStr = s.baseRgb;
      for (const l of state.activeLights) {
        const d = Math.hypot(s.x - l.x, s.y - l.y);
        const c = clamp(1 - d / (l.radius * 0.9), 0, 1) * l.intensity;
        if (c > litBoost) {
          litBoost = c;
          rgbStr = l.rgb;
        }
      }

      const rgb = litBoost > 0.05 ? this.getRgb(rgbStr) : ([0.45, 0.52, 0.64] as [number, number, number]);
      const p3 = puffCount * 3;
      this.puffPos[p3] = s.x;
      this.puffPos[p3 + 1] = height - s.y;
      this.puffPos[p3 + 2] = 0;
      this.puffCol[p3] = rgb[0];
      this.puffCol[p3 + 1] = rgb[1];
      this.puffCol[p3 + 2] = rgb[2];
      this.puffSize[puffCount] = s.r * 2.1 * dpr;
      this.puffAlpha[puffCount] = alpha + litBoost * 0.09;
      puffCount++;
    }

    // 2. Mortar launch ignition flashes (HDR bright orange-gold)
    for (const f of state.launchFlashes) {
      if (puffCount >= MAX_PUFFS) break;
      const a = 1 - f.age / f.life;
      if (a <= 0.02) continue;
      const rgb = this.getRgb(f.rgb);
      const p3 = puffCount * 3;
      this.puffPos[p3] = f.x;
      this.puffPos[p3 + 1] = height - f.y;
      this.puffPos[p3 + 2] = 0;
      this.puffCol[p3] = rgb[0] * 1.9 + 0.35;
      this.puffCol[p3 + 1] = rgb[1] * 1.9 + 0.30;
      this.puffCol[p3 + 2] = rgb[2] * 1.8 + 0.18;
      this.puffSize[puffCount] = 56 * dpr;
      this.puffAlpha[puffCount] = a * 0.85;
      puffCount++;
    }

    // 3. Ascending rockets (HDR glowing heads + sweeping trails)
    for (const r of state.rockets) {
      const rgb = this.getRgb(r.palette.rgb);
      if (r.trail.length > 1) {
        const len = r.trail.length;
        for (let i = 1; i < len && trailCount < MAX_TRAIL_SEGS; i++) {
          const p0 = r.trail[i - 1];
          const p1 = r.trail[i];
          const t0 = (i - 1) / len;
          const t1 = i / len;
          const idx = trailCount * 6;
          this.trailPos[idx] = p0.x;
          this.trailPos[idx + 1] = height - p0.y;
          this.trailPos[idx + 2] = 0;
          this.trailPos[idx + 3] = p1.x;
          this.trailPos[idx + 4] = height - p1.y;
          this.trailPos[idx + 5] = 0;

          const b0 = t0 * t0 * 1.15;
          const b1 = t1 * t1 * 1.85;
          this.trailCol[idx] = rgb[0] * b0;
          this.trailCol[idx + 1] = rgb[1] * b0;
          this.trailCol[idx + 2] = rgb[2] * b0;
          this.trailCol[idx + 3] = rgb[0] * b1;
          this.trailCol[idx + 4] = rgb[1] * b1;
          this.trailCol[idx + 5] = rgb[2] * b1;
          trailCount++;
        }
      }

      if (pointCount < MAX_POINTS) {
        const p3 = pointCount * 3;
        this.sparkPos[p3] = r.x;
        this.sparkPos[p3 + 1] = height - r.y;
        this.sparkPos[p3 + 2] = 0;
        this.sparkCol[p3] = rgb[0] * 1.6 + 0.3;
        this.sparkCol[p3 + 1] = rgb[1] * 1.6 + 0.3;
        this.sparkCol[p3 + 2] = rgb[2] * 1.5 + 0.25;
        this.sparkSize[pointCount] = 22 * dpr;
        this.sparkAlpha[pointCount] = 1.0;
        this.sparkFlare[pointCount] = 0.55;
        pointCount++;
      }
    }

    // 4. Firework burst particles (HDR sparks + motion trails)
    for (const p of state.particles) {
      const ratio = p.age / p.life;
      const alpha = clamp(1 - Math.pow(ratio, 1.55), 0, 1);
      if (alpha < 0.015) continue;

      const zScale = clamp(1 + p.z / 520, 0.62, 1.38);
      const twinkle =
        p.kind === "text"
          ? 0.72 + 0.28 * Math.sin(timeSec * 16 + p.twinklePhase)
          : (p.kind === "willow" || p.kind === "kamuro") && ratio > 0.30
            ? 0.38 + 0.62 * Math.sin(timeSec * 23 + p.twinklePhase)
            : ratio > 0.72
              ? 0.65 + 0.35 * Math.sin(timeSec * 18 + p.twinklePhase)
              : 1;

      const rgbStr =
        p.kind === "text"
          ? ratio > 0.78
            ? p.palette.secondaryRgb
            : p.palette.rgb
          : ratio > 0.64
            ? p.palette.secondaryRgb
            : p.palette.rgb;
      const rgb = this.getRgb(rgbStr);

      // Motion trails
      const hLen = p.history.length;
      if (hLen > 1) {
        const trailGain = (p.kind === "willow" || p.kind === "kamuro" ? 1.15 : 1.05) * alpha * twinkle;
        for (let i = 1; i < hLen && trailCount < MAX_TRAIL_SEGS; i++) {
          const h0 = p.history[i - 1];
          const h1 = p.history[i];
          const ht0 = (i - 1) / hLen;
          const ht1 = i / hLen;
          const idx = trailCount * 6;
          this.trailPos[idx] = h0.x;
          this.trailPos[idx + 1] = height - h0.y;
          this.trailPos[idx + 2] = 0;
          this.trailPos[idx + 3] = h1.x;
          this.trailPos[idx + 4] = height - h1.y;
          this.trailPos[idx + 5] = 0;

          const g0 = ht0 * trailGain;
          const g1 = ht1 * trailGain * 1.18;
          this.trailCol[idx] = rgb[0] * g0;
          this.trailCol[idx + 1] = rgb[1] * g0;
          this.trailCol[idx + 2] = rgb[2] * g0;
          this.trailCol[idx + 3] = rgb[0] * g1;
          this.trailCol[idx + 4] = rgb[1] * g1;
          this.trailCol[idx + 5] = rgb[2] * g1;
          trailCount++;
        }
      }

      // Glowing HDR spark head (balanced luminance so colors stay rich & saturated under bloom!)
      if (pointCount < MAX_POINTS) {
        const p3 = pointCount * 3;
        const isCoreHot = (p.kind === "text" && ratio < 0.35) || ratio < 0.16;
        const headRgb = isCoreHot ? this.getHex(p.palette.core) : rgb;
        const hdrBoost = p.kind === "text" ? 1.55 : isCoreHot ? 1.85 : 1.35;

        this.sparkPos[p3] = p.x;
        this.sparkPos[p3 + 1] = height - p.y;
        this.sparkPos[p3 + 2] = 0;
        this.sparkCol[p3] = headRgb[0] * hdrBoost;
        this.sparkCol[p3 + 1] = headRgb[1] * hdrBoost;
        this.sparkCol[p3 + 2] = headRgb[2] * hdrBoost;

        const baseR = p.size * zScale * (p.kind === "text" ? 6.2 : ratio < 0.22 ? 6.8 : 4.8);
        this.sparkSize[pointCount] = baseR * dpr;
        this.sparkAlpha[pointCount] = alpha * twinkle;
        this.sparkFlare[pointCount] = p.kind === "text" ? 0.38 : ratio < 0.14 ? 0.56 : 0.0;
        pointCount++;
      }
    }

    // Upload GPU buffers & draw ranges
    this.puffGeo.setDrawRange(0, puffCount);
    this.puffGeo.attributes.position.needsUpdate = true;
    this.puffGeo.attributes.aColor.needsUpdate = true;
    this.puffGeo.attributes.aSize.needsUpdate = true;
    this.puffGeo.attributes.aAlpha.needsUpdate = true;

    this.trailGeo.setDrawRange(0, trailCount * 2);
    this.trailGeo.attributes.position.needsUpdate = true;
    this.trailGeo.attributes.aColor.needsUpdate = true;

    this.sparkGeo.setDrawRange(0, pointCount);
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.aColor.needsUpdate = true;
    this.sparkGeo.attributes.aSize.needsUpdate = true;
    this.sparkGeo.attributes.aAlpha.needsUpdate = true;
    this.sparkGeo.attributes.aFlare.needsUpdate = true;
  }

  dispose(): void {
    this.puffGeo.dispose();
    (this.puffPoints.material as THREE.Material).dispose();
    this.trailGeo.dispose();
    (this.trailLines.material as THREE.Material).dispose();
    this.sparkGeo.dispose();
    (this.sparkPoints.material as THREE.Material).dispose();
  }
}
