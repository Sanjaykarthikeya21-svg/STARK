import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createPaletteGradeMaterial } from '../shaders/paletteGradeShader';
import {
  DEFAULT_GAMUT_TOLERANCE,
  distanceToPaletteGamut,
} from '../../design/palette';
import { useQuestStore } from '../../state/questStore';
import { TIER_BUDGETS } from '../utils/gpuDetect';

interface PaletteGradePipelineProps {
  isSoftwareGl: boolean;
  rendererName: string;
}

const AUDIT_COLS = 36;
const AUDIT_ROWS = 20;

export function PaletteGradePipeline({
  isSoftwareGl,
  rendererName,
}: PaletteGradePipelineProps) {
  const { gl, scene, camera, size } = useThree();
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const highContrast = useQuestStore((s) => s.highContrast);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const paletteAuditEnabled = useQuestStore((s) => s.paletteAuditEnabled);
  const phase = useQuestStore((s) => s.phase);
  const updateTelemetry = useQuestStore((s) => s.updateTelemetry);
  const updateAudit = useQuestStore((s) => s.updateAudit);

  const budget = TIER_BUDGETS[qualityTier];

  // Offscreen linear HDR-ish render target (fallback cleanly to UnsignedByteType if needed)
  const renderTarget = useMemo(() => {
    const isWebGL2 = gl.capabilities.isWebGL2;
    const hasFloatBuf =
      isWebGL2 && Boolean(gl.extensions.get('EXT_color_buffer_float'));
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(size.width * budget.gradeScale)),
      Math.max(1, Math.floor(size.height * budget.gradeScale)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type:
          hasFloatBuf && !isSoftwareGl
            ? THREE.HalfFloatType
            : THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      },
    );
    return rt;
  }, [gl, isSoftwareGl, budget.gradeScale]);

  const gradeMaterial = useMemo(() => createPaletteGradeMaterial(), []);

  // Fullscreen quad scene
  const { quadScene, quadCamera, quadGeo } = useMemo(() => {
    const qScene = new THREE.Scene();
    const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geo, gradeMaterial);
    mesh.frustumCulled = false;
    qScene.add(mesh);
    return { quadScene: qScene, quadCamera: qCam, quadGeo: geo };
  }, [gradeMaterial]);

  // Keep render target dimensions synced to viewport + DPR cap
  useEffect(() => {
    const dpr = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, budget.pixelRatioCap);
    const w = Math.max(2, Math.floor(size.width * dpr * budget.gradeScale));
    const h = Math.max(2, Math.floor(size.height * dpr * budget.gradeScale));
    renderTarget.setSize(w, h);
  }, [size.width, size.height, budget.pixelRatioCap, budget.gradeScale, isSoftwareGl, renderTarget]);

  // Pre-allocated buffers for zero-GC telemetry & framebuffer palette audit
  const frameAccumRef = useRef({ frames: 0, elapsed: 0, lastAudit: 0 });
  const flareRef = useRef(0);
  const pixelBufRef = useRef(new Uint8Array(4));

  // Dispose GPU resources on unmount
  useEffect(() => {
    return () => {
      renderTarget.dispose();
      gradeMaterial.dispose();
      quadGeo.dispose();
    };
  }, [renderTarget, gradeMaterial, quadGeo]);

  useFrame((state, delta) => {
    const safeDelta = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;

    // Smooth unlock flare pulse (disabled when reduced motion is enabled)
    const flareTarget =
      !reducedMotion && phase === 'unlocking'
        ? Math.sin(t * 7.5) * 0.4 + 0.55
        : !reducedMotion && phase === 'unlocked'
          ? 0.08
          : 0.0;
    flareRef.current = THREE.MathUtils.damp(
      flareRef.current,
      flareTarget,
      6.5,
      safeDelta,
    );

    gradeMaterial.uniforms.tScene.value = renderTarget.texture;
    gradeMaterial.uniforms.uFlare.value = flareRef.current;
    gradeMaterial.uniforms.uHighContrast.value = highContrast ? 1.0 : 0.0;
    gradeMaterial.uniforms.uTime.value = t;
    gradeMaterial.uniforms.uExposure.value =
      phase === 'landing' ? 1.02 : phase === 'unlocked' ? 1.16 : 1.1;

    // Pass 1: Render 3D PBR scene into linear render target
    gl.setRenderTarget(renderTarget);
    gl.clear();
    gl.render(scene, camera);
    // Capture scene draw calls & triangles before Pass 2 resets gl.info.render
    const sceneCalls = gl.info.render.calls;
    const sceneTris = gl.info.render.triangles;

    // Pass 2: Render palette-lock grade pass to screen framebuffer
    gl.setRenderTarget(null);
    gl.clear();
    gl.render(quadScene, quadCamera);

    // Periodic telemetry update (every ~0.45s to avoid React churn)
    const acc = frameAccumRef.current;
    acc.frames += 1;
    acc.elapsed += safeDelta;
    acc.lastAudit += safeDelta;

    if (acc.elapsed >= 0.45) {
      const avgMs = (acc.elapsed / Math.max(1, acc.frames)) * 1000;
      const fps = Math.round(1000 / Math.max(1, avgMs));
      updateTelemetry({
        fps,
        frameMs: Number(avgMs.toFixed(1)),
        drawCalls: sceneCalls,
        triangles: sceneTris,
        textures: gl.info.memory.textures,
        geometries: gl.info.memory.geometries,
        pixelRatio: Number(gl.getPixelRatio().toFixed(2)),
        isSoftwareGl,
        rendererName,
      });
      acc.frames = 0;
      acc.elapsed = 0;
    }

    // Periodic real framebuffer palette audit when enabled
    if (paletteAuditEnabled && acc.lastAudit >= 0.7) {
      acc.lastAudit = 0;
      const context = gl.getContext();
      if (context.isContextLost()) return;
      const bufW = context.drawingBufferWidth;
      const bufH = context.drawingBufferHeight;
      if (bufW > 0 && bufH > 0) {
        const px = pixelBufRef.current;
        let flagged = 0;
        let maxDist = 0;
        const flaggedPoints: Array<{ x: number; y: number }> = [];
        const total = AUDIT_COLS * AUDIT_ROWS;

        for (let r = 0; r < AUDIT_ROWS; r += 1) {
          const ny = (r + 0.5) / AUDIT_ROWS;
          const sy = Math.min(bufH - 1, Math.floor(ny * bufH));
          for (let c = 0; c < AUDIT_COLS; c += 1) {
            const nx = (c + 0.5) / AUDIT_COLS;
            const sx = Math.min(bufW - 1, Math.floor(nx * bufW));
            context.readPixels(
              sx,
              sy,
              1,
              1,
              context.RGBA,
              context.UNSIGNED_BYTE,
              px,
            );
            const dist = distanceToPaletteGamut(
              px[0] / 255,
              px[1] / 255,
              px[2] / 255,
            );
            if (dist > maxDist) maxDist = dist;
            if (dist > DEFAULT_GAMUT_TOLERANCE) {
              flagged += 1;
              if (flaggedPoints.length < 32) {
                flaggedPoints.push({ x: nx, y: 1 - ny });
              }
            }
          }
        }

        updateAudit({
          sampledPixels: total,
          flaggedPixels: flagged,
          maxDistance: Number(maxDist.toFixed(4)),
          tolerance: DEFAULT_GAMUT_TOLERANCE,
          lastCheckedMs: Math.round(performance.now()),
          flaggedPoints,
        });
      }
    }
  }, 1);

  return null;
}
