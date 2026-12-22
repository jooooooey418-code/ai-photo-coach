import type { PixelRect } from './geometry';
import type { CropBox } from './types';
import { sourceCrop, type SourceCrop } from './zoom';

export type FrameMode = 'four' | 'full';

export const FRAME_RATIO = 4 / 5;

/** The centered 4:5 capture window, or the whole viewfinder in 滿版 mode. */
export function viewfinderFrameRect(viewportW: number, viewportH: number, mode: FrameMode): PixelRect {
  const width = Math.max(0, viewportW);
  const height = Math.max(0, viewportH);
  if (mode === 'full' || width === 0 || height === 0) {
    return { left: 0, top: 0, width, height };
  }
  const frameWidth = Math.min(width, height * FRAME_RATIO);
  const frameHeight = frameWidth / FRAME_RATIO;
  return {
    left: (width - frameWidth) / 2,
    top: (height - frameHeight) / 2,
    width: frameWidth,
    height: frameHeight,
  };
}

/** Center a compact horizon indicator inside the active capture frame. */
export function levelIndicatorRect(frame: PixelRect): PixelRect {
  const width = Math.min(Math.max(frame.width * 0.58, 128), 228);
  const height = 24;
  return {
    left: frame.left + (frame.width - width) / 2,
    top: frame.top + frame.height / 2 - height / 2,
    width,
    height,
  };
}

/** Place a normalized box inside the active capture frame. */
export function mapBoxIntoFrame(box: CropBox, frame: PixelRect): PixelRect {
  return {
    left: frame.left + box.x * frame.width,
    top: frame.top + box.y * frame.height,
    width: box.w * frame.width,
    height: box.h * frame.height,
  };
}

export function thirdsLines(rect: PixelRect): { x1: number; x2: number; y1: number; y2: number } {
  return {
    x1: rect.left + rect.width / 3,
    x2: rect.left + (rect.width * 2) / 3,
    y1: rect.top + rect.height / 3,
    y2: rect.top + (rect.height * 2) / 3,
  };
}

/** Center 4:5 crop inside the digitally zoomed region. Full mode keeps the zoom crop only. */
export function frameCrop(
  width: number,
  height: number,
  digitalZoom: number,
  mode: FrameMode,
): SourceCrop {
  const zoomed = sourceCrop(width, height, digitalZoom);
  if (mode === 'full') return zoomed;
  const current = zoomed.sw / zoomed.sh;
  let sw = zoomed.sw;
  let sh = zoomed.sh;
  if (current > FRAME_RATIO) sw = zoomed.sh * FRAME_RATIO;
  else if (current < FRAME_RATIO) sh = zoomed.sw / FRAME_RATIO;
  return {
    sx: zoomed.sx + (zoomed.sw - sw) / 2,
    sy: zoomed.sy + (zoomed.sh - sh) / 2,
    sw,
    sh,
  };
}
