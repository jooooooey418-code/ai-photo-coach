import { describe, expect, it } from 'vitest';
import { readViewportBox } from '../src/viewport';

describe('visible viewport', () => {
  it('uses visualViewport when the layout viewport is still the unfolded size', () => {
    const win = {
      innerWidth: 820,
      innerHeight: 900,
      visualViewport: { width: 344, height: 882, offsetTop: 0, offsetLeft: 12 },
    } as Window;
    expect(readViewportBox(win)).toEqual({ width: 344, height: 882, offsetTop: 0, offsetLeft: 12 });
  });

  it('falls back to the layout viewport and rounds to whole pixels', () => {
    const win = { innerWidth: 412.6, innerHeight: 914.4 } as Window;
    expect(readViewportBox(win)).toEqual({ width: 413, height: 914, offsetTop: 0, offsetLeft: 0 });
  });

  it('ignores a zero visualViewport and keeps the inner size', () => {
    const win = {
      innerWidth: 393,
      innerHeight: 852,
      visualViewport: { width: 0, height: 0, offsetTop: 20, offsetLeft: 0 },
    } as Window;
    expect(readViewportBox(win)).toEqual({ width: 393, height: 852, offsetTop: 20, offsetLeft: 0 });
  });
});
