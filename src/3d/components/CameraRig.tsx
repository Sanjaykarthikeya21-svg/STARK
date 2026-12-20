import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useQuestStore } from '../../state/questStore';

// Module-scoped scratch vectors for zero GC overhead
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 1.8, -3.5);
const _splinePoint = new THREE.Vector3();

/**
 * Critically damped spline camera rig.
 * Architected cleanly as a standalone rig module so WebXR camera rigs
 * can substitute seamlessly in later milestones.
 */
export function CameraRig() {
  const { camera } = useThree();
  const phase = useQuestStore((s) => s.phase);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const completeTransition = useQuestStore((s) => s.completeTransition);

  const transitionProgressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const initializedRef = useRef(false);

  // Smooth spline path gliding down the stone path from the landing vista to the padlock
  const approachCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.3, 4.4, 12.2),
        new THREE.Vector3(-0.8, 3.6, 8.2),
        new THREE.Vector3(0.25, 2.9, 5.1),
        new THREE.Vector3(0, 2.65, 3.45),
      ]),
    [],
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointerRef.current.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;

    if (!initializedRef.current) {
      camera.position.set(0.3, 4.4, 12.2);
      _currentLook.set(0, 1.9, -3.5);
      camera.lookAt(_currentLook);
      initializedRef.current = true;
    }

    const px = reducedMotion ? 0 : pointerRef.current.x;
    const py = reducedMotion ? 0 : pointerRef.current.y;

    if (phase === 'landing') {
      transitionProgressRef.current = 0;
      const swayX = reducedMotion ? 0 : Math.sin(t * 0.22) * 0.55;
      _desiredPos.set(0.3 + swayX + px * 0.35, 4.35 - py * 0.2, 12.2);
      _desiredLook.set(0, 1.95, -3.2);
    } else if (phase === 'transitioning') {
      transitionProgressRef.current += dt * 0.72;
      const clamped = Math.min(1, transitionProgressRef.current);
      // Smooth ease-in-out along the approach spline
      const eased =
        clamped < 0.5
          ? 4 * clamped * clamped * clamped
          : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
      approachCurve.getPoint(eased, _splinePoint);
      _desiredPos.copy(_splinePoint);
      _desiredLook.set(0, 1.95, -3.5);

      if (clamped >= 1) {
        completeTransition();
      }
    } else if (phase === 'quest') {
      transitionProgressRef.current = 1;
      _desiredPos.set(px * 0.42, 2.75 - py * 0.18, 3.65);
      _desiredLook.set(0, 1.95, -3.2);
    } else if (phase === 'unlocking') {
      _desiredPos.set(px * 0.2, 2.55, 2.15);
      _desiredLook.set(0, 2.15, -3.5);
    } else {
      // Unlocked celebration view gently elevated above the open chest & rising decoration
      const orbit = reducedMotion ? 0 : Math.sin(t * 0.35) * 0.75;
      _desiredPos.set(orbit + px * 0.3, 3.45 - py * 0.16, 3.25);
      _desiredLook.set(0, 2.45, -3.5);
    }

    if (reducedMotion) {
      camera.position.copy(_desiredPos);
      _currentLook.copy(_desiredLook);
    } else {
      const lambda = phase === 'transitioning' ? 7.5 : 3.6;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, lambda, dt);
      _currentLook.x = THREE.MathUtils.damp(_currentLook.x, _desiredLook.x, lambda, dt);
      _currentLook.y = THREE.MathUtils.damp(_currentLook.y, _desiredLook.y, lambda, dt);
      _currentLook.z = THREE.MathUtils.damp(_currentLook.z, _desiredLook.z, lambda, dt);
    }

    camera.lookAt(_currentLook);
  });

  return null;
}
