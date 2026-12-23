import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { DestinationConfig, QualityLevel, WaterLightSource } from "../../types";
import type { FireworksGpuState } from "../fireworksEngine";
import { createAtmosphereMaterial, createForegroundMaterial, MAX_ATMO_LIGHTS } from "./atmosphereShader";
import { createWaterMaterial, MAX_WATER_LIGHTS } from "./waterShader";
import { getWebGLQualityProfile, parseHexColor, parseRgbString, type WebGLQualityProfile } from "./config";
import { WebGLFireworksLayer } from "./fireworks3D";

export interface WebGLFrameParams {
  dest: DestinationConfig;
  timeSec: number;
  moonX: number;
  moonR: number;
  waterLights: WaterLightSource[];
  gpuState: FireworksGpuState;
  hasForeground: boolean;
  shakeX: number;
  shakeY: number;
}

/**
 * Three.js 2.5D HDR WebGL Rendering Engine:
 * - Selective HDR emissive boost + volumetric Mie burst glow on sky/landmarks
 * - Zero-allocation pre-allocated GPU HDR fireworks (Points + LineSegments + Smoke)
 * - Live HalfFloat planar reflection RenderTarget + multi-octave 3D wave-normal Fresnel water shader
 * - EffectComposer with UnrealBloomPass + ACESFilmicToneMapping + OutputPass
 */
export class WebGLEngine {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private reflectionRT: THREE.WebGLRenderTarget;

  private mainScene = new THREE.Scene();
  private mainCamera = new THREE.OrthographicCamera(0, 1280, 720, 0, -100, 100);
  private reflectionCamera = new THREE.OrthographicCamera(0, 1280, 720, 230, -100, 100);

  private upperCanvas: HTMLCanvasElement;
  private upperCtx: CanvasRenderingContext2D;
  private upperTexture: THREE.CanvasTexture;
  private upperMat: THREE.ShaderMaterial;
  private upperMesh: THREE.Mesh;

  private fgCanvas: HTMLCanvasElement;
  private fgCtx: CanvasRenderingContext2D;
  private fgTexture: THREE.CanvasTexture;
  private fgMat: THREE.ShaderMaterial;
  private fgMesh: THREE.Mesh;

  private waterMat: THREE.ShaderMaterial;
  private waterMesh: THREE.Mesh;

  private fireworksLayer: WebGLFireworksLayer;

  private height = 720;
  private horizonY = 490;
  private dpr = 1;
  private offscreenDpr = 1;
  private profile: WebGLQualityProfile = getWebGLQualityProfile("high");

  private constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.00;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = true;

    // 1. Offscreen 2D canvases wrapped in sRGB CanvasTextures
    this.upperCanvas = document.createElement("canvas");
    const uCtx = this.upperCanvas.getContext("2d");
    if (!uCtx) throw new Error("Unable to create upper 2D canvas context");
    this.upperCtx = uCtx;
    this.upperTexture = new THREE.CanvasTexture(this.upperCanvas);
    this.upperTexture.colorSpace = THREE.SRGBColorSpace;
    this.upperTexture.minFilter = THREE.LinearFilter;
    this.upperTexture.magFilter = THREE.LinearFilter;
    this.upperTexture.generateMipmaps = false;

    this.fgCanvas = document.createElement("canvas");
    const fCtx = this.fgCanvas.getContext("2d");
    if (!fCtx) throw new Error("Unable to create foreground 2D canvas context");
    this.fgCtx = fCtx;
    this.fgTexture = new THREE.CanvasTexture(this.fgCanvas);
    this.fgTexture.colorSpace = THREE.SRGBColorSpace;
    this.fgTexture.minFilter = THREE.LinearFilter;
    this.fgTexture.magFilter = THREE.LinearFilter;
    this.fgTexture.generateMipmaps = false;

