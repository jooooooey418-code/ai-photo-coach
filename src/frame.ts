import { sourceCrop, type SourceCrop } from './zoom';

export type FrameMode = 'four' | 'full';

export const FRAME_RATIO = 4 / 5;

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
