import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('camera chrome layout', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const app = readFileSync('src/app.ts', 'utf8');

  it('keeps the coaching cue and downward hints above the bottom safe area', () => {
    const cue = css.slice(css.indexOf('.cue {'), css.indexOf('.cue p'));
    expect(cue).toContain('safe-area-inset-bottom');
    expect(cue).toContain('max(');
    const hintStart = css.indexOf('.hint.dir-down');
    const hint = css.slice(hintStart, hintStart + 240);
    expect(hint).toContain('safe-area-inset-bottom');
  });

  it('does not open the fine zoom slider just because a suggestion appeared', () => {
    expect(app).not.toMatch(/zoomFineOpen\s*=\s*true/);
  });

  it('keeps overlay text at least 20px, and the coaching line at least 22px', () => {
    const mins: Record<string, number> = {
      '.cue-line': 22,
      '.cue-meta': 20,
      '.hint': 20,
      '.frame-label': 20,
      '.ready-pill': 20,
      '.zoom-readout': 20,
      '.zoom-presets button': 20,
      '.zoom-apply': 20,
      '.safety': 20,
      '.shoot-slot .action-main': 20,
      '.action-label': 20,
      '.action-icon': 20,
      '.shutter': 20,
      '.mode': 20,
      '.ratio-toggle button': 20,
      '.demo-badge': 20,
      '.tools-summary': 20,
    };
    for (const [selector, min] of Object.entries(mins)) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const blocks = [...css.matchAll(new RegExp(`${escaped}\\s*\\{[^}]*\\}`, 'g'))].map((match) => match[0]);
      const sized = blocks.map((block) => block.match(/font-size:\s*(\d+(?:\.\d+)?)px/)).find((size) => size);
      expect(sized, `${selector} font-size`).toBeTruthy();
      expect(Number(sized![1]), selector).toBeGreaterThanOrEqual(min);
    }
  });

  it('puts the apply chip on the thumb side without taking a row', () => {
    const apply = css.slice(css.indexOf('.zoom-apply {'), css.indexOf('.zoom-presets'));
    expect(apply).toContain('right: 8px');
    expect(apply).toContain('position: absolute');
    const landscape = css.slice(css.indexOf('@media (orientation: landscape)'));
    expect(landscape).toContain('left: 8px');
    expect(landscape).toContain('right: auto');
  });

  it('keeps the horizon overlay centered, non-interactive, and labeled 水平線', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('id="level-btn"');
    expect(html).toContain('aria-label="水平線"');
    expect(html).toContain('id="level"');
    const overlay = css.slice(css.indexOf('.level {'), css.indexOf('.level-tick'));
    expect(overlay).toContain('pointer-events: none');
    expect(app).toContain('levelIndicatorRect');
    expect(app).toContain('enableLevelFromGesture');
    expect(app).toContain('pauseLevelSensor');
    expect(app).toContain('resumeLevelSensor');
  });

  it('gives zoom presets a 48px target and keeps the shutter at least that large', () => {
    const presets = css.slice(css.indexOf('.zoom-presets button {'), css.indexOf('.zoom-presets button.is-active'));
    expect(presets).toContain('min-height: 48px');
    const shutter = css.slice(css.indexOf('.shutter {'), css.indexOf('.shutter:active'));
    expect(shutter).toContain('min-height: 78px');
  });
});
