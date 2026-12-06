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

  it('gives zoom presets a 48px target and keeps the shutter at least that large', () => {
    const presets = css.slice(css.indexOf('.zoom-presets button {'), css.indexOf('.zoom-presets button.is-active'));
    expect(presets).toContain('min-height: 48px');
    const shutter = css.slice(css.indexOf('.shutter {'), css.indexOf('.shutter:active'));
    expect(shutter).toContain('min-height: 78px');
  });
});
