import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE_LINEAR } from '../../design/palette';
import { useQuestStore } from '../../state/questStore';
import { TIER_BUDGETS } from '../utils/gpuDetect';

interface ParticleFieldProps {
  isSoftwareGl: boolean;
}

function seeded(i: number): number {
  const x = Math.sin(i * 91.345 + 17.13) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * Pooled sand + lavender + ivory GPU particle system.
 * Drives ambient dust motes, the landing->quest transition burst,
 * and the chest unlock celebration with zero per-frame allocations.
 */
export function ParticleField({ isSoftwareGl }: ParticleFieldProps) {
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const phase = useQuestStore((s) => s.phase);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);

  const count = TIER_BUDGETS[qualityTier].particleCount;
  const burstRef = useRef({ value: 0, phase: 'landing' });

  const { geometry, basePositions, velocities } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    const cSand = PALETTE_LINEAR.sand;
    const cLav = PALETTE_LINEAR.lavender;
    const cIvory = PALETTE_LINEAR.ivory;

    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      const r1 = seeded(i * 3 + 1);
      const r2 = seeded(i * 3 + 2);
      const r3 = seeded(i * 3 + 3);

      const x = (r1 - 0.5) * 24;
      const y = 0.6 + r2 * 9.5;
      const z = (r3 - 0.5) * 22 - 1.5;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
      base[i3] = x;
      base[i3 + 1] = y;
      base[i3 + 2] = z;

      const angle = r1 * Math.PI * 2;
      const spd = 1.4 + r2 * 3.8;
      vels[i3] = Math.cos(angle) * spd;
      vels[i3 + 1] = 0.8 + r3 * 3.4;
      vels[i3 + 2] = Math.sin(angle) * spd;

      const pick = seeded(i * 7 + 19);
      const c = pick < 0.48 ? cSand : pick < 0.84 ? cLav : cIvory;
      colors[i3] = c[0];
      colors[i3 + 1] = c[1];
      colors[i3 + 2] = c[2];

      sizes[i] = 1.0 + r2 * 2.4;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    return { geometry: geo, basePositions: base, velocities: vels };
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2) },
          uOpacity: { value: 0.78 },
        },
        vertexShader: /* glsl */ `
          attribute float aSize;
          varying vec3 vColor;
          uniform float uPixelRatio;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(aSize * uPixelRatio * (52.0 / max(1.0, -mvPosition.z)), 2.0, 22.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec3 vColor;
          uniform float uOpacity;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.06, d);
            gl_FragColor = vec4(vColor, soft * uOpacity);
          }
        `,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [isSoftwareGl],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const b = burstRef.current;

    if (b.phase !== phase) {
      b.phase = phase;
      if (phase === 'transitioning' || phase === 'unlocking' || phase === 'unlocked') {
        b.value = 1.0;
      }
    }
    b.value = Math.max(0, b.value - dt * (phase === 'unlocked' ? 0.28 : 0.7));

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const originZ = phase === 'landing' ? 3.5 : -2.6;
    const burstAmt = reducedMotion ? 0 : b.value;

    if (!reducedMotion) {
      for (let i = 0; i < count; i += 1) {
        const i3 = i * 3;
        const driftX = Math.sin(t * 0.35 + i * 0.17) * 0.45;
        const driftY = Math.cos(t * 0.28 + i * 0.23) * 0.35;
        const driftZ = Math.sin(t * 0.22 + i * 0.11) * 0.4;

        if (burstAmt > 0.01) {
          const progress = 1.0 - burstAmt;
          const bx = velocities[i3] * progress * 1.9;
          const by = 1.8 + velocities[i3 + 1] * progress * 2.1;
          const bz = originZ + velocities[i3 + 2] * progress * 1.6;
          arr[i3] = THREE.MathUtils.lerp(basePositions[i3] + driftX, bx, burstAmt * 0.85);
          arr[i3 + 1] = THREE.MathUtils.lerp(basePositions[i3 + 1] + driftY, by, burstAmt * 0.85);
          arr[i3 + 2] = THREE.MathUtils.lerp(basePositions[i3 + 2] + driftZ, bz, burstAmt * 0.85);
        } else {
          arr[i3] = basePositions[i3] + driftX;
          arr[i3 + 1] = basePositions[i3 + 1] + driftY;
          arr[i3 + 2] = basePositions[i3 + 2] + driftZ;
        }
      }
      posAttr.needsUpdate = true;
    }

    material.uniforms.uOpacity.value = reducedMotion ? 0.35 : 0.65 + burstAmt * 0.3;
  });

  return <points name="palette-particle-field" geometry={geometry} material={material} frustumCulled={false} />;
}
