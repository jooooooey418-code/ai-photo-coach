import { SMOOTH_ALPHA } from './config';
import type { CropBox } from './types';

export interface PixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Map a normalized crop onto a viewfinder that uses object-fit: cover.
 * vw/vh are the media's pixel size; cw/ch are the element box.
 */
export function mapBox(box: CropBox, vw: number, vh: number, cw: number, ch: number): PixelRect {
  const safeVw = vw > 0 ? vw : 1;
  const safeVh = vh > 0 ? vh : 1;
  const s = Math.max(cw / safeVw, ch / safeVh);
  const offX = (cw - safeVw * s) / 2;
  const offY = (ch - safeVh * s) / 2;
  return {
    left: offX + box.x * safeVw * s,
    top: offY + box.y * safeVh * s,
    width: box.w * safeVw * s,
    height: box.h * safeVh * s,
  };
}

export function clamp01(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Bring 0–1, 0–100, or 0–1000 numbers onto a 0–1 scale. */
export function normalizeScale(values: number[]): number[] {
  const max = Math.max(...values.filter((n) => Number.isFinite(n)), 0);
  if (max <= 1) return values;
  if (max <= 100) return values.map((n) => n / 100);
  return values.map((n) => n / 1000);
}

/**
 * The crop's pixel aspect should stay within 15% of the frame aspect.
 * That is equivalent to normalized w/h being near 1, so a mismatched box
 * is rebuilt around its center.
 */
export function correctAspect(box: CropBox): CropBox {
  const { x, y, w, h } = box;
  if (h <= 0 || w <= 0) return box;
  const ratio = w / h;
  if (ratio >= 0.85 && ratio <= 1.15) return box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  let side = clamp01((w + h) / 2, 0.1, 1);
  const room = Math.min(cx * 2, (1 - cx) * 2, cy * 2, (1 - cy) * 2, 1);
  if (room >= 0.1) side = Math.min(side, room);
  side = clamp01(side, 0.1, 1);
  let nx = cx - side / 2;
  let ny = cy - side / 2;
  nx = clamp01(nx, 0, 1 - side);
  ny = clamp01(ny, 0, 1 - side);
  return { x: nx, y: ny, w: side, h: side };
}

export function clampCropBox(raw: number[]): CropBox | null {
  if (raw.length < 4) return null;
  const scaled = normalizeScale(raw.slice(0, 4).map((n) => Number(n)));
  if (!scaled.every((n) => Number.isFinite(n))) return null;
  let [x, y, w, h] = scaled;
  x = clamp01(x, 0, 1);
  y = clamp01(y, 0, 1);
  w = clamp01(w, 0.1, 1);
  h = clamp01(h, 0.1, 1);
  if (x + w > 1) w = Math.max(0.1, 1 - x);
  if (y + h > 1) h = Math.max(0.1, 1 - y);
  if (x + w > 1) x = 1 - w;
  if (y + h > 1) y = 1 - h;
  x = clamp01(x, 0, 1);
  y = clamp01(y, 0, 1);
  return correctAspect({ x, y, w, h });
}

/** Keep a smoothed box inside the frame without changing its aspect again. */
export function fitBox(box: CropBox): CropBox {
  const w = clamp01(box.w, 0.1, 1);
  const h = clamp01(box.h, 0.1, 1);
  const x = clamp01(box.x, 0, 1 - w);
  const y = clamp01(box.y, 0, 1 - h);
  return { x, y, w, h };
}

export function smoothCrop(prev: CropBox | null, next: CropBox, alpha = SMOOTH_ALPHA): CropBox {
  if (!prev) return next;
  const mix = (a: number, b: number) => a + alpha * (b - a);
  return fitBox({
    x: mix(prev.x, next.x),
    y: mix(prev.y, next.y),
    w: mix(prev.w, next.w),
    h: mix(prev.h, next.h),
  });
}

export function longEdgeSize(
  width: number,
  height: number,
  longEdge: number,
): { width: number; height: number } {
  const max = Math.max(width, height);
  if (max <= 0 || longEdge <= 0) return { width: 1, height: 1 };
  const scale = Math.min(1, longEdge / max);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
