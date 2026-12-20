/**
 * GPU renderer detection and quality-tier budgets.
 * Uses WEBGL_debug_renderer_info renderer string (never user agent).
 */

export type QualityTier = 'low' | 'balanced' | 'high';

export interface TierBudget {
  readonly label: string;
  readonly maxDrawCalls: number;
  readonly maxTriangles: number;
  readonly maxParticles: number;
  readonly particleCount: number;
  readonly shadowMapSize: number;
  readonly shadowsEnabled: boolean;
  readonly pixelRatioCap: number;
  readonly gradeScale: number;
  readonly rockInstances: number;
  readonly grassInstances: number;
}

export const TIER_BUDGETS: Record<QualityTier, TierBudget> = {
  low: {
    label: 'Low',
    maxDrawCalls: 80,
    maxTriangles: 600_000,
    maxParticles: 5_000,
    particleCount: 420,
    shadowMapSize: 512,
    shadowsEnabled: false,
    pixelRatioCap: 1.0,
    gradeScale: 0.75,
    rockInstances: 24,
    grassInstances: 110,
  },
  balanced: {
    label: 'Balanced',
    maxDrawCalls: 150,
    maxTriangles: 1_500_000,
    maxParticles: 20_000,
    particleCount: 950,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    pixelRatioCap: 1.5,
    gradeScale: 1.0,
    rockInstances: 42,
    grassInstances: 240,
  },
  high: {
    label: 'High',
    maxDrawCalls: 300,
    maxTriangles: 3_000_000,
    maxParticles: 60_000,
    particleCount: 1800,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    pixelRatioCap: 2.0,
    gradeScale: 1.0,
    rockInstances: 64,
    grassInstances: 420,
  },
};

export interface GpuProbeResult {
  readonly isSoftwareGl: boolean;
  readonly rendererName: string;
  readonly recommendedTier: QualityTier;
}

let cachedProbe: GpuProbeResult | null = null;

export function probeGpuRenderer(): GpuProbeResult {
  if (cachedProbe) return cachedProbe;
  if (typeof document === 'undefined') {
    cachedProbe = {
      isSoftwareGl: true,
      rendererName: 'Unknown (SSR)',
      recommendedTier: 'low',
    };
    return cachedProbe;
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedProbe = {
        isSoftwareGl: true,
        rendererName: 'WebGL2 Unavailable',
        recommendedTier: 'low',
      };
      return cachedProbe;
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererName = String(gl.getParameter(param) ?? 'WebGL2 Renderer');
    const isSoftwareGl =
      /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    const recommendedTier: QualityTier = isSoftwareGl ? 'low' : 'balanced';
    cachedProbe = { isSoftwareGl, rendererName, recommendedTier };
    return cachedProbe;
  } catch {
    cachedProbe = {
      isSoftwareGl: true,
      rendererName: 'WebGL2 Probe Error',
      recommendedTier: 'low',
    };
    return cachedProbe;
  }
}
