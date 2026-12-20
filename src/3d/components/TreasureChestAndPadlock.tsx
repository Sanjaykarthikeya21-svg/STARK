import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mixPaletteInt, scalePaletteHex } from '../../design/palette';
import type { ProceduralTextureSet } from '../textures/proceduralTextures';
import { groundHeightAt } from './TreasureIslandWorld';
import { useQuestStore } from '../../state/questStore';

interface TreasureChestAndPadlockProps {
  textures: ProceduralTextureSet;
  shadowsEnabled: boolean;
}

export const CHEST_POSITION = [0, 0, -3.5] as const;

type MotifKind = 'botany' | 'code' | 'chemistry' | 'physics' | 'compass' | 'book';

function resolveMotifKind(motif: string): MotifKind {
  const m = motif.toLowerCase();
  if (/botan|bio|leaf|plant|poll|photo|cell/.test(m)) return 'botany';
  if (/comput|code|cs|loop|algo|array|soft/.test(m)) return 'code';
  if (/chem|flask|atom-bond|acid|molec|react/.test(m)) return 'chemistry';
  if (/phys|atom|wave|force|quant|optic|energy/.test(m)) return 'physics';
  if (/math|geo|compass|calc|algeb|river|clim/.test(m)) return 'compass';
  return 'book';
}

interface AwardedDecorationProps {
  motif: string;
  visible: boolean;
  reducedMotion: boolean;
}