    // 2. Live HalfFloat reflection RenderTarget (upper scene + GPU HDR fireworks)
    this.reflectionRT = new THREE.WebGLRenderTarget(512, 256, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false
    });

    // 3. Quads in Y-up orthographic space
    const quadGeo = new THREE.PlaneGeometry(1, 1);

    this.upperMat = createAtmosphereMaterial(this.upperTexture);
    this.upperMesh = new THREE.Mesh(quadGeo, this.upperMat);
    this.upperMesh.frustumCulled = false;
    this.upperMesh.renderOrder = 0;
    this.mainScene.add(this.upperMesh);

    this.waterMat = createWaterMaterial(this.reflectionRT.texture);
    this.waterMesh = new THREE.Mesh(quadGeo, this.waterMat);
    this.waterMesh.frustumCulled = false;
    this.waterMesh.renderOrder = 4;
    this.mainScene.add(this.waterMesh);

    this.fireworksLayer = new WebGLFireworksLayer();
    this.mainScene.add(this.fireworksLayer.group);

    this.fgMat = createForegroundMaterial(this.fgTexture);
    this.fgMesh = new THREE.Mesh(quadGeo, this.fgMat);
    this.fgMesh.frustumCulled = false;
    this.fgMesh.renderOrder = 5;
    this.mainScene.add(this.fgMesh);

    // 4. HDR Post-Processing Composer (HalfFloatType target preserves >1.0 luminance!)
    const composerRT = new THREE.WebGLRenderTarget(1280, 720, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false
    });
    this.composer = new EffectComposer(this.renderer, composerRT);
    this.composer.addPass(new RenderPass(this.mainScene, this.mainCamera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.72, 0.52, 0.72);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  /**
   * Safely create a WebGLEngine. Returns null if WebGL is unavailable so caller
   * can fall back seamlessly to the Canvas 2D renderer.
   */
  static create(canvas: HTMLCanvasElement): WebGLEngine | null {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false
      });
      return new WebGLEngine(renderer);
    } catch {
      return null;
    }
  }

  getOffscreenDpr(): number {
    return this.offscreenDpr;
  }

  getUpperContext(): CanvasRenderingContext2D {
    return this.upperCtx;
  }

  getForegroundContext(): CanvasRenderingContext2D {
    return this.fgCtx;
  }

  configure(width: number, height: number, horizonY: number, quality: QualityLevel): void {
    this.height = height;
    this.horizonY = horizonY;
    this.profile = getWebGLQualityProfile(quality);

    this.dpr = Math.min(window.devicePixelRatio || 1, this.profile.maxDpr);
    this.offscreenDpr = Math.min(window.devicePixelRatio || 1, this.profile.offscreenMaxDpr);

    // Renderer & composer size
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(width, height);

    // Offscreen 2D canvas sizes
    this.upperCanvas.width = Math.max(1, Math.floor(width * this.offscreenDpr));
    this.upperCanvas.height = Math.max(1, Math.floor(horizonY * this.offscreenDpr));
    this.upperCtx.setTransform(this.offscreenDpr, 0, 0, this.offscreenDpr, 0, 0);

    this.fgCanvas.width = Math.max(1, Math.floor(width * this.offscreenDpr));
    this.fgCanvas.height = Math.max(1, Math.floor(height * this.offscreenDpr));
    this.fgCtx.setTransform(this.offscreenDpr, 0, 0, this.offscreenDpr, 0, 0);

    // Reflection render target resolution
    const rw = Math.max(160, Math.floor(width * this.profile.reflectionScale));
    const rh = Math.max(96, Math.floor(horizonY * this.profile.reflectionScale));
    this.reflectionRT.setSize(rw, rh);

    // Bloom pass tuning
    this.bloomPass.enabled = this.profile.bloomEnabled;
    this.bloomPass.strength = this.profile.bloomStrength;
    this.bloomPass.radius = this.profile.bloomRadius;
    this.bloomPass.threshold = this.profile.bloomThreshold;
    this.bloomPass.resolution.set(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));

    // Orthographic cameras (Y-up: worldY = height - screenY)
    this.mainCamera.left = 0;
    this.mainCamera.right = width;
    this.mainCamera.top = height;
    this.mainCamera.bottom = 0;
    this.mainCamera.updateProjectionMatrix();

    this.reflectionCamera.left = 0;
    this.reflectionCamera.right = width;
    this.reflectionCamera.top = height;
    this.reflectionCamera.bottom = height - horizonY;
    this.reflectionCamera.updateProjectionMatrix();

    // Place scene quads cleanly
    const seaH = Math.max(1, height - horizonY);

    this.upperMesh.position.set(width * 0.5, height - horizonY * 0.5, -10);
    this.upperMesh.scale.set(width, horizonY, 1);

    this.waterMesh.position.set(width * 0.5, seaH * 0.5, -5);
    this.waterMesh.scale.set(width, seaH, 1);

    this.fgMesh.position.set(width * 0.5, height * 0.5, 5);
    this.fgMesh.scale.set(width, height, 1);

    // Shared static shader uniforms
    this.upperMat.uniforms.uResolution.value.set(width, height);
    this.upperMat.uniforms.uHorizonY.value = horizonY;

    this.waterMat.uniforms.uResolution.value.set(width, height);
    this.waterMat.uniforms.uSeaHeight.value = seaH;
    this.waterMat.uniforms.uOctaves.value = this.profile.waveOctaves;
  }

  renderFrame(params: WebGLFrameParams): void {
    const { dest, timeSec, moonX, moonR, waterLights, gpuState, hasForeground, shakeX, shakeY } = params;

    // 1. Upload offscreen 2D sky+landmark texture
    this.upperTexture.needsUpdate = true;

    // 2. Update upper-scene HDR Mie volumetric burst lights
    const atmoCount = Math.min(gpuState.activeLights.length, MAX_ATMO_LIGHTS);
    this.upperMat.uniforms.uLightCount.value = atmoCount;
    const atmoPos = this.upperMat.uniforms.uLightPos.value as THREE.Vector3[];
    const atmoCol = this.upperMat.uniforms.uLightCol.value as THREE.Vector3[];
    for (let i = 0; i < atmoCount; i++) {
      const l = gpuState.activeLights[i];
      const rgb = parseRgbString(l.rgb);
      // Y inside upper plane: 0 at horizonY, horizonY at top
      atmoPos[i].set(l.x, this.horizonY - l.y, l.radius);
      atmoCol[i].set(rgb[0] * l.intensity, rgb[1] * l.intensity, rgb[2] * l.intensity);
    }

    // 3. Sync zero-allocation GPU HDR fireworks
    this.fireworksLayer.sync(gpuState, this.height, timeSec, this.dpr);

    // 4. Camera shake applied smoothly to main camera (reflection keeps crisp horizon)
    this.mainCamera.position.set(-shakeX, shakeY, 0);
    this.mainCamera.updateMatrixWorld();

    // 5. Reflection Pass: render upper atmosphere + GPU HDR fireworks into HalfFloat reflectionRT
    this.waterMesh.visible = false;
    this.fgMesh.visible = false;
    this.renderer.setRenderTarget(this.reflectionRT);
    this.renderer.clear();
    this.renderer.render(this.mainScene, this.reflectionCamera);
    this.renderer.setRenderTarget(null);
    this.waterMesh.visible = true;

    // 6. Update GLSL 3D wave-normal water shader uniforms
    const wu = this.waterMat.uniforms;
    wu.uTime.value = timeSec;
    wu.uWaveAmp.value = dest.water.waveAmplitude;
    wu.uWaveFreq.value = dest.water.waveFrequency;
    wu.uClarity.value = dest.water.reflectionClarity;
    wu.uMoonPos.value.set(moonX, 0);
    wu.uMoonRadius.value = moonR;

    const wc = wu.uWaterColors.value as THREE.Vector3[];
    for (let i = 0; i < 4; i++) {
      const [r, g, b] = parseHexColor(dest.water.colors[i]);
      wc[i].set(r, g, b);
    }
    const [sr, sg, sb] = parseRgbString(dest.water.shimmerRgb);
    wu.uShimmerColor.value.set(sr, sg, sb);

    // Prioritize strongest water lights when capped at MAX_WATER_LIGHTS
    const sortedLights =
      waterLights.length <= MAX_WATER_LIGHTS
        ? waterLights
        : [...waterLights].sort((a, b) => b.intensity - a.intensity).slice(0, MAX_WATER_LIGHTS);

    wu.uLightCount.value = sortedLights.length;
    const lxArr = wu.uLightX.value as number[];
    const lcArr = wu.uLightColor.value as THREE.Vector3[];
    const lmArr = wu.uLightMeta.value as THREE.Vector4[];
    for (let i = 0; i < sortedLights.length; i++) {
      const wl = sortedLights[i];
      const [r, g, b] = parseRgbString(wl.rgb);
      lxArr[i] = wl.x;
      lcArr[i].set(r, g, b);
      lmArr[i].set(wl.intensity, wl.spread, wl.reach, wl.startDepth ?? 0);
    }

    // 7. Foreground layer visibility & texture upload
    this.fgMesh.visible = hasForeground;
    if (hasForeground) {
      this.fgTexture.needsUpdate = true;
    }

    // 8. Final HDR Render (with UnrealBloomPass + ACESFilmicToneMapping on Medium/High)
    this.renderNow();
  }

  /**
   * Synchronously present the current main scene (also used right before PNG snapshot capture).
   */
  renderNow(): void {
    if (this.profile.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.mainScene, this.mainCamera);
    }
  }

  dispose(): void {
    this.fireworksLayer.dispose();
    this.upperTexture.dispose();
    this.fgTexture.dispose();
    this.upperMat.dispose();
    this.fgMat.dispose();
    this.waterMat.dispose();
    this.upperMesh.geometry.dispose();
    this.reflectionRT.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
