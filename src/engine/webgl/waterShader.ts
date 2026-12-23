import * as THREE from "three";

export const MAX_WATER_LIGHTS = 16;

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uReflectionTex;
  uniform vec2 uResolution;
  uniform float uSeaHeight;
  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uClarity;
  uniform vec3 uWaterColors[4];
  uniform vec3 uShimmerColor;
  uniform vec2 uMoonPos;
  uniform float uMoonRadius;
  uniform int uOctaves;

  uniform int uLightCount;
  uniform float uLightX[${MAX_WATER_LIGHTS}];
  uniform vec3 uLightColor[${MAX_WATER_LIGHTS}];
  uniform vec4 uLightMeta[${MAX_WATER_LIGHTS}]; // x=intensity, y=spread(px), z=reach(0..1), w=startDepth(0..1)

  varying vec2 vUv;

  // Smooth continuous multi-octave horizontal water swells (NO floor() grid cells, NO diagonal ribbons!)
  vec2 computeWaveNormal(vec2 px, float depth) {
    float persp = 1.0 / (0.12 + depth * 1.15);
    float wx = px.x * (0.0085 + uWaveFreq * 0.012);
    float wy = depth * (34.0 + uWaveFreq * 62.0) * pow(persp, 0.42);
    float nx = 0.0;
    float ny = 0.0;

    float freq = 1.0;
    float amp = 1.0;
    float speed = 1.25;
    for (int i = 0; i < 4; i++) {
      if (i >= uOctaves) break;
      float phase = uTime * speed + float(i) * 2.17;
      // Primarily horizontal wave fronts with gentle phase variation across X
      float a = wy * freq + sin(wx * freq * 1.15 + float(i) * 1.4) * 1.35 - phase;
      float b = wy * freq * 1.18 - cos(wx * freq * 0.85 + phase * 0.55) * 1.10 + phase * 0.7;
      nx += (cos(a + wx * 0.6) * 0.52 - cos(b - wx * 0.5) * 0.48) * amp;
      ny += (sin(a) * 0.58 + sin(b) * 0.42) * amp;
      freq *= 1.88;
      amp *= 0.48;
      speed *= 1.18;
    }
    return vec2(nx, ny);
  }

  float specularGlint(float pxX, float depth, float lightX, float spread, float reach, float startDepth, vec2 wn) {
    if (depth < startDepth) return 0.0;
    float u = (depth - startDepth) / max(0.08, reach * (1.0 - startDepth * 0.65));
    if (u < 0.0 || u > 1.0) return 0.0;

    float env = max(10.0, spread * (0.28 + u * 0.92));
    float dx = (pxX - (lightX + wn.x * (uWaveAmp * 1.15 + depth * uWaveAmp * 2.6))) / env;
    float horiz = exp(-dx * dx * 2.5);

    // Smooth organic horizontal shimmer facets (continuous trig waves, zero rectangular stepping!)
    float ripple1 = sin(depth * (105.0 + uWaveFreq * 95.0) - uTime * 2.1 + pxX * 0.012 + wn.x * 1.8);
    float ripple2 = sin(depth * (178.0 + uWaveFreq * 110.0) + uTime * 1.7 - pxX * 0.023 + wn.y * 2.2);
    float facet = smoothstep(-0.15, 0.96, ripple1 * 0.6 + ripple2 * 0.4);
    float sparkle = pow(max(0.0, ripple1 * 0.5 + 0.5) * max(0.0, ripple2 * 0.5 + 0.5), 2.4);

    float fade = pow(1.0 - u, 1.38);
    return horiz * fade * (0.10 + facet * 0.28 + sparkle * 0.58);
  }

  void main() {
    float depth = 1.0 - vUv.y; // 0 = horizon shoreline, 1 = bottom edge
    vec2 px = vec2(vUv.x * uResolution.x, depth * uSeaHeight);

    // 1. Rich nocturnal deep Fresnel water absorption gradient
    vec3 baseCol = mix(uWaterColors[0], uWaterColors[1], smoothstep(0.0, 0.28, depth));
    baseCol = mix(baseCol, uWaterColors[2], smoothstep(0.24, 0.68, depth));
    baseCol = mix(baseCol, uWaterColors[3], smoothstep(0.62, 1.0, depth));

    // 2. Smooth multi-octave wave normal perturbation
    vec2 wn = computeWaveNormal(px, depth);
    float distScaleX = (uWaveAmp * 0.0014) * (0.28 + depth * 1.45);
    float distScaleY = (uWaveAmp * 0.0018) * (0.24 + depth * 1.20);

    vec2 refUv = vec2(
      clamp(vUv.x + wn.x * distScaleX, 0.002, 0.998),
      clamp(pow(depth, 0.94) * 1.04 + wn.y * distScaleY, 0.002, 0.996)
    );

    // Soft horizontal reflection blur (natural ripple diffusion without blocking)
    float blur = (0.0008 + depth * 0.0032) * (1.0 + uWaveAmp * 0.08);
    vec3 refl = texture2D(uReflectionTex, refUv).rgb * 0.44;
    refl += texture2D(uReflectionTex, vec2(clamp(refUv.x + blur, 0.002, 0.998), refUv.y)).rgb * 0.22;
    refl += texture2D(uReflectionTex, vec2(clamp(refUv.x - blur, 0.002, 0.998), refUv.y)).rgb * 0.22;
    refl += texture2D(uReflectionTex, vec2(clamp(refUv.x + blur * 2.0, 0.002, 0.998), refUv.y)).rgb * 0.06;
    refl += texture2D(uReflectionTex, vec2(clamp(refUv.x - blur * 2.0, 0.002, 0.998), refUv.y)).rgb * 0.06;

    // Roll off extreme HDR brightness inside water reflection so fireworks reflect in rich color, NOT milky white!
    vec3 reflRich = refl / (vec3(1.0) + max(vec3(0.0), refl - 0.55) * 0.85);

    // Physical Fresnel curve tuned for dark nocturnal water contrast
    float fresnel = mix(0.16, 0.62, pow(1.0 - depth, 1.38)) * uClarity;
    vec3 col = mix(baseCol, reflRich * 0.78, clamp(fresnel, 0.12, 0.58));

    // Gentle darkening depth veil toward foreground bottom
    float depthVeil = smoothstep(0.28, 1.0, depth) * 0.52;
    col = mix(col, uWaterColors[3], depthVeil);

    // 3. Natural dark shoreline contact AO shadow (zero hard horizontal seam)
    float contactAO = smoothstep(0.0, 0.032, depth);
    col *= mix(0.58, 1.0, contactAO);
    float microSheen = (1.0 - smoothstep(0.0, 0.014, depth)) * 0.04;
    col += uShimmerColor * microSheen;

    // 4. Controlled organic specular glitter columns (Moon + Landmarks + Live Fireworks)
    float moonSpec = specularGlint(px.x, depth, uMoonPos.x, uMoonRadius * 1.9, 0.88, 0.0, wn);
    col += vec3(0.86, 0.92, 1.0) * moonSpec * 0.22;

    for (int i = 0; i < ${MAX_WATER_LIGHTS}; i++) {
      if (i >= uLightCount) break;
      vec4 meta = uLightMeta[i];
      float sp = specularGlint(px.x, depth, uLightX[i], meta.y, meta.z, meta.w, wn);
      float dxPool = (px.x - uLightX[i]) / max(18.0, meta.y * 1.35);
      float dyPool = (depth - meta.w) / max(0.08, meta.z * 0.36);
      float pool = depth >= meta.w ? exp(-(dxPool * dxPool + dyPool * dyPool) * 1.9) : 0.0;
      col += uLightColor[i] * (sp * meta.x * 0.24 + pool * meta.x * 0.075);
    }

    // 5. Delicate smooth horizontal moonlit surface wave glints (no diagonal ribbons!)
    float rippleLine = sin(depth * (140.0 + uWaveFreq * 110.0) - uTime * 1.65 + sin(px.x * 0.014 + depth * 12.0) * 2.2);
    float envelope = 0.5 + 0.5 * sin(px.x * 0.022 + uTime * 0.45 + depth * 18.0);
    float subtleGlint = smoothstep(0.86, 0.995, rippleLine) * smoothstep(0.45, 0.95, envelope) * (1.0 - depth * 0.52) * 0.032;
    col += uShimmerColor * subtleGlint;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createWaterMaterial(reflectionTex: THREE.Texture): THREE.ShaderMaterial {
  const waterColors = [
    new THREE.Vector3(0.04, 0.12, 0.20),
    new THREE.Vector3(0.02, 0.08, 0.15),
    new THREE.Vector3(0.01, 0.04, 0.09),
    new THREE.Vector3(0.004, 0.015, 0.04)
  ];
  const lightX = new Array<number>(MAX_WATER_LIGHTS).fill(0);
  const lightColor = Array.from({ length: MAX_WATER_LIGHTS }, () => new THREE.Vector3());
  const lightMeta = Array.from({ length: MAX_WATER_LIGHTS }, () => new THREE.Vector4());

  return new THREE.ShaderMaterial({
    uniforms: {
      uReflectionTex: { value: reflectionTex },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uSeaHeight: { value: 230 },
      uTime: { value: 0 },
      uWaveAmp: { value: 3.5 },
      uWaveFreq: { value: 0.24 },
      uClarity: { value: 0.72 },
      uWaterColors: { value: waterColors },
      uShimmerColor: { value: new THREE.Vector3(0.6, 0.78, 0.92) },
      uMoonPos: { value: new THREE.Vector2(900, 120) },
      uMoonRadius: { value: 24 },
      uOctaves: { value: 4 },
      uLightCount: { value: 0 },
      uLightX: { value: lightX },
      uLightColor: { value: lightColor },
      uLightMeta: { value: lightMeta }
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
}
