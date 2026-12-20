import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE, mixPaletteInt, scalePaletteHex } from '../../design/palette';
import { useQuestStore } from '../../state/questStore';
import { CHEST_POSITION } from './TreasureChestAndPadlock';
import { groundHeightAt } from './TreasureIslandWorld';

// Pre-allocated scratch vectors for zero-GC animation updates
const _targetPos = new THREE.Vector3();
const _keyholePos = new THREE.Vector3();

function wrapLabelLines(label: string, maxCharsPerLine: number): [string, string | null] {
  const clean = label.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxCharsPerLine) return [clean, null];
  const words = clean.split(' ');
  let line1 = '';
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (candidate.length <= maxCharsPerLine || !line1) {
      line1 = candidate;
      idx += 1;
    } else {
      break;
    }
  }
  const rest = words.slice(idx).join(' ');
  if (!rest) return [line1.slice(0, maxCharsPerLine), null];
  const line2 =
    rest.length > maxCharsPerLine ? `${rest.slice(0, maxCharsPerLine - 1)}…` : rest;
  return [line1, line2];
}

function createKeyLabelTexture(
  keyNumber: number,
  label: string,
  focused: boolean,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Plum card backing
  ctx.fillStyle = PALETTE.plum;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Inner highlight band when focused
  if (focused) {
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = PALETTE.lavender;
    ctx.fillRect(8, 8, canvas.width - 16, canvas.height - 16);
    ctx.globalAlpha = 1;
  }

  // Palette border
  ctx.lineWidth = focused ? 8 : 5;
  ctx.strokeStyle = focused ? PALETTE.sand : PALETTE.lavender;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  // Header tag ("KEY 1")
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = focused ? PALETTE.white : PALETTE.sand;
  ctx.fillText(`KEY ${keyNumber}`, canvas.width / 2, 42);

  // Option answer label (1 or 2 lines)
  const [line1, line2] = wrapLabelLines(label, 22);
  ctx.fillStyle = PALETTE.ivory;
  if (line2) {
    ctx.font = '600 30px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(line1, canvas.width / 2, 92, canvas.width - 40);
    ctx.fillText(line2, canvas.width / 2, 132, canvas.width - 40);
  } else {
    ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(line1, canvas.width / 2, 110, canvas.width - 40);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface KeyLabelPlateProps {
  keyNumber: number;
  label: string;
  focused: boolean;
}

function KeyLabelPlate({ keyNumber, label, focused }: KeyLabelPlateProps) {
  const texture = useMemo(
    () => createKeyLabelTexture(keyNumber, label, focused),
    [keyNumber, label, focused],
  );

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  return (
    <group position={[0, -0.52, 0.04]}>
      <mesh>
        <planeGeometry args={[1.38, 0.47]} />
        <meshBasicMaterial
          map={texture ?? undefined}
          color={texture ? PALETTE.white : scalePaletteHex('plum', 0.94)}
        />
      </mesh>
    </group>
  );
}

/**
 * Four ornate sand+ivory PBR keys arranged in a gentle arc before the padlock.
 * Supports pointer raycast, tap, and keyboard navigation (1–4 / Arrows + Enter).
 */
export function InteractiveKeys() {
  const phase = useQuestStore((s) => s.phase);
  const question = useQuestStore((s) => s.question);
  const currentQuestionIndex = useQuestStore((s) => s.currentQuestionIndex);
  const focusedOptionIndex = useQuestStore((s) => s.focusedOptionIndex);
  const selectedOptionId = useQuestStore((s) => s.selectedOptionId);
  const shakeTrigger = useQuestStore((s) => s.shakeTrigger);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const setFocusedOptionIndex = useQuestStore((s) => s.setFocusedOptionIndex);
  const selectOption = useQuestStore((s) => s.selectOption);
  const completeUnlock = useQuestStore((s) => s.completeUnlock);

  const keyRefs = useRef<Array<THREE.Group | null>>([]);
  const unlockClockRef = useRef(0);
  const shakeStateRef = useRef({ trigger: 0, timer: 0, optionId: '' });

  const pedestalY = useMemo(
    () => groundHeightAt(CHEST_POSITION[0], CHEST_POSITION[2]),
    [],
  );

  // Ornate key bow ring + bevelled blade geometry shared across all 4 keys
  const bowGeo = useMemo(() => new THREE.TorusGeometry(0.16, 0.036, 12, 24), []);
  const shaftGeo = useMemo(() => new THREE.CylinderGeometry(0.032, 0.036, 0.56, 12), []);
  const collarGeo = useMemo(() => new THREE.TorusGeometry(0.056, 0.018, 10, 18), []);

  const baseMaterials = useMemo(
    () => ({
      sandMetal: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('sand', 'ivory', 0.25),
        roughness: 0.24,
        metalness: 0.9,
        envMapIntensity: 1.35,
      }),
      ivoryAccent: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('ivory', 'sand', 0.14),
        roughness: 0.22,
        metalness: 0.55,
        emissive: mixPaletteInt('sand', 'ivory', 0.6),
        emissiveIntensity: 0.28,
      }),
      lavenderCollar: new THREE.MeshStandardMaterial({
        color: mixPaletteInt('lavender', 'ivory', 0.22),
        roughness: 0.3,
        metalness: 0.85,
      }),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      bowGeo.dispose();
      shaftGeo.dispose();
      collarGeo.dispose();
      Object.values(baseMaterials).forEach((m) => m.dispose());
    };
  }, [bowGeo, shaftGeo, collarGeo, baseMaterials]);

  const visible = phase === 'quest' || phase === 'unlocking';

  useEffect(() => {
    unlockClockRef.current = 0;
  }, [currentQuestionIndex]);

  useEffect(() => {
    if (!visible) {
      document.body.style.cursor = 'auto';
    }
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [visible]);

  const slots = useMemo(
    () => [
      { x: -2.45, y: 1.68, z: -0.65, rotY: 0.26 },
      { x: -0.84, y: 1.48, z: -0.15, rotY: 0.08 },
      { x: 0.84, y: 1.48, z: -0.15, rotY: -0.08 },
      { x: 2.45, y: 1.68, z: -0.65, rotY: -0.26 },
    ],
    [],
  );

  // Keyhole world target on the chest front padlock
  _keyholePos.set(
    CHEST_POSITION[0],
    pedestalY + 2.02,
    CHEST_POSITION[2] - 0.05 + 1.24,
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;

    if (shakeTrigger !== shakeStateRef.current.trigger) {
      shakeStateRef.current.trigger = shakeTrigger;
      shakeStateRef.current.timer = reducedMotion ? 0 : 0.46;
      shakeStateRef.current.optionId = selectedOptionId ?? '';
    }
    if (shakeStateRef.current.timer > 0) {
      shakeStateRef.current.timer = Math.max(0, shakeStateRef.current.timer - dt);
    }

    if (phase === 'unlocking') {
      unlockClockRef.current += dt;
      if (unlockClockRef.current >= 1.15) {
        unlockClockRef.current = 0;
        completeUnlock();
      }
    } else {
      unlockClockRef.current = 0;
    }

    question.options.forEach((opt, i) => {
      const grp = keyRefs.current[i];
      const slot = slots[i];
      if (!grp || !slot) return;
      const isFocused = focusedOptionIndex === i && phase === 'quest';
      const isWinningKey = phase === 'unlocking' && opt.id === selectedOptionId;

      if (isWinningKey) {
        const p = Math.min(1, unlockClockRef.current / 0.92);
        const ease = 1 - Math.pow(1 - p, 3);
        _targetPos.set(
          THREE.MathUtils.lerp(slot.x, _keyholePos.x, ease),
          THREE.MathUtils.lerp(pedestalY + slot.y, _keyholePos.y, ease) +
            Math.sin(p * Math.PI) * 0.65,
          THREE.MathUtils.lerp(slot.z, _keyholePos.z, ease),
        );
        grp.position.lerp(_targetPos, Math.min(1, dt * 10));
        grp.rotation.y = THREE.MathUtils.damp(grp.rotation.y, 0, 8, dt);
        grp.rotation.z = THREE.MathUtils.damp(
          grp.rotation.z,
          p > 0.6 ? Math.PI * 0.5 : 0,
          9,
          dt,
        );
        grp.scale.setScalar(THREE.MathUtils.damp(grp.scale.x, 0.84, 7, dt));
        return;
      }

      const hoverLift = isFocused ? 0.22 : 0;
      const bob = reducedMotion ? 0 : Math.sin(t * 1.9 + i * 1.25) * 0.06;
      let shakeX = 0;
      if (
        shakeStateRef.current.timer > 0 &&
        shakeStateRef.current.optionId === opt.id
      ) {
        const decay = shakeStateRef.current.timer / 0.46;
        shakeX = Math.sin(shakeStateRef.current.timer * 44) * 0.14 * decay;
      }

      grp.position.x = THREE.MathUtils.damp(grp.position.x, slot.x + shakeX, 14, dt);
      grp.position.y = THREE.MathUtils.damp(
        grp.position.y,
        pedestalY + slot.y + hoverLift + bob,
        8,
        dt,
      );
      grp.position.z = THREE.MathUtils.damp(
        grp.position.z,
        slot.z + (isFocused ? 0.28 : 0),
        8,
        dt,
      );
      grp.rotation.y = THREE.MathUtils.damp(grp.rotation.y, slot.rotY, 7, dt);
      grp.rotation.z = THREE.MathUtils.damp(grp.rotation.z, 0, 7, dt);
      const scaleTarget = phase === 'unlocking' ? 0.001 : isFocused ? 1.1 : 1.0;
      grp.scale.setScalar(THREE.MathUtils.damp(grp.scale.x, scaleTarget, 8, dt));
    });
  });

  if (!visible) return null;

  const handlePointerOver = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
    setFocusedOptionIndex(i);
  };

  const handlePointerOut = () => {
    document.body.style.cursor = 'auto';
  };

  const handleClick = (optionId: string) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectOption(optionId);
  };

  return (
    <group name="interactive-answer-keys">
      {question.options.map((opt, i) => {
        const slot = slots[i];
        if (!slot) return null;
        const isFocused = focusedOptionIndex === i && phase === 'quest';

        return (
          <group
            key={`${currentQuestionIndex}-${question.id}-${opt.id}`}
            ref={(el) => {
              keyRefs.current[i] = el;
            }}
            position={[slot.x, pedestalY + slot.y, slot.z]}
            onPointerOver={handlePointerOver(i)}
            onPointerOut={handlePointerOut}
            onClick={handleClick(opt.id)}
          >
            {/* Invisible generous hit target for easy raycast / touch selection */}
            <mesh visible={false}>
              <boxGeometry args={[1.32, 1.38, 0.5]} />
              <meshBasicMaterial />
            </mesh>

            {/* Key Sculpture (bow ring + collar + shaft + teeth + ivory inset) */}
            <group position={[0, 0.16, 0]} rotation={[0.14, 0, Math.PI * 0.06]}>
              {/* Bow ring */}
              <mesh position={[0, 0.36, 0]} geometry={bowGeo} material={baseMaterials.sandMetal} />
              {/* Ivory diamond core inside bow */}
              <mesh position={[0, 0.36, 0]} rotation={[0, 0, Math.PI / 4]} material={baseMaterials.ivoryAccent}>
                <octahedronGeometry args={[0.085, 0]} />
              </mesh>
              {/* Lavender accent collar */}
              <mesh position={[0, 0.19, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={collarGeo} material={baseMaterials.lavenderCollar} />
              {/* Tapered shaft */}
              <mesh position={[0, -0.08, 0]} geometry={shaftGeo} material={baseMaterials.sandMetal} />
              {/* Carved ivory key teeth */}
              <mesh position={[0.085, -0.26, 0]} material={baseMaterials.ivoryAccent}>
                <boxGeometry args={[0.12, 0.055, 0.04]} />
              </mesh>
              <mesh position={[0.1, -0.35, 0]} material={baseMaterials.ivoryAccent}>
                <boxGeometry args={[0.15, 0.055, 0.04]} />
              </mesh>
            </group>

            {/* Self-hosted palette-compliant CanvasTexture answer plate (zero CDN fetches) */}
            <KeyLabelPlate
              keyNumber={i + 1}
              label={opt.label}
              focused={isFocused}
            />
          </group>
        );
      })}
    </group>
  );
}
