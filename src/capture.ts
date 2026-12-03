import { longEdgeSize } from './geometry';
import { sourceCrop } from './zoom';

export function dataUrlParts(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:(.*?);base64,([\s\S]*)$/.exec(dataUrl);
  if (!match?.[2]) throw new Error('圖片格式無法讀取');
  return { mimeType: match[1] || 'image/jpeg', base64: match[2] };
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  mirror: boolean,
  digitalZoom: number,
): void {
  const crop = sourceCrop(sourceWidth, sourceHeight, digitalZoom);
  ctx.save();
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
  ctx.restore();
}

export function jpegDataUrl(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  longEdge: number,
  quality: number,
  mirror: boolean,
  digitalZoom = 1,
): string {
  const size = longEdgeSize(sourceWidth, sourceHeight, longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立畫布');
  drawFrame(ctx, source, sourceWidth, sourceHeight, size.width, size.height, mirror, digitalZoom);
  return canvas.toDataURL('image/jpeg', quality);
}

export function jpegBlob(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  longEdge: number,
  quality: number,
  mirror: boolean,
  digitalZoom = 1,
): Promise<Blob> {
  const size = longEdgeSize(sourceWidth, sourceHeight, longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('無法建立畫布'));
  drawFrame(ctx, source, sourceWidth, sourceHeight, size.width, size.height, mirror, digitalZoom);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('無法輸出照片'))),
      'image/jpeg',
      quality,
    );
  });
}
