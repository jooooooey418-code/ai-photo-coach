import { describe, expect, it } from 'vitest';
import {
  findUltraWideDeviceId,
  formatZoom,
  planZoom,
  presetStates,
  sliderRange,
  sourceCrop,
  suggestedZoom,
} from '../src/zoom';

describe('zoom planning', () => {
  it('uses hardware zoom when the track can do 0.5x and does not crop', () => {
    const plan = planZoom(0.5, { min: 0.5, max: 5 }, false);
    expect(plan).toMatchObject({ value: 0.5, hardwareZoom: 0.5, digitalZoom: 1, useUltraWide: false });
  });

  it('keeps a 2.5x request on the hardware zoom when it fits', () => {
    const plan = planZoom(2.5, { min: 1, max: 4 }, false);
    expect(plan.hardwareZoom).toBe(2.5);
    expect(plan.digitalZoom).toBe(1);
  });

  it('adds digital crop only above the hardware maximum', () => {
    const plan = planZoom(3, { min: 1, max: 2 }, false);
    expect(plan.hardwareZoom).toBe(2);
    expect(plan.digitalZoom).toBeCloseTo(1.5);
  });

  it('never fake-shrinks when 0.5x is unavailable', () => {
    const plan = planZoom(0.5, { min: 1, max: 3 }, false);
    expect(plan.value).toBeGreaterThanOrEqual(1);
    expect(plan.digitalZoom).toBe(1);
    expect(plan.useUltraWide).toBe(false);
    const digital = planZoom(2.5, null, false);
    expect(digital.hardwareZoom).toBeNull();
    expect(digital.digitalZoom).toBe(2.5);
  });

  it('uses an ultra-wide camera for 0.5x without cropping', () => {
    const plan = planZoom(0.6, { min: 1, max: 3 }, true);
    expect(plan).toMatchObject({ value: 0.5, digitalZoom: 1, useUltraWide: true, hardwareZoom: null });
  });

  it('starts the slider at 0.5x only when that magnification exists', () => {
    expect(sliderRange({ min: 0.5, max: 10 }, false)).toEqual({ min: 0.5, max: 5, step: 0.1 });
    expect(sliderRange({ min: 1, max: 4 }, false)).toEqual({ min: 1, max: 4, step: 0.1 });
    expect(sliderRange(null, false)).toEqual({ min: 1, max: 3, step: 0.1 });
    expect(sliderRange(null, true).min).toBe(0.5);
  });
});

describe('zoom presets and crop', () => {
  it('disables 0.5x with an explanation when the lens starts at 1x', () => {
    const half = presetStates({ min: 1, max: 3 }, false).find((item) => item.level === 0.5);
    expect(half).toEqual({ level: 0.5, enabled: false, title: '此瀏覽器鏡頭最低 1x' });
    expect(presetStates({ min: 0.5, max: 3 }, false).find((item) => item.level === 0.5)?.enabled).toBe(true);
    expect(presetStates(null, false).map((item) => item.level)).toEqual([0.5, 1, 2, 2.5, 3]);
  });

  it('crops the capture around center and refuses to shrink below 1x', () => {
    expect(sourceCrop(1000, 2000, 2)).toEqual({ sx: 250, sy: 500, sw: 500, sh: 1000 });
    expect(sourceCrop(800, 600, 0.5)).toEqual({ sx: 0, sy: 0, sw: 800, sh: 600 });
    expect(formatZoom(2.5)).toBe('2.5x');
  });

  it('reads a suggested magnification and an ultra-wide rear camera', () => {
    expect(suggestedZoom('站遠一點用 2.5x')).toBe(2.5);
    expect(suggestedZoom('2x 斜拍 45°')).toBe(2);
    expect(suggestedZoom('往左半步')).toBeNull();
    expect(
      findUltraWideDeviceId([
        { kind: 'videoinput', deviceId: 'front-uw', label: 'Front Ultra Wide' },
        { kind: 'videoinput', deviceId: 'main', label: 'Back Camera' },
        { kind: 'videoinput', deviceId: 'uw', label: 'Back Ultra Wide Camera' },
      ]),
    ).toBe('uw');
  });
});