function AwardedDecoration({ motif, visible, reducedMotion }: AwardedDecorationProps) {
  const groupRef = useRef<THREE.Group>(null);
  const haloLightRef = useRef<THREE.PointLight>(null);
  const progressRef = useRef(0);
  const kind = resolveMotifKind(motif);

  const materials = useMemo(() => {
    return {
      sandGold: new THREE.MeshPhysicalMaterial({
        color: mixPaletteInt('sand', 'ivory', 0.3),
        emissive: mixPaletteInt('sand', 'ivory', 0.45),
        emissiveIntensity: 0.42,
        roughness: 0.18,
        metalness: 0.92,
        clearcoat: 0.6,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.5,
      }),
      ivoryCrystal: new THREE.MeshPhysicalMaterial({
        color: mixPaletteInt('ivory', 'white', 0.5),
        emissive: mixPaletteInt('ivory', 'sand', 0.35),
        emissiveIntensity: 0.55,
        roughness: 0.12,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.4,
      }),
      lavenderAlloy: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('lavender', 'ivory', 0.28),
        emissive: mixPaletteInt('lavender', 'ivory', 0.2),
        emissiveIntensity: 0.28,
        roughness: 0.26,
        metalness: 0.85,
        envMapIntensity: 1.3,
      }),
      plumBase: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('plum', 'lavender', 0.32),
        roughness: 0.65,
        metalness: 0.2,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const target = visible ? 1 : 0;

    if (reducedMotion) {
      progressRef.current = target;
    } else {
      progressRef.current = THREE.MathUtils.damp(progressRef.current, target, 3.2, dt);
    }

    const p = progressRef.current;
    const grp = groupRef.current;
    if (grp) {
      grp.visible = p > 0.015;
      const hover = reducedMotion || !visible ? 0 : Math.sin(state.clock.elapsedTime * 2.2) * 0.08;
      // Rise dramatically out of the chest interior up into the spotlight
      grp.position.y = THREE.MathUtils.lerp(0.92, 2.55, p) + hover * p;
      const scaleVal = THREE.MathUtils.lerp(0.05, 1.18, p);
      grp.scale.setScalar(scaleVal);
      if (reducedMotion) {
        grp.rotation.y = 0.35;
      } else if (visible) {
        grp.rotation.y += dt * 0.9;
      }
    }

    if (haloLightRef.current) {
      haloLightRef.current.intensity = p * (reducedMotion ? 3.2 : 3.2 + Math.sin(state.clock.elapsedTime * 3) * 0.45);
    }
  });

  return (
    <group ref={groupRef} name="awarded-decoration" position={[0, 0.92, 0]} visible={false}>
      {/* Shared miniature pedestal base & crown ring */}
      <mesh position={[0, -0.52, 0]} material={materials.plumBase}>
        <cylinderGeometry args={[0.3, 0.36, 0.12, 8]} />
      </mesh>
      <mesh position={[0, -0.44, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.sandGold}>
        <torusGeometry args={[0.3, 0.035, 10, 24]} />
      </mesh>

      {/* Subtle orbiting trophy ring */}
      <mesh rotation={[Math.PI / 2.3, 0.25, 0]} material={materials.sandGold}>
        <torusGeometry args={[0.62, 0.022, 10, 36]} />
      </mesh>

      {/* Branch-specific sculpted 3D emblem */}
      {kind === 'botany' && (
        <group position={[0, 0.02, 0]}>
          <mesh material={materials.ivoryCrystal}>
            <octahedronGeometry args={[0.2, 0]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const angle = (i / 6) * Math.PI * 2;
            return (
              <mesh
                key={`petal-${i}`}
                position={[Math.cos(angle) * 0.27, 0.02, Math.sin(angle) * 0.27]}
                rotation={[0, -angle, Math.PI / 3]}
                scale={[0.62, 1.0, 0.38]}
                material={i % 2 === 0 ? materials.sandGold : materials.lavenderAlloy}
              >
                <sphereGeometry args={[0.22, 14, 12]} />
              </mesh>
            );
          })}
          <mesh position={[0, -0.24, 0]} material={materials.lavenderAlloy}>
            <cylinderGeometry args={[0.04, 0.06, 0.34, 10]} />
          </mesh>
        </group>
      )}

      {kind === 'code' && (
        <group position={[0, 0.04, 0]}>
          <mesh material={materials.sandGold}>
            <torusKnotGeometry args={[0.26, 0.075, 64, 12, 2, 3]} />
          </mesh>
          <mesh material={materials.ivoryCrystal}>
            <octahedronGeometry args={[0.16, 0]} />
          </mesh>
        </group>
      )}

      {kind === 'chemistry' && (
        <group position={[0, 0.02, 0]}>
          <mesh position={[0, -0.1, 0]} material={materials.lavenderAlloy}>
            <coneGeometry args={[0.34, 0.56, 8]} />
          </mesh>
          <mesh position={[0, 0.24, 0]} material={materials.ivoryCrystal}>
            <cylinderGeometry args={[0.09, 0.12, 0.26, 12]} />
          </mesh>
          <mesh position={[0, 0.38, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.sandGold}>
            <torusGeometry args={[0.11, 0.028, 10, 20]} />
          </mesh>
          <mesh position={[0.12, 0.52, 0]} material={materials.ivoryCrystal}>
            <sphereGeometry args={[0.065, 12, 12]} />
          </mesh>
          <mesh position={[-0.08, 0.62, 0.04]} material={materials.sandGold}>
            <sphereGeometry args={[0.045, 12, 12]} />
          </mesh>
        </group>
      )}

      {kind === 'physics' && (
        <group position={[0, 0.04, 0]}>
          <mesh material={materials.ivoryCrystal}>
            <icosahedronGeometry args={[0.18, 0]} />
          </mesh>
          <mesh rotation={[Math.PI / 3, 0, 0]} material={materials.sandGold}>
            <torusGeometry args={[0.42, 0.026, 10, 32]} />
          </mesh>
          <mesh rotation={[-Math.PI / 3, Math.PI / 3, 0]} material={materials.lavenderAlloy}>
            <torusGeometry args={[0.42, 0.026, 10, 32]} />
          </mesh>
          <mesh rotation={[0, -Math.PI / 4, Math.PI / 2]} material={materials.sandGold}>
            <torusGeometry args={[0.42, 0.024, 10, 32]} />
          </mesh>
        </group>
      )}

      {kind === 'compass' && (
        <group position={[0, 0.04, 0]}>
          <mesh rotation={[0, 0, 0]} material={materials.sandGold}>
            <octahedronGeometry args={[0.38, 0]} />
          </mesh>
          <mesh rotation={[0, Math.PI / 4, 0]} scale={[0.72, 0.72, 0.72]} material={materials.ivoryCrystal}>
            <octahedronGeometry args={[0.38, 0]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.lavenderAlloy}>
            <torusGeometry args={[0.46, 0.032, 10, 32]} />
          </mesh>
        </group>
      )}

      {kind === 'book' && (
        <group position={[0, 0.02, 0]}>
          <mesh position={[-0.16, 0.02, 0]} rotation={[0, 0, 0.28]} material={materials.ivoryCrystal}>
            <boxGeometry args={[0.32, 0.44, 0.08]} />
          </mesh>
          <mesh position={[0.16, 0.02, 0]} rotation={[0, 0, -0.28]} material={materials.sandGold}>
            <boxGeometry args={[0.32, 0.44, 0.08]} />
          </mesh>
          <mesh position={[0, -0.02, 0]} material={materials.lavenderAlloy}>
            <cylinderGeometry args={[0.055, 0.055, 0.46, 10]} />
          </mesh>
          <mesh position={[0, 0.34, 0]} material={materials.sandGold}>
            <octahedronGeometry args={[0.13, 0]} />
          </mesh>
        </group>
      )}

      <pointLight
        ref={haloLightRef}
        position={[0, 0.15, 0.3]}
        color={mixPaletteInt('ivory', 'sand', 0.45)}
        intensity={0}
        distance={6}
        decay={2}
      />
    </group>
  );
}

