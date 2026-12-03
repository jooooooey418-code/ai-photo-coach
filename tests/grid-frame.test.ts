import { describe, expect, it } from 'vitest';
import { mapBoxIntoFrame, thirdsLines, viewfinderFrameRect } from '../src/frame';

describe('rule-of-thirds grid follows the capture frame', () => {
  it('keeps the grid inside a tall phone 4:5 frame', () => {
    const viewport = { width: 390, height: 844 };
    const frame = viewfinderFrameRect(viewport.width, viewport.height, 'four');
    const lines = thirdsLines(frame);
    expect(frame.width / frame.height).toBeCloseTo(0.8);
    expect(frame.left).toBeGreaterThanOrEqual(0);
    expect(frame.top).toBeGreaterThan(0);
    expect(frame.left + frame.width).toBeLessThanOrEqual(viewport.width + 0.01);
    expect(frame.top + frame.height).toBeLessThan(viewport.height);
    expect(lines.x1).toBeGreaterThan(frame.left);
    expect(lines.x2).toBeLessThan(frame.left + frame.width);
    expect(lines.y1).toBeGreaterThan(viewport.height / 3);
    expect(lines.y2).toBeLessThan((viewport.height * 2) / 3);
  });

  it('pillarboxes the 4:5 grid on a wide unfolded screen', () => {
    const viewport = { width: 900, height: 500 };
    const frame = viewfinderFrameRect(viewport.width, viewport.height, 'four');
    const lines = thirdsLines(frame);
    expect(frame.height).toBeCloseTo(viewport.height);
    expect(frame.width).toBeCloseTo(viewport.height * 0.8);
    expect(frame.left).toBeCloseTo((viewport.width - frame.width) / 2);
    expect(lines.x1).toBeGreaterThan(viewport.width / 3);
    expect(lines.x2).toBeLessThan((viewport.width * 2) / 3);
  });

  it('uses the full viewfinder when framing is 滿版', () => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 900, height: 500 },
    ]) {
      const frame = viewfinderFrameRect(viewport.width, viewport.height, 'full');
      expect(frame).toEqual({ left: 0, top: 0, width: viewport.width, height: viewport.height });
      const lines = thirdsLines(frame);
      expect(lines.x1).toBeCloseTo(viewport.width / 3);
      expect(lines.y2).toBeCloseTo((viewport.height * 2) / 3);
    }
  });

  it('places a coaching box inside the 4:5 frame and across the full frame', () => {
    const tall = viewfinderFrameRect(390, 844, 'four');
    const fullBox = mapBoxIntoFrame({ x: 0, y: 0, w: 1, h: 1 }, tall);
    expect(fullBox).toEqual(tall);
    const inner = mapBoxIntoFrame({ x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, tall);
    expect(inner.left).toBeGreaterThan(tall.left);
    expect(inner.top).toBeGreaterThan(tall.top);
    expect(inner.left + inner.width).toBeLessThan(tall.left + tall.width);
    expect(inner.top + inner.height).toBeLessThan(tall.top + tall.height);

    const wide = viewfinderFrameRect(900, 500, 'full');
    expect(mapBoxIntoFrame({ x: 0, y: 0, w: 1, h: 1 }, wide)).toEqual(wide);
  });
});
