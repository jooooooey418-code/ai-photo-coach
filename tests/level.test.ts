import { describe, expect, it } from 'vitest';
import { levelIndicatorRect, viewfinderFrameRect } from '../src/frame';
import {
  displayRoll,
  foldHorizonRoll,
  horizonFromOrientation,
  horizonLineTransform,
  isHorizonLevel,
  LEVEL_RELEASE_DEG,
  LEVEL_SNAP_DEG,
  nextHorizonLock,
  smoothAngle,
  wrap180,
} from '../src/level';
import {
  attachLevelSensor,
  orientationPermissionNeeded,
  requestOrientationPermission,
  type LevelSensorHost,
  type OrientationLike,
} from '../src/levelSensor';
import { sanitizeSettings } from '../src/settings';

describe('horizon roll', () => {
  it('reads portrait level and left-right tilt from beta/gamma', () => {
    expect(horizonFromOrientation({ beta: 90, gamma: 0 }, 0)).toEqual({ roll: 0, usable: true });
    expect(horizonFromOrientation({ beta: 90, gamma: 10 }, 0).roll).toBeCloseTo(10, 5);
    expect(horizonFromOrientation({ beta: 90, gamma: -8 }, 0).roll).toBeCloseTo(-8, 5);
  });

  it('treats landscape 90° and 270° holds as level when the screen is upright', () => {
    expect(horizonFromOrientation({ beta: 0, gamma: 90 }, 90).roll).toBeCloseTo(0, 5);
    expect(horizonFromOrientation({ beta: 0, gamma: -90 }, 270).roll).toBeCloseTo(0, 5);
    expect(horizonFromOrientation({ beta: -90, gamma: 80 }, 90).roll).toBeCloseTo(10, 5);
  });

  it('treats upside-down portrait as level at 180°', () => {
    expect(horizonFromOrientation({ beta: -90, gamma: 0 }, 180).roll).toBeCloseTo(0, 5);
  });

  it('marks missing or nearly flat readings as unusable', () => {
    expect(horizonFromOrientation({ beta: null, gamma: 0 }, 0).usable).toBe(false);
    expect(horizonFromOrientation({ beta: 0, gamma: 0 }, 0).usable).toBe(false);
    expect(horizonFromOrientation({ beta: 8, gamma: 4 }, 0).usable).toBe(false);
  });
});

describe('level snap, wrap, and smoothing', () => {
  it('snaps inside ±1.25° and stays unlocked just outside', () => {
    expect(LEVEL_SNAP_DEG).toBeGreaterThanOrEqual(1);
    expect(LEVEL_SNAP_DEG).toBeLessThanOrEqual(1.5);
    expect(LEVEL_RELEASE_DEG).toBeGreaterThanOrEqual(1.75);
    expect(LEVEL_RELEASE_DEG).toBeLessThanOrEqual(2);
    expect(isHorizonLevel(0)).toBe(true);
    expect(isHorizonLevel(1.2)).toBe(true);
    expect(isHorizonLevel(-1.25)).toBe(true);
    expect(isHorizonLevel(1.4)).toBe(false);
    expect(isHorizonLevel(179)).toBe(false);
  });

  it('uses hysteresis so 1.2°/1.3° tremor does not flicker the gold lock', () => {
    expect(nextHorizonLock(false, 1.3)).toBe(false);
    expect(nextHorizonLock(false, 1.2)).toBe(true);
    expect(nextHorizonLock(true, 1.3)).toBe(true);
    expect(nextHorizonLock(true, 1.79)).toBe(true);
    expect(nextHorizonLock(true, 1.8)).toBe(false);
    expect(nextHorizonLock(true, -1.79)).toBe(true);
    expect(nextHorizonLock(true, -1.8)).toBe(false);

    const countSwitches = (samples: number[]) => {
      let locked = false;
      let switches = 0;
      for (const sample of samples) {
        const next = nextHorizonLock(locked, sample);
        if (next !== locked) switches += 1;
        locked = next;
      }
      return switches;
    };

    const alternating = Array.from({ length: 60 }, (_, index) => (index % 2 === 0 ? 1.2 : 1.3));
    expect(countSwitches(alternating)).toBe(1);

    const noise = Array.from({ length: 120 }, (_, index) => 1.25 + (index % 2 === 0 ? -0.15 : 0.15));
    expect(countSwitches(noise)).toBe(1);
  });

  it('wraps across ±180° instead of jumping the long way', () => {
    expect(wrap180(190)).toBeCloseTo(-170);
    expect(wrap180(-190)).toBeCloseTo(170);
    expect(wrap180(180)).toBeCloseTo(-180);
    expect(wrap180(-180)).toBeCloseTo(-180);
    const smoothed = smoothAngle(179, -179, 0.5);
    expect(Math.abs(Math.abs(smoothed) - 180)).toBeLessThan(2);
  });

  it('eases toward the new angle without overshooting', () => {
    expect(smoothAngle(null, 12)).toBe(12);
    expect(smoothAngle(0, 10, 0.25)).toBeCloseTo(2.5);
    expect(smoothAngle(10, 10, 0.25)).toBeCloseTo(10);
  });

  it('rotates the live line opposite the phone roll and clamps extreme tilt', () => {
    expect(horizonLineTransform(0)).toBe('rotate(0deg)');
    expect(horizonLineTransform(12)).toBe('rotate(-12deg)');
    expect(displayRoll(80)).toBe(40);
    expect(horizonLineTransform(-80)).toBe('rotate(40deg)');
  });

  it('folds ±180° so the drawn line does not jump when roll wraps', () => {
    expect(foldHorizonRoll(175)).toBeCloseTo(-5);
    expect(foldHorizonRoll(180)).toBeCloseTo(0);
    expect(foldHorizonRoll(-175)).toBeCloseTo(5);
    expect(foldHorizonRoll(-180)).toBeCloseTo(0);

    const sweepForward = [175, 180, -175].map((roll) => displayRoll(roll));
    expect(sweepForward[0]).toBeCloseTo(-5);
    expect(sweepForward[1]).toBeCloseTo(0);
    expect(sweepForward[2]).toBeCloseTo(5);
    expect(Math.abs(sweepForward[1]! - sweepForward[0]!)).toBeLessThan(10);
    expect(Math.abs(sweepForward[2]! - sweepForward[1]!)).toBeLessThan(10);

    const sweepBack = [-175, -180, 175].map((roll) => displayRoll(roll));
    expect(sweepBack[0]).toBeCloseTo(5);
    expect(sweepBack[1]).toBeCloseTo(0);
    expect(sweepBack[2]).toBeCloseTo(-5);
    expect(Math.abs(sweepBack[1]! - sweepBack[0]!)).toBeLessThan(10);
    expect(Math.abs(sweepBack[2]! - sweepBack[1]!)).toBeLessThan(10);

    expect(horizonLineTransform(175)).toBe('rotate(5deg)');
    expect(horizonLineTransform(-175)).toBe('rotate(-5deg)');
  });
});

