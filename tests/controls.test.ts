import { describe, expect, it } from 'vitest';
import { actionFace, canCapture, safetyLabel } from '../src/controls';

describe('safety switch', () => {
  it('keeps the center button on coaching while locked', () => {
    expect(actionFace(true, false)).toBe('coach');
    expect(actionFace(true, true)).toBe('analyzing');
    expect(canCapture(true)).toBe(false);
    expect(safetyLabel(true)).toBe('🔒 AI 觀看');
  });

  it('arms the shutter only when the safety is unlocked', () => {
    expect(actionFace(false, false)).toBe('shutter');
    expect(actionFace(false, true)).toBe('shutter');
    expect(canCapture(false)).toBe(true);
    expect(safetyLabel(false)).toBe('🔓 解鎖拍照');
  });
});