export function TreasureChestAndPadlock({
  textures,
  shadowsEnabled,
}: TreasureChestAndPadlockProps) {
  const phase = useQuestStore((s) => s.phase);
  const chestOpened = useQuestStore((s) => s.chestOpened);
  const activeDecorationMotif = useQuestStore((s) => s.activeDecorationMotif);
  const currentQuestionIndex = useQuestStore((s) => s.currentQuestionIndex);
  const totalQuestions = useQuestStore((s) => s.questions.length);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const shakeTrigger = useQuestStore((s) => s.shakeTrigger);

  const lidGroupRef = useRef<THREE.Group>(null);
  const shackleRef = useRef<THREE.Group>(null);
  const lockGroupRef = useRef<THREE.Group>(null);
  const glowLightRef = useRef<THREE.PointLight>(null);

  const animRef = useRef({
    lidAngle: 0,
    shackleLift: 0,
    shackleSpin: 0,
    shakeTime: 0,
    lastShakeTrigger: 0,
  });

  const baseGroundY = useMemo(
    () => groundHeightAt(CHEST_POSITION[0], CHEST_POSITION[2]),
    [],
  );

  // Sculpted chamfered padlock body using ExtrudeGeometry
  const padlockBodyGeo = useMemo(() => {
    const s = new THREE.Shape();
    const w = 0.34;
    const h = 0.36;
    const r = 0.08;
    s.moveTo(-w + r, -h);
    s.lineTo(w - r, -h);
    s.quadraticCurveTo(w, -h, w, -h + r);
    s.lineTo(w, h - r);
    s.quadraticCurveTo(w, h, w - r, h);
    s.lineTo(-w + r, h);
    s.quadraticCurveTo(-w, h, -w, h - r);
    s.lineTo(-w, -h + r);
    s.quadraticCurveTo(-w, -h, -w + r, -h);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.035,
      bevelThickness: 0.035,
    });
    geo.center();
    return geo;
  }, []);

  // Curved TubeGeometry padlock shackle
  const shackleGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.21, 0, 0),
      new THREE.Vector3(-0.21, 0.28, 0),
      new THREE.Vector3(0, 0.44, 0),
      new THREE.Vector3(0.21, 0.28, 0),
      new THREE.Vector3(0.21, 0, 0),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.058, 12, false);
  }, []);

  // Materials calibrated for distinct roughness/metalness contrast
  const materials = useMemo(() => {
    return {
      pedestal: new THREE.MeshStandardMaterial({
        map: textures.stoneAlbedo,
        bumpMap: textures.stoneBump,
        bumpScale: 0.1,
        roughness: 0.84,
        metalness: 0.08,
      }),
      chestWood: new THREE.MeshStandardMaterial({
        map: textures.woodAlbedo,
        bumpMap: textures.woodBump,
        bumpScale: 0.1,
        roughness: 0.68,
        metalness: 0.1,
      }),
      chestBand: new THREE.MeshStandardMaterial({
        map: textures.metalBrushed,
        bumpMap: textures.metalBump,
        bumpScale: 0.04,
        color: mixPaletteInt('lavender', 'ivory', 0.24),
        roughness: 0.28,
        metalness: 0.88,
        envMapIntensity: 1.2,
      }),
      lockFrame: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('sand', 'ivory', 0.22),
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.35,
      }),
      lockMetal: new THREE.MeshPhysicalMaterial({
        map: textures.metalBrushed,
        bumpMap: textures.metalBump,
        bumpScale: 0.05,
        color: mixPaletteInt('lavender', 'ivory', 0.18),
        roughness: 0.26,
        metalness: 0.9,
        clearcoat: 0.35,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.3,
      }),
      runePlate: new THREE.MeshStandardMaterial({
        map: textures.runeEmissive,
        emissiveMap: textures.runeEmissive,
        emissive: mixPaletteInt('ivory', 'lavender', 0.22),
        emissiveIntensity: 1.6,
        roughness: 0.2,
        metalness: 0.1,
      }),
      treasureCore: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('sand', 'ivory', 0.65),
        emissive: mixPaletteInt('sand', 'ivory', 0.72),
        emissiveIntensity: 2.2,
        roughness: 0.15,
        metalness: 0.85,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.68,
      }),
    };
  }, [textures]);

  useEffect(() => {
    return () => {
      padlockBodyGeo.dispose();
      shackleGeo.dispose();
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [padlockBodyGeo, shackleGeo, materials]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const a = animRef.current;

    if (shakeTrigger !== a.lastShakeTrigger) {
      a.lastShakeTrigger = shakeTrigger;
      a.shakeTime = reducedMotion ? 0 : 0.48;
    }

    const isUnlocking = phase === 'unlocking';
    const isFinalUnlock = phase === 'unlocked' || chestOpened;
    const isFinalKeyTurning = isUnlocking && currentQuestionIndex + 1 >= totalQuestions;

    // Lid swings wide open ONLY when ALL answers are right (or begins cracking on the final key).
    const targetLid = isFinalUnlock ? -1.32 : isFinalKeyTurning ? -0.18 : 0;
    const targetLift = isFinalUnlock ? 0.26 : isUnlocking ? 0.14 : 0;
    const targetSpin = isFinalUnlock ? 0.92 : isUnlocking ? 0.4 : 0;

    if (reducedMotion) {
      a.lidAngle = targetLid;
      a.shackleLift = targetLift;
      a.shackleSpin = targetSpin;
      a.shakeTime = 0;
    } else {
      a.lidAngle = THREE.MathUtils.damp(a.lidAngle, targetLid, 4.2, dt);
      a.shackleLift = THREE.MathUtils.damp(a.shackleLift, targetLift, 7.0, dt);
      a.shackleSpin = THREE.MathUtils.damp(a.shackleSpin, targetSpin, 5.5, dt);
    }

    if (lidGroupRef.current) {
      lidGroupRef.current.rotation.x = a.lidAngle;
    }
    if (shackleRef.current) {
      shackleRef.current.position.y = 0.29 + a.shackleLift;
      shackleRef.current.rotation.y = a.shackleSpin;
    }

    // Damped shake on wrong answer (never fires when reducedMotion is enabled)
    let shakeOffset = 0;
    if (a.shakeTime > 0) {
      a.shakeTime = Math.max(0, a.shakeTime - dt);
      const decay = a.shakeTime / 0.48;
      shakeOffset = Math.sin(a.shakeTime * 46) * 0.08 * decay;
    }

    if (lockGroupRef.current) {
      lockGroupRef.current.position.x = shakeOffset;
      lockGroupRef.current.position.y =
        1.48 + (reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 1.4) * 0.015);
    }

    // Restrained rune & interior treasure glow modulation
    const pulse = reducedMotion
      ? 1.0
      : 0.92 + Math.sin(state.clock.elapsedTime * 2.1) * 0.14;
    materials.runePlate.emissiveIntensity = isFinalUnlock
      ? 2.2
      : isUnlocking
        ? 2.6
        : 1.45 * pulse;

    if (glowLightRef.current) {
      const targetIntensity = isFinalUnlock ? 6.2 : isUnlocking ? 4.4 : 1.9 * pulse;
      glowLightRef.current.intensity = THREE.MathUtils.damp(
        glowLightRef.current.intensity,
        targetIntensity,
        5,
        dt,
      );
    }
  });

  return (
    <group
      name="treasure-sanctuary"
      position={[CHEST_POSITION[0], baseGroundY, CHEST_POSITION[2]]}
    >
      {/* Grounded contact shadow beneath pedestal */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.03, 0]}
        material={materials.contactShadow}
      >
        <planeGeometry args={[6.4, 5.2]} />
      </mesh>

      {/* Two-tier stepped sandstone pedestal */}
      <mesh position={[0, 0.18, 0]} material={materials.pedestal} castShadow={shadowsEnabled} receiveShadow={shadowsEnabled}>
        <cylinderGeometry args={[2.55, 2.85, 0.36, 8]} />
      </mesh>
      <mesh position={[0, 0.44, 0]} material={materials.pedestal} castShadow={shadowsEnabled} receiveShadow={shadowsEnabled}>
        <cylinderGeometry args={[2.05, 2.25, 0.24, 8]} />
      </mesh>

      {/* Chest Assembly (pivoted cleanly atop pedestal at y=0.56) */}
      <group name="treasure-chest" position={[0, 0.56, -0.05]}>
        {/* Lower timber hull */}
        <mesh position={[0, 0.62, 0]} material={materials.chestWood} castShadow={shadowsEnabled} receiveShadow={shadowsEnabled}>
          <boxGeometry args={[2.75, 1.24, 1.75]} />
        </mesh>

        {/* Glowing interior treasure bed revealed on unlock */}
        <mesh position={[0, 1.06, 0]} material={materials.treasureCore}>
          <boxGeometry args={[2.35, 0.22, 1.38]} />
        </mesh>

        {/* Awarded 3D decoration rising out of the chest when all answers are right */}
        <AwardedDecoration
          motif={activeDecorationMotif}
          visible={phase === 'unlocked' || chestOpened}
          reducedMotion={reducedMotion}
        />

        {/* Reinforcing brushed lavender-metal bands on base */}
        {[-1.12, -0.45, 0.45, 1.12].map((bx, i) => (
          <mesh key={`band-${i}`} position={[bx, 0.62, 0]} material={materials.chestBand} castShadow={shadowsEnabled}>
            <boxGeometry args={[0.14, 1.28, 1.82]} />
          </mesh>
        ))}

        {/* Sand-toned bottom trim rim */}
        <mesh position={[0, 0.08, 0]} material={materials.lockFrame}>
          <boxGeometry args={[2.86, 0.14, 1.86]} />
        </mesh>

        {/* Upper lip rim */}
        <mesh position={[0, 1.22, 0]} material={materials.lockFrame}>
          <boxGeometry args={[2.84, 0.1, 1.84]} />
        </mesh>

        {/* Hinged Vaulted Lid pivoting at back edge */}
        <group ref={lidGroupRef} position={[0, 1.26, -0.88]}>
          {/* Curved barrel lid half-cylinder */}
          <mesh
            position={[0, 0, 0.88]}
            rotation={[0, 0, Math.PI / 2]}
            material={materials.chestWood}
            castShadow={shadowsEnabled}
            receiveShadow={shadowsEnabled}
          >
            <cylinderGeometry args={[0.88, 0.88, 2.75, 18, 1, false, 0, Math.PI]} />
          </mesh>

          {/* Lid metal bands */}
          {[-1.12, -0.45, 0.45, 1.12].map((bx, i) => (
            <mesh
              key={`lid-band-${i}`}
              position={[bx, 0, 0.88]}
              rotation={[0, 0, Math.PI / 2]}
              material={materials.chestBand}
            >
              <cylinderGeometry args={[0.915, 0.915, 0.15, 18, 1, false, 0, Math.PI]} />
            </mesh>
          ))}

          {/* Front brass/sand clasp rim */}
          <mesh position={[0, 0.04, 1.74]} material={materials.lockFrame}>
            <boxGeometry args={[2.84, 0.12, 0.08]} />
          </mesh>
        </group>

        {/* Sand-toned front hasp plate holding the hero padlock */}
        <mesh position={[0, 1.16, 0.92]} material={materials.lockFrame} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.62, 0.56, 0.12]} />
        </mesh>

        {/* Hero Padlock (lavender brushed metal + sand frame + ivory runes) */}
        <group ref={lockGroupRef} name="hero-padlock" position={[0, 1.48, 1.12]} scale={1.16}>
          {/* Animated TubeGeometry shackle */}
          <group ref={shackleRef} position={[0, 0.29, 0]}>
            <mesh geometry={shackleGeo} material={materials.lockFrame} castShadow={shadowsEnabled} />
          </group>

          {/* Main chamfered lavender-metal lock body */}
          <mesh geometry={padlockBodyGeo} material={materials.lockMetal} castShadow={shadowsEnabled} />

          {/* Sand-toned perimeter inlay bezel */}
          <mesh position={[0, 0, 0.13]} material={materials.lockFrame}>
            <ringGeometry args={[0.255, 0.305, 32]} />
          </mesh>

          {/* Engraved ivory/lavender rune faceplate */}
          <mesh position={[0, 0, 0.136]} material={materials.runePlate}>
            <circleGeometry args={[0.25, 32]} />
          </mesh>

          {/* Recessed plum keyhole shadow backing */}
          <mesh position={[0, -0.02, 0.142]}>
            <circleGeometry args={[0.048, 16]} />
            <meshStandardMaterial
              color={scalePaletteHex('plum', 0.65)}
              roughness={0.95}
              metalness={0.1}
            />
          </mesh>
        </group>

        {/* Focal warm sand/ivory glow light tying padlock & unlocked chest to ground */}
        <pointLight
          ref={glowLightRef}
          position={[0, 1.9, 1.8]}
          color={mixPaletteInt('sand', 'ivory', 0.5)}
          intensity={1.9}
          distance={9}
          decay={2}
        />
      </group>
    </group>
  );
}
