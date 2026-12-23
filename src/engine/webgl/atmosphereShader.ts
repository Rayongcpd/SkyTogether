import * as THREE from "three";

export const MAX_ATMO_LIGHTS = 8;

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uUpperTex;
  uniform vec2 uResolution;
  uniform float uHorizonY;
  uniform float uEmissiveBoost;
  uniform int uLightCount;
  uniform vec3 uLightPos[${MAX_ATMO_LIGHTS}]; // x, y (in upper-plane px from bottom), radius
  uniform vec3 uLightCol[${MAX_ATMO_LIGHTS}]; // rgb * intensity

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uUpperTex, vUv);
    vec3 col = tex.rgb;

    // Selective HDR emissive boost tuned conservatively so Moon craters & spire details stay crisp!
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float emissiveMask = smoothstep(0.78, 0.99, luma);
    col *= 1.0 + emissiveMask * uEmissiveBoost;

    // Subtle GPU volumetric Mie atmospheric glow around live firework bursts
    vec2 px = vec2(vUv.x * uResolution.x, vUv.y * uHorizonY);
    vec3 mie = vec3(0.0);
    for (int i = 0; i < ${MAX_ATMO_LIGHTS}; i++) {
      if (i >= uLightCount) break;
      vec2 delta = px - uLightPos[i].xy;
      float r = max(24.0, uLightPos[i].z);
      float dist2 = dot(delta, delta);
      float falloff = exp(-dist2 / (r * r * 0.40));
      mie += uLightCol[i] * falloff * 0.14;
    }

    col += mie * (0.38 + 0.62 * smoothstep(0.05, 0.45, luma));

    // Tiny triangular screen-space dither to prevent 8-bit banding in searchlight haze & sky gradients
    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    col += dither / 255.0;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createAtmosphereMaterial(upperTex: THREE.Texture): THREE.ShaderMaterial {
  const lightPos = Array.from({ length: MAX_ATMO_LIGHTS }, () => new THREE.Vector3());
  const lightCol = Array.from({ length: MAX_ATMO_LIGHTS }, () => new THREE.Vector3());

  return new THREE.ShaderMaterial({
    uniforms: {
      uUpperTex: { value: upperTex },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uHorizonY: { value: 490 },
      uEmissiveBoost: { value: 0.26 },
      uLightCount: { value: 0 },
      uLightPos: { value: lightPos },
      uLightCol: { value: lightCol }
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
}

const FG_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uFgTex;
  uniform float uEmissiveBoost;

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uFgTex, vUv);
    if (tex.a < 0.004) discard;
    vec3 col = tex.rgb;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // Push bright boat cabins, squid boat emerald lights, and krathong candle flames into HDR bloom
    float emissive = smoothstep(0.68, 0.98, luma);
    col *= 1.0 + emissive * uEmissiveBoost;
    gl_FragColor = vec4(col, tex.a);
  }
`;

export function createForegroundMaterial(fgTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uFgTex: { value: fgTex },
      uEmissiveBoost: { value: 0.30 }
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FG_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
}
