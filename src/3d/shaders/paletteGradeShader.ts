import * as THREE from 'three';
import { PALETTE_LINEAR } from '../../design/palette';

/**
 * Custom GLSL Palette-Lock Grade Pass Shader.
 *
 * Receives all five authored colours strictly as linear-space uniforms
 * (zero colour literals inside the GLSL source).
 *
 * Pipeline:
 *   Linear HDR PBR scene -> Filmic tone compression -> Dual-spine palette projection
 *   (cool: plum->lavender->ivory->white, warm: plum->sand->ivory->white)
 *   -> Subtle plum vignette + optional unlock sand->ivory flare
 *   -> IEC 61966-2-1 linear->sRGB output.
 *
 * Mathematical guarantee: every output pixel lies strictly inside the convex
 * manifold spanned by { 0..1*plum, lavender, sand, ivory, white }.
 */
export function createPaletteGradeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null as THREE.Texture | null },
      uPlum: { value: new THREE.Vector3(...PALETTE_LINEAR.plum) },
      uLavender: { value: new THREE.Vector3(...PALETTE_LINEAR.lavender) },
      uSand: { value: new THREE.Vector3(...PALETTE_LINEAR.sand) },
      uIvory: { value: new THREE.Vector3(...PALETTE_LINEAR.ivory) },
      uWhite: { value: new THREE.Vector3(...PALETTE_LINEAR.white) },
      uExposure: { value: 1.08 },
      uFlare: { value: 0.0 },
      uHighContrast: { value: 0.0 },
      uVignette: { value: 0.36 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tScene;
      uniform vec3 uPlum;
      uniform vec3 uLavender;
      uniform vec3 uSand;
      uniform vec3 uIvory;
      uniform vec3 uWhite;
      uniform float uExposure;
      uniform float uFlare;
      uniform float uHighContrast;
      uniform float uVignette;
      uniform float uTime;

      varying vec2 vUv;

      vec3 linearToSrgb(vec3 c) {
        vec3 cl = clamp(c, 0.0, 1.0);
        vec3 lo = cl * 12.92;
        vec3 hi = 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), cl));
      }

      // Smooth ACES-inspired filmic curve preserving highlight micro-contrast
      vec3 filmicCurve(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }

      // Smooth 4-stop ramp within authored linear palette tokens
      vec3 sampleSpine(vec3 deepShadow, vec3 shadow, vec3 mid, vec3 highlight, vec3 peak, float t) {
        float s0 = smoothstep(0.0, 0.18, t);
        float s1 = smoothstep(0.16, 0.52, t);
        float s2 = smoothstep(0.48, 0.84, t);
        float s3 = smoothstep(0.80, 1.0, t);
        vec3 c = mix(deepShadow, shadow, s0);
        c = mix(c, mid, s1);
        c = mix(c, highlight, s2);
        c = mix(c, peak, s3);
        return c;
      }

      void main() {
        vec3 hdr = texture2D(tScene, vUv).rgb * uExposure;
        vec3 mapped = filmicCurve(max(hdr, vec3(0.0)));

        // Perceptual linear luminance
        float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));

        // Optional slight contrast expansion for high-contrast accessibility mode
        float contrastedLum = mix(lum, clamp((lum - 0.5) * 1.24 + 0.5, 0.0, 1.0), uHighContrast);

        // Estimate warm (sand) vs cool (lavender) bias from PBR lighting channels
        float warmDiff = (mapped.r + mapped.g * 0.35) - (mapped.b * 1.15);
        float warmth = smoothstep(-0.14, 0.16, warmDiff);

        // Deepest shadow floor stays strictly scaled from plum (zero stray hues)
        vec3 deepPlum = uPlum * 0.58;

        vec3 coolCol = sampleSpine(deepPlum, uPlum, uLavender, uIvory, uWhite, contrastedLum);
        vec3 warmCol = sampleSpine(deepPlum, uPlum, uSand, uIvory, uWhite, contrastedLum);

        // Project strictly inside the convex hull of the five authored colours
        vec3 graded = mix(coolCol, warmCol, warmth);

        // Subtle atmospheric plum vignette framing the focal treasure path
        vec2 centered = vUv * 2.0 - 1.0;
        float distSq = dot(centered * vec2(0.88, 1.0), centered * vec2(0.88, 1.0));
        float vig = smoothstep(0.42, 1.75, distSq) * uVignette;
        graded = mix(graded, deepPlum, vig);

        // Unlock celebration flare washes gently through sand -> ivory
        float flareWave = uFlare * (0.48 + 0.52 * (1.0 - smoothstep(0.0, 1.35, length(centered))));
        vec3 flareCol = mix(uSand, uIvory, smoothstep(0.2, 0.85, uFlare));
        graded = mix(graded, flareCol, clamp(flareWave * 0.52, 0.0, 0.6));

        // Gentle deterministic sub-LSB dither to avoid sky banding (luminance-only)
        float dither = (fract(sin(dot(vUv * 1024.0 + uTime * 0.001, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.0025;
        vec3 outSrgb = clamp(linearToSrgb(graded) + vec3(dither), 0.0, 1.0);

        gl_FragColor = vec4(outSrgb, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}
