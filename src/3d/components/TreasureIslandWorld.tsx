import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  PALETTE_LINEAR,
  mixPaletteInt,
  scalePaletteHex,
} from '../../design/palette';
import { TIER_BUDGETS, type QualityTier } from '../utils/gpuDetect';
import type { ProceduralTextureSet } from '../textures/proceduralTextures';
import { useQuestStore } from '../../state/questStore';

interface TreasureIslandWorldProps {
  textures: ProceduralTextureSet;
  qualityTier: QualityTier;
  isSoftwareGl: boolean;
}

/** Deterministic PRNG so world layout is consistent across reloads and tiers. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Analytic island ground height so props seat flush with zero floating. */
export function groundHeightAt(x: number, z: number): number {
  const distSq = x * x + (z + 2.5) * (z + 2.5);
  const centralMound = Math.exp(-distSq / 185) * 1.45;
  const ridge = Math.sin(x * 0.14) * Math.cos(z * 0.12) * 0.28;
  const pathFlatten = Math.exp(-(x * x) / 14) * Math.exp(-Math.pow((z - 1.5) / 12, 2));
  const raw = centralMound + ridge - 0.55;
  return THREE.MathUtils.lerp(raw, 0.25, pathFlatten * 0.85);
}

export function TreasureIslandWorld({
  textures,
  qualityTier,
  isSoftwareGl,
}: TreasureIslandWorldProps) {
  const { scene, gl } = useThree();
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const phase = useQuestStore((s) => s.phase);
  const budget = TIER_BUDGETS[qualityTier];

  // Zero-dependency procedural studio environment map for crisp PBR metalness reflections
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const envRT = pmrem.fromScene(env, 0.04);
    scene.environment = envRT.texture;
    env.dispose();
    pmrem.dispose();
    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene]);

  // Horizon-matched plum fog & background
  const plumBgColor = useMemo(() => scalePaletteHex('plum', 0.86), []);
  const fogColor = useMemo(() => mixPaletteInt('plum', 'lavender', 0.14), []);

  // Island terrain geometry displaced via groundHeightAt
  const terrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(86, 86, 58, 58);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, groundHeightAt(x, z));
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  // Curved stepping stone path leading along Z toward the chest at (0, _, -3.6)
  const stonePositions = useMemo(() => {
    const arr: Array<{ x: number; y: number; z: number; sx: number; sz: number; rotY: number }> = [];
    for (let i = 0; i < 11; i += 1) {
      const z = 8.4 - i * 1.02;
      const x = Math.sin(i * 0.62) * 0.48;
      const y = groundHeightAt(x, z) + 0.04;
      const sx = 1.45 - (i % 2) * 0.18;
      const sz = 0.72 + (i % 3) * 0.08;
      const rotY = Math.sin(i * 1.1) * 0.14;
      arr.push({ x, y, z, sx, sz, rotY });
    }
    return arr;
  }, []);

  // Instanced coastal rocks & outcrops around the perimeter (natural boundary)
  const rockGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 1), []);
  const rockMeshRef = useRef<THREE.InstancedMesh>(null);
  const rockData = useMemo(() => {
    const rand = mulberry32(2089);
    const list: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rx: number;
      ry: number;
      rz: number;
      tint: number;
    }> = [];
    for (let i = 0; i < budget.rockInstances; i += 1) {
      const angle = (i / budget.rockInstances) * Math.PI * 2 + (rand() - 0.5) * 0.3;
      const radius = 8.5 + rand() * 16;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius - 2.0;
      const y = groundHeightAt(x, z) - 0.2;
      const base = 0.65 + rand() * 1.85;
      list.push({
        x,
        y,
        z,
        sx: base * (0.85 + rand() * 0.3),
        sy: base * (0.55 + rand() * 0.55),
        sz: base * (0.85 + rand() * 0.3),
        rx: rand() * 0.4,
        ry: rand() * Math.PI * 2,
        rz: rand() * 0.3,
        tint: mixPaletteInt('plum', rand() > 0.5 ? 'sand' : 'lavender', 0.25 + rand() * 0.45),
      });
    }
    return list;
  }, [budget.rockInstances]);

  useEffect(() => {
    const mesh = rockMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    rockData.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.sx, d.sy, d.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(d.tint);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [rockData]);

  // Instanced foliage tufts (desaturated lavender / sand / plum values)
  const grassGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.11, 0.72, 4, 1);
    g.translate(0, 0.36, 0);
    return g;
  }, []);
  const grassMeshRef = useRef<THREE.InstancedMesh>(null);
  const grassData = useMemo(() => {
    const rand = mulberry32(8902);
    const items: Array<{ x: number; y: number; z: number; s: number; rotY: number; tilt: number; tint: number }> = [];
    let count = 0;
    let guard = 0;
    while (count < budget.grassInstances && guard < budget.grassInstances * 6) {
      guard += 1;
      const x = (rand() - 0.5) * 26;
      const z = (rand() - 0.5) * 24 - 1.5;
      // Keep the stepping stone path & pedestal area open
      if (Math.abs(x) < 2.3 && z > -6.2 && z < 9.2) continue;
      const dist = Math.hypot(x, z + 2.5);
      if (dist > 14.5) continue;
      const y = groundHeightAt(x, z) - 0.04;
      items.push({
        x,
        y,
        z,
        s: 0.7 + rand() * 0.85,
        rotY: rand() * Math.PI * 2,
        tilt: (rand() - 0.5) * 0.25,
        tint: mixPaletteInt(
          rand() > 0.45 ? 'lavender' : 'plum',
          'sand',
          0.22 + rand() * 0.48,
        ),
      });
      count += 1;
    }
    return items;
  }, [budget.grassInstances]);

  useEffect(() => {
    const mesh = grassMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    grassData.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.tilt, d.rotY, d.tilt * 0.5);
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(d.tint);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [grassData]);

  // Volumetric-style sunbeam shaft shader (palette uniforms only, zero literals)
  const shaftMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uSand: { value: new THREE.Vector3(...PALETTE_LINEAR.sand) },
          uIvory: { value: new THREE.Vector3(...PALETTE_LINEAR.ivory) },
          uLavender: { value: new THREE.Vector3(...PALETTE_LINEAR.lavender) },
          uTime: { value: 0 },
          uIntensity: { value: 0.14 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform vec3 uSand;
          uniform vec3 uIvory;
          uniform vec3 uLavender;
          uniform float uTime;
          uniform float uIntensity;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float fresnel = pow(max(0.0, abs(dot(vNormal, vViewDir))), 1.7);
            float vertFade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
            float shimmer = 0.85 + 0.15 * sin(vUv.x * 12.566 + uTime * 0.45);
            vec3 col = mix(uSand, uIvory, vUv.y * 0.65);
            col = mix(col, uLavender, (1.0 - vUv.y) * 0.2);
            float alpha = fresnel * vertFade * shimmer * uIntensity;
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );

  // Subtle shimmering sea plane surrounding the island
  const seaMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: mixPaletteInt('plum', 'lavender', 0.28),
        roughness: 0.24,
        metalness: 0.62,
        envMapIntensity: 1.05,
      }),
    [],
  );

  // Standing rune monolith positions flanking the sanctuary approach
  const monoliths = useMemo(
    () => [
      { x: -4.2, z: 3.1, h: 3.2, rotY: 0.42 },
      { x: 4.3, z: 2.8, h: 2.9, rotY: -0.38 },
      { x: -5.1, z: -2.2, h: 4.4, rotY: 0.64 },
      { x: 5.2, z: -2.4, h: 4.1, rotY: -0.62 },
    ],
    [],
  );

  const skyDomeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uPlum: { value: new THREE.Vector3(...PALETTE_LINEAR.plum) },
          uLavender: { value: new THREE.Vector3(...PALETTE_LINEAR.lavender) },
          uSand: { value: new THREE.Vector3(...PALETTE_LINEAR.sand) },
          uIvory: { value: new THREE.Vector3(...PALETTE_LINEAR.ivory) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldDir;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldDir = normalize(wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform vec3 uPlum;
          uniform vec3 uLavender;
          uniform vec3 uSand;
          uniform vec3 uIvory;
          varying vec3 vWorldDir;
          void main() {
            float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 horizon = mix(uPlum, uLavender, 0.46);
            vec3 zenith = uPlum * 0.72;
            vec3 col = mix(horizon, zenith, smoothstep(0.45, 0.92, h));
            // Subtle warm sand sun glow behind the treasure chest
            vec3 sunDir = normalize(vec3(0.32, 0.34, -0.88));
            float sunHalo = pow(max(0.0, dot(vWorldDir, sunDir)), 10.0);
            float sunCore = pow(max(0.0, dot(vWorldDir, sunDir)), 96.0);
            col = mix(col, uSand, sunHalo * 0.48);
            col = mix(col, uIvory, sunCore * 0.65);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );

  // Dispose geometries & custom materials on unmount
  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      rockGeo.dispose();
      grassGeo.dispose();
      shaftMaterial.dispose();
      seaMaterial.dispose();
      skyDomeMat.dispose();
    };
  }, [terrainGeo, rockGeo, grassGeo, shaftMaterial, seaMaterial, skyDomeMat]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    shaftMaterial.uniforms.uTime.value = reducedMotion ? 0 : t;
    shaftMaterial.uniforms.uIntensity.value =
      phase === 'unlocked' ? 0.22 : phase === 'unlocking' ? 0.26 : 0.13;
  });

  const shadowsOn = budget.shadowsEnabled && !isSoftwareGl;

  return (
    <group name="treasure-island-world">
      <color attach="background" args={[plumBgColor]} />
      <fogExp2 attach="fog" args={[fogColor, 0.026]} />

      {/* Atmospheric palette-locked sky dome */}
      <mesh name="sky-dome" material={skyDomeMat}>
        <sphereGeometry args={[72, 24, 16]} />
      </mesh>

      {/* Warm sand daylight key light + cool lavender sky/ground hemisphere + rim */}
      <hemisphereLight
        args={[
          mixPaletteInt('lavender', 'ivory', 0.32),
          scalePaletteHex('plum', 0.9),
          0.95,
        ]}
      />
      <directionalLight
        position={[11, 16, 8]}
        intensity={2.4}
        color={mixPaletteInt('sand', 'ivory', 0.58)}
        castShadow={shadowsOn}
        shadow-mapSize={[budget.shadowMapSize, budget.shadowMapSize]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={1}
        shadow-camera-far={44}
        shadow-bias={-0.0005}
        shadow-normalBias={0.025}
      />
      <directionalLight
        position={[-9, 8, -11]}
        intensity={0.95}
        color={mixPaletteInt('lavender', 'ivory', 0.45)}
      />

      {/* Sculpted Island Terrain */}
      <mesh
        name="island-terrain"
        geometry={terrainGeo}
        receiveShadow={shadowsOn}
      >
        <meshStandardMaterial
          map={textures.terrainAlbedo}
          bumpMap={textures.terrainBump}
          bumpScale={0.14}
          roughness={0.88}
          metalness={0.06}
        />
      </mesh>

      {/* Surrounding calm sea plane */}
      <mesh
        name="surrounding-sea"
        position={[0, -0.35, -2]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={seaMaterial}
      >
        <circleGeometry args={[68, 48]} />
      </mesh>

      {/* Mossy Sand-Toned Stone Path */}
      <group name="stepping-stone-path">
        {stonePositions.map((st, idx) => (
          <mesh
            key={`stone-${idx}`}
            position={[st.x, st.y, st.z]}
            rotation={[0, st.rotY, 0]}
            castShadow={shadowsOn}
            receiveShadow={shadowsOn}
          >
            <cylinderGeometry args={[st.sx * 0.52, st.sx * 0.58, 0.18, 7]} />
            <meshStandardMaterial
              map={textures.stoneAlbedo}
              bumpMap={textures.stoneBump}
              bumpScale={0.08}
              roughnessMap={textures.stoneRoughness}
              roughness={0.82}
              metalness={0.08}
            />
          </mesh>
        ))}
      </group>

      {/* Sanctuary Rune Monoliths framing the path */}
      <group name="rune-monoliths">
        {monoliths.map((m, idx) => {
          const baseY = groundHeightAt(m.x, m.z);
          return (
            <group
              key={`monolith-${idx}`}
              position={[m.x, baseY, m.z]}
              rotation={[0, m.rotY, 0]}
            >
              {/* Tapered carved stone obelisk */}
              <mesh position={[0, m.h * 0.5, 0]} castShadow={shadowsOn} receiveShadow={shadowsOn}>
                <cylinderGeometry args={[0.38, 0.58, m.h, 6]} />
                <meshStandardMaterial
                  map={textures.stoneAlbedo}
                  bumpMap={textures.stoneBump}
                  bumpScale={0.12}
                  roughness={0.78}
                  metalness={0.12}
                />
              </mesh>
              {/* Plinth collar */}
              <mesh position={[0, 0.2, 0]} receiveShadow={shadowsOn}>
                <cylinderGeometry args={[0.72, 0.82, 0.4, 6]} />
                <meshStandardMaterial
                  color={mixPaletteInt('plum', 'lavender', 0.3)}
                  roughness={0.7}
                  metalness={0.22}
                />
              </mesh>
              {/* Restrained lavender/ivory bioluminescent crystal inset */}
              <mesh position={[0, m.h * 0.62, 0.38]}>
                <boxGeometry args={[0.1, m.h * 0.34, 0.08]} />
                <meshStandardMaterial
                  color={mixPaletteInt('lavender', 'ivory', 0.62)}
                  emissive={mixPaletteInt('lavender', 'ivory', 0.48)}
                  emissiveIntensity={1.25}
                  roughness={0.2}
                  metalness={0.2}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* Natural rock outcrops perimeter */}
      <instancedMesh
        ref={rockMeshRef}
        args={[rockGeo, undefined, rockData.length]}
        castShadow={shadowsOn}
        receiveShadow={shadowsOn}
      >
        <meshStandardMaterial
          map={textures.stoneAlbedo}
          bumpMap={textures.stoneBump}
          bumpScale={0.12}
          roughness={0.86}
          metalness={0.08}
        />
      </instancedMesh>

      {/* Desaturated lavender / sand coastal grass tufts */}
      <instancedMesh
        ref={grassMeshRef}
        args={[grassGeo, undefined, grassData.length]}
      >
        <meshStandardMaterial roughness={0.76} metalness={0.04} />
      </instancedMesh>

      {/* Soft diagonal sunbeam shafts illuminating the treasure chest */}
      <group name="volumetric-sunbeams" position={[0, 5.2, -3.5]}>
        <mesh position={[-1.1, 0, -0.4]} rotation={[0.12, 0.2, -0.24]} material={shaftMaterial}>
          <cylinderGeometry args={[1.1, 3.2, 13.5, 16, 1, true]} />
        </mesh>
        <mesh position={[1.4, 0.4, -0.8]} rotation={[0.08, -0.1, -0.3]} material={shaftMaterial}>
          <cylinderGeometry args={[0.7, 2.4, 14.2, 14, 1, true]} />
        </mesh>
      </group>
    </group>
  );
}
