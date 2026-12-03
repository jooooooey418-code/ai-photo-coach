import { frameCrop, type FrameMode } from './frame';
import { longEdgeSize } from './geometry';

export function dataUrlParts(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:(.*?);base64,([\s\S]*)$/.exec(dataUrl);
  if (!match?.[2]) throw new Error('圖片格式無法讀取');
  return { mimeType: match[1] || 'image/jpeg', base64: match[2] };
}

export function jpegDataUrl(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  longEdge: number,
  quality: number,
  mirror: boolean,
  digitalZoom = 1,
  frame: FrameMode = 'four',
): string {
  const canvas = captureCanvas(source, sourceWidth, sourceHeight, longEdge, mirror, digitalZoom, frame);
  return canvas.toDataURL('image/jpeg', quality);
}

export function captureCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  longEdge: number,
  mirror: boolean,
  digitalZoom = 1,
  frame: FrameMode = 'four',
): HTMLCanvasElement {
  const crop = frameCrop(sourceWidth, sourceHeight, digitalZoom, frame);
  const size = longEdgeSize(crop.sw, crop.sh, longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.save();
  if (mirror) {
    ctx.translate(size.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size.width, size.height);
  ctx.restore();
  return canvas;
}

export function jpegBlob(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  longEdge: number,
  quality: number,
  mirror: boolean,
  digitalZoom = 1,
  frame: FrameMode = 'four',
): Promise<Blob> {
  const canvas = captureCanvas(source, sourceWidth, sourceHeight, longEdge, mirror, digitalZoom, frame);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('無法輸出照片'))),
      'image/jpeg',
      quality,
    );
  });
}
