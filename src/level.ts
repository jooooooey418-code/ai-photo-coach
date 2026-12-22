/** Snap the live line when the phone is within this many degrees of level. */
export const LEVEL_SNAP_DEG = 1.25;

/** Light EMA so the horizon line follows the phone without jittering. */
export const LEVEL_SMOOTH_ALPHA = 0.28;

/** Hide the overlay when the phone is too flat for a meaningful horizon. */
export const LEVEL_IN_PLANE_MIN = 0.38;

const DEG = Math.PI / 180;

export interface GravitySample {
  beta: number | null;
  gamma: number | null;
}

export interface HorizonReading {
  /** Screen-relative roll in degrees. 0 means the current screen edges are level. */
  roll: number;
  usable: boolean;
}

export function wrap180(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  let wrapped = degrees % 360;
  if (wrapped >= 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}

export function normalizeScreenAngle(angle: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(angle)) return 0;
  const wrapped = ((Math.round(angle) % 360) + 360) % 360;
  if (wrapped >= 45 && wrapped < 135) return 90;
  if (wrapped >= 135 && wrapped < 225) return 180;
  if (wrapped >= 225 && wrapped < 315) return 270;
  return 0;
}

/**
 * Gravity in the device frame from W3C beta/gamma.
 * Chromium / WebKit: gx = sin(γ), gy = −sin(β) cos(γ).
 */
export function gravityFromOrientation(beta: number, gamma: number): { x: number; y: number; z: number } {
  const betaRad = beta * DEG;
  const gammaRad = gamma * DEG;
  return {
    x: Math.sin(gammaRad),
    y: -Math.sin(betaRad) * Math.cos(gammaRad),
    z: Math.cos(betaRad) * Math.cos(gammaRad),
  };
}

/** Rotate a device-frame vector into the current screen frame. */
export function gravityInScreen(
  gravity: { x: number; y: number },
  screenAngle: number,
): { x: number; y: number } {
  switch (normalizeScreenAngle(screenAngle)) {
    case 90:
      return { x: gravity.y, y: -gravity.x };
    case 180:
      return { x: -gravity.x, y: -gravity.y };
    case 270:
      return { x: -gravity.y, y: gravity.x };
    default:
      return { x: gravity.x, y: gravity.y };
  }
}

export function horizonFromOrientation(
  sample: GravitySample,
  screenAngle: number,
): HorizonReading {
  if (sample.beta == null || sample.gamma == null) return { roll: 0, usable: false };
  if (!Number.isFinite(sample.beta) || !Number.isFinite(sample.gamma)) {
    return { roll: 0, usable: false };
  }
  const gravity = gravityFromOrientation(sample.beta, sample.gamma);
  const screen = gravityInScreen(gravity, screenAngle);
  const inPlane = Math.hypot(screen.x, screen.y);
  if (inPlane < LEVEL_IN_PLANE_MIN) return { roll: 0, usable: false };
  const roll = wrap180((Math.atan2(screen.x, -screen.y) * 180) / Math.PI);
  return { roll, usable: true };
}

export function isHorizonLevel(roll: number, snap = LEVEL_SNAP_DEG): boolean {
  return Number.isFinite(roll) && Math.abs(wrap180(roll)) <= snap;
}

/** Shortest-path EMA so ±180° wrap does not jump the line across the frame. */
export function smoothAngle(prev: number | null, next: number, alpha = LEVEL_SMOOTH_ALPHA): number {
  const target = wrap180(next);
  if (prev == null || !Number.isFinite(prev)) return target;
  const mix = Math.min(1, Math.max(0, alpha));
  return wrap180(prev + mix * wrap180(target - prev));
}

/** Keep the drawn line from spinning through vertical while still showing tilt. */
export function displayRoll(roll: number, limit = 40): number {
  const wrapped = wrap180(roll);
  if (wrapped > limit) return limit;
  if (wrapped < -limit) return -limit;
  return wrapped;
}

export function horizonLineTransform(roll: number): string {
  return `rotate(${-displayRoll(roll)}deg)`;
}
