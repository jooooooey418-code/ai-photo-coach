import { describe, expect, it } from 'vitest';
import { clampCropBox, correctAspect, longEdgeSize, mapBox, smoothCrop } from '../src/geometry';
import { inferMove } from '../src/hint';
import { shouldRestartCamera } from '../src/watchdog';

describe('mapBox', () => {
  it('places a full frame on a wider image with cover crop', () => {
    const rect = mapBox({ x: 0, y: 0, w: 1, h: 1 }, 200, 100, 100, 100);
    expect(rect.left).toBeCloseTo(-50);
    expect(rect.top).toBeCloseTo(0);
    expect(rect.width).toBeCloseTo(200);
    expect(rect.height).toBeCloseTo(100);
  });

  it('offsets a tall image vertically', () => {
    const rect = mapBox({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, 100, 200, 100, 100);
    expect(rect.left).toBeCloseTo(25);
    expect(rect.top).toBeCloseTo(0);
    expect(rect.width).toBeCloseTo(50);
    expect(rect.height).toBeCloseTo(100);
  });
});

describe('crop helpers', () => {
  it('rebuilds a box whose aspect does not match the frame', () => {
    const fixed = correctAspect({ x: 0.1, y: 0.2, w: 0.8, h: 0.3 });
    expect(fixed.w / fixed.h).toBeGreaterThan(0.85);
    expect(fixed.w / fixed.h).toBeLessThan(1.15);
    expect(correctAspect({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 })).toEqual({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 });
  });

  it('normalizes percent boxes', () => {
    const box = clampCropBox([10, 20, 40, 40]);
    expect(box).toEqual({ x: 0.1, y: 0.2, w: 0.4, h: 0.4 });
  });

  it('smooths toward the new box', () => {
    const next = smoothCrop({ x: 0, y: 0, w: 0.4, h: 0.4 }, { x: 1, y: 0, w: 0.4, h: 0.4 }, 0.4);
    expect(next.x).toBeCloseTo(0.4);
  });

  it('caps the long edge and does not upscale', () => {
    expect(longEdgeSize(1920, 1080, 896)).toEqual({ width: 896, height: 504 });
    expect(longEdgeSize(400, 300, 896)).toEqual({ width: 400, height: 300 });
  });
});

describe('inferMove', () => {
  it('reads a physical cue without promising a lens switch', () => {
    expect(inferMove('站遠一步，用 2x 拍。')?.direction).toBe('zoom');
    expect(inferMove('往左半步')?.badge).toBe('往左移');
    expect(inferMove('盤子往左半步。', '1x 俯拍 90°')?.direction).toBe('left');
    expect(inferMove('蹲低，把步道放進前景。')?.direction).toBe('lower');
    expect(inferMove('這樣就可以拍了')).toBeNull();
  });
});

describe('shouldRestartCamera', () => {
  const base = { hidden: false, active: true, readyState: 4, lastAdvanceAt: 5_000, startedAt: 0, now: 6_000 };

  it('ignores hidden, inactive, and warmup windows', () => {
    expect(shouldRestartCamera({ ...base, hidden: true })).toBe(false);
    expect(shouldRestartCamera({ ...base, active: false })).toBe(false);
    expect(shouldRestartCamera({ ...base, startedAt: 5_500, now: 6_000, readyState: 0 })).toBe(false);
  });

  it('restarts when frames stall or never arrive', () => {
    expect(shouldRestartCamera({ ...base, readyState: 1, startedAt: 0, now: 3_000 })).toBe(true);
    expect(shouldRestartCamera({ ...base, lastAdvanceAt: 3_000, now: 5_200 })).toBe(true);
    expect(shouldRestartCamera(base)).toBe(false);
  });
});