describe('level overlay stays inside the viewfinder', () => {
  it('centers the indicator in 4:5 and 滿版 frames', () => {
    for (const mode of ['four', 'full'] as const) {
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 900, height: 500 },
      ]) {
        const frame = viewfinderFrameRect(viewport.width, viewport.height, mode);
        const indicator = levelIndicatorRect(frame);
        expect(indicator.left).toBeGreaterThanOrEqual(frame.left - 0.01);
        expect(indicator.top).toBeGreaterThanOrEqual(frame.top - 0.01);
        expect(indicator.left + indicator.width).toBeLessThanOrEqual(frame.left + frame.width + 0.01);
        expect(indicator.top + indicator.height).toBeLessThanOrEqual(frame.top + frame.height + 0.01);
        expect(indicator.left + indicator.width / 2).toBeCloseTo(frame.left + frame.width / 2);
        expect(indicator.top + indicator.height / 2).toBeCloseTo(frame.top + frame.height / 2);
      }
    }
  });
});

describe('level setting', () => {
  it('defaults the horizon line on and remembers an explicit off', () => {
    expect(sanitizeSettings({}).showLevel).toBe(true);
    expect(sanitizeSettings({ showLevel: false }).showLevel).toBe(false);
  });
});

function fakeHost(options?: {
  requestPermission?: () => Promise<string>;
  angle?: number;
}): LevelSensorHost & { emit: (event: OrientationLike) => void; listeners: number; timers: Array<() => void> } {
  const listeners = new Set<(event: OrientationLike) => void>();
  const timers: Array<() => void> = [];
  return {
    listeners: 0,
    timers,
    addEventListener(_type, listener) {
      listeners.add(listener);
      this.listeners = listeners.size;
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
      this.listeners = listeners.size;
    },
    screenAngle() {
      return options?.angle ?? 0;
    },
    requestPermission: options?.requestPermission,
    setTimeout(handler) {
      timers.push(handler);
      return timers.length;
    },
    clearTimeout(id) {
      timers[id - 1] = () => undefined;
    },
    emit(event) {
      for (const listener of listeners) listener(event);
    },
  };
}

describe('orientation sensor lifecycle', () => {
  it('detects the iOS permission gate only when requestPermission exists', () => {
    expect(orientationPermissionNeeded(undefined)).toBe(false);
    expect(orientationPermissionNeeded(async () => 'granted')).toBe(true);
  });

  it('starts after a granted permission and removes the listener on stop', async () => {
    const host = fakeHost({ requestPermission: async () => 'granted' });
    const readings: number[] = [];
    const sensor = attachLevelSensor(host, {
      onReading: (reading) => {
        if (reading.usable) readings.push(reading.roll);
      },
      onUnavailable: () => undefined,
    });
    await expect(sensor.requestAccess()).resolves.toBe('granted');
    expect(sensor.listening).toBe(false);
    await expect(sensor.enableFromGesture()).resolves.toBe('granted');
    expect(sensor.listening).toBe(true);
    expect(host.listeners).toBe(1);
    host.emit({ beta: 90, gamma: 0 });
    expect(readings[0]).toBeCloseTo(0);
    sensor.stop();
    expect(sensor.listening).toBe(false);
    expect(host.listeners).toBe(0);
    host.emit({ beta: 90, gamma: 12 });
    expect(readings).toHaveLength(1);
  });

  it('does not listen when permission is denied', async () => {
    const host = fakeHost({ requestPermission: async () => 'denied' });
    const sensor = attachLevelSensor(host, {
      onReading: () => undefined,
      onUnavailable: () => undefined,
    });
    await expect(sensor.enableFromGesture()).resolves.toBe('denied');
    expect(sensor.listening).toBe(false);
    expect(host.listeners).toBe(0);
    await expect(requestOrientationPermission(async () => 'denied')).resolves.toBe('denied');
  });

  it('reports unavailable when a desktop host never fires a usable sample', async () => {
    const host = fakeHost();
    let unavailable = 0;
    const sensor = attachLevelSensor(host, {
      onReading: () => undefined,
      onUnavailable: () => {
        unavailable += 1;
      },
    });
    await sensor.enableFromGesture();
    expect(sensor.listening).toBe(true);
    host.emit({ beta: null, gamma: null });
    host.timers[0]?.();
    expect(unavailable).toBe(1);
    sensor.stop();
    expect(host.listeners).toBe(0);
  });
});
