import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { probeGpuRenderer, TIER_BUDGETS } from '../utils/gpuDetect';
import { createProceduralTextureSet } from '../textures/proceduralTextures';
import { TreasureIslandWorld } from './TreasureIslandWorld';
import { TreasureChestAndPadlock } from './TreasureChestAndPadlock';
import { InteractiveKeys } from './InteractiveKeys';
import { ParticleField } from './ParticleField';
import { CameraRig } from './CameraRig';
import { PaletteGradePipeline } from './PaletteGradePipeline';
import { useQuestStore } from '../../state/questStore';

function SceneContent({
  isSoftwareGl,
  rendererName,
}: {
  isSoftwareGl: boolean;
  rendererName: string;
}) {
  const { gl } = useThree();
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const budget = TIER_BUDGETS[qualityTier];

  const textures = useMemo(
    () => createProceduralTextureSet(gl.capabilities.getMaxAnisotropy()),
    [gl],
  );

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  const shadowsEnabled = budget.shadowsEnabled && !isSoftwareGl;

  return (
    <>
      <TreasureIslandWorld
        textures={textures}
        qualityTier={qualityTier}
        isSoftwareGl={isSoftwareGl}
      />
      <TreasureChestAndPadlock
        textures={textures}
        shadowsEnabled={shadowsEnabled}
      />
      <InteractiveKeys />
      <ParticleField isSoftwareGl={isSoftwareGl} />
      <CameraRig />
      <PaletteGradePipeline
        isSoftwareGl={isSoftwareGl}
        rendererName={rendererName}
      />
    </>
  );
}

interface BoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-plum p-8 text-center text-ivory">
          <div className="stark-glass-panel max-w-md rounded-xl p-8">
            <h2 className="font-display text-2xl font-semibold text-white">
              3D view unavailable
            </h2>
            <p className="mt-3 text-base text-ivory">
              WebGL could not initialize on this device. All question controls remain accessible via keyboard.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function SceneCanvas() {
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const setQualityTier = useQuestStore((s) => s.setQualityTier);
  const announce = useQuestStore((s) => s.announce);
  const [contextLost, setContextLost] = useState(false);

  const probe = useMemo(() => probeGpuRenderer(), []);

  useEffect(() => {
    setQualityTier(probe.recommendedTier);
  }, [probe.recommendedTier, setQualityTier]);

  const budget = TIER_BUDGETS[qualityTier];
  const dpr: [number, number] = probe.isSoftwareGl
    ? [1, 1]
    : [1, budget.pixelRatioCap];

  if (contextLost) {
    return (
      <div
        role="alert"
        className="flex h-full w-full items-center justify-center bg-plum p-8 text-center text-ivory"
      >
        <div className="stark-glass-panel max-w-md rounded-xl p-8">
          <h2 className="font-display text-2xl font-semibold text-white">
            Graphics context paused
          </h2>
          <p className="mt-3 text-base text-ivory">
            The browser reset the 3D canvas. Reload or wait a moment for automatic recovery.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-6 min-h-[44px] rounded-lg border border-sand bg-sand px-5 py-2.5 text-base font-medium text-plum"
          >
            Restore 3D view
          </button>
        </div>
      </div>
    );
  }

  return (
    <SceneErrorBoundary>
      <div className="relative h-full w-full bg-plum" aria-hidden="true">
        <Canvas
          role="presentation"
          shadows={budget.shadowsEnabled && !probe.isSoftwareGl}
          dpr={dpr}
          camera={{ fov: 46, near: 0.1, far: 120, position: [0.3, 4.4, 12.2] }}
          gl={{
            antialias: !probe.isSoftwareGl,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: true,
            toneMapping: THREE.NoToneMapping,
            outputColorSpace: THREE.LinearSRGBColorSpace,
          }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
              announce('WebGL graphics context was lost. Attempting recovery.');
            };
            const handleRestored = () => {
              setContextLost(false);
              announce('WebGL graphics context restored.');
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener('webglcontextrestored', handleRestored, false);
          }}
        >
          <Suspense fallback={null}>
            <SceneContent
              isSoftwareGl={probe.isSoftwareGl}
              rendererName={probe.rendererName}
            />
          </Suspense>
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
