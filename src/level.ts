/** Enter the gold level-lock when the phone is within this many degrees of level. */
export const LEVEL_SNAP_DEG = 1.25;

/** Leave level-lock only after the phone tilts past this wider threshold. */
export const LEVEL_RELEASE_DEG = 1.8;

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

/**
 * Keep the gold lock stable under hand tremor.
 * Enter at ±LEVEL_SNAP_DEG, leave only at ±LEVEL_RELEASE_DEG.
 */
export function nextHorizonLock(
  prevLocked: boolean,
  roll: number,
  enter = LEVEL_SNAP_DEG,
  release = LEVEL_RELEASE_DEG,
): boolean {
  if (!Number.isFinite(roll)) return false;
  const abs = Math.abs(wrap180(roll));
  if (prevLocked) return abs < release;
  return abs <= enter;
}

/** Shortest-path EMA so ±180° wrap does not jump the line across the frame. */
export function smoothAngle(prev: number | null, next: number, alpha = LEVEL_SMOOTH_ALPHA): number {
  const target = wrap180(next);
  if (prev == null || !Number.isFinite(prev)) return target;
  const mix = Math.min(1, Math.max(0, alpha));
  return wrap180(prev + mix * wrap180(target - prev));
}

/**
 * A horizon line is 180°-symmetric, so fold into (-90°, 90°] before clamping.
 * That keeps +175° → -175° from jumping across the ±40° display limits.
 */
export function foldHorizonRoll(roll: number): number {
  let folded = wrap180(roll);
  if (folded > 90) folded -= 180;
  if (folded <= -90) folded += 180;
  return folded;
}

/** Keep the drawn line from spinning through vertical while still showing tilt. */
export function displayRoll(roll: number, limit = 40): number {
  const folded = foldHorizonRoll(roll);
  if (folded > limit) return limit;
  if (folded < -limit) return -limit;
  return folded;
}

export function horizonLineTransform(roll: number): string {
  return `rotate(${-displayRoll(roll)}deg)`;
}
