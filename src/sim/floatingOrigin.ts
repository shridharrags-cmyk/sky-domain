import type { Vec3 } from './types';

/**
 * 64-Bit Double-Precision Floating Origin Controller
 *
 * JavaScript numbers are IEEE-754 float64 (53 bits of significand precision -> ~1e-10 m at 250 km).
 * WebGL/GLSL vertex transforms & camera matrices are float32 (24 bits -> 15.6 mm ULP jitter at 250 km!).
 *
 * By snapping a 64-bit `origin` offset in exact multiples of `rebaseStepM` (default 2,048 m) whenever
 * the viewer drifts beyond `rebaseThresholdM`, every GPU-submitted position satisfies:
 *   |renderCoord| <= 2,048 m  ==>  float32 precision error <= 0.00025 m (sub-millimeter!)
 * even at (250,000 m, 15,000 m, 250,000 m) or beyond!
 */
export const DEFAULT_ORIGIN_REBASE_STEP_M = 2048;

export interface FloatingOriginState {
  originX: number;
  originY: number;
  originZ: number;
  rebaseCount: number;
}

export class FloatingOriginController {
  public originX = 0;
  public originY = 0;
  public originZ = 0;
  public rebaseCount = 0;
  public readonly stepM: number;

  constructor(stepM = DEFAULT_ORIGIN_REBASE_STEP_M) {
    this.stepM = Math.max(256, stepM);
  }

  public reset(): void {
    this.originX = 0;
    this.originY = 0;
    this.originZ = 0;
    this.rebaseCount = 0;
  }

  /**
   * Checks whether `worldPos` has drifted farther than `stepM` from the current floating origin.
   * Snaps origin to an exact integer multiple of `stepM` so procedural noise/grid phasing stays stable.
   * Returns `true` if a rebase occurred on this frame.
   */
  public update(worldX: number, worldY: number, worldZ: number): boolean {
    const dx = worldX - this.originX;
    const dy = worldY - this.originY;
    const dz = worldZ - this.originZ;
    if (
      Math.abs(dx) <= this.stepM &&
      Math.abs(dy) <= this.stepM &&
      Math.abs(dz) <= this.stepM
    ) {
      return false;
    }

    const nextX = Math.round(worldX / this.stepM) * this.stepM;
    const nextY = Math.round(worldY / this.stepM) * this.stepM;
    const nextZ = Math.round(worldZ / this.stepM) * this.stepM;

    if (nextX === this.originX && nextY === this.originY && nextZ === this.originZ) {
      return false;
    }

    this.originX = nextX;
    this.originY = nextY;
    this.originZ = nextZ;
    this.rebaseCount++;
    return true;
  }

  /** Convert 64-bit world coordinate -> 32-bit-safe render coordinate */
  public worldToRender(worldX: number, worldY: number, worldZ: number): Vec3 {
    return {
      x: worldX - this.originX,
      y: worldY - this.originY,
      z: worldZ - this.originZ,
    };
  }

  /** Convert render-space coordinate -> 64-bit world coordinate */
  public renderToWorld(renderX: number, renderY: number, renderZ: number): Vec3 {
    return {
      x: renderX + this.originX,
      y: renderY + this.originY,
      z: renderZ + this.originZ,
    };
  }

  /**
   * Computes the exact IEEE-754 float32 quantization error (meters) for a world point
   * after floating-origin rebasing vs naive world-space submission.
   */
  public measureFloat32Error(worldX: number, worldY: number, worldZ: number): {
    rebasedErrorM: number;
    naiveErrorM: number;
  } {
    const rx = worldX - this.originX;
    const ry = worldY - this.originY;
    const rz = worldZ - this.originZ;
    const rebasedErrorM = Math.hypot(
      Math.fround(rx) - rx,
      Math.fround(ry) - ry,
      Math.fround(rz) - rz,
    );
    const naiveErrorM = Math.hypot(
      Math.fround(worldX) - worldX,
      Math.fround(worldY) - worldY,
      Math.fround(worldZ) - worldZ,
    );
    return { rebasedErrorM, naiveErrorM };
  }
}
