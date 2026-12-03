export type LookId = 'original' | 'fuji' | 'leica' | 'gold';

export const LOOKS: { id: LookId; label: string }[] = [
  { id: 'original', label: '原圖' },
  { id: 'fuji', label: '日系清透' },
  { id: 'leica', label: '萊卡對比' },
  { id: 'gold', label: '暖金黃昏' },
];

function clamp8(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function contrast(value: number, amount: number): number {
  return (value - 128) * amount + 128;
}

/** Lift the shadows toward white without clipping the highlights as hard. */
function lift(value: number, amount: number): number {
  return value + (255 - value) * (amount / 255);
}

export function applyLook(pixels: Uint8ClampedArray, look: LookId): Uint8ClampedArray {
  if (look === 'original') return pixels;
  const out = new Uint8ClampedArray(pixels);
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i] ?? 0;
    const g = out[i + 1] ?? 0;
    const b = out[i + 2] ?? 0;
    if (look === 'fuji') {
      out[i] = clamp8(lift(r, 18) * 0.96 + 6);
      out[i + 1] = clamp8(lift(g, 16) * 1.02 + 8);
      out[i + 2] = clamp8(lift(b, 14) * 1.1 + 14);
    } else if (look === 'leica') {
      out[i] = clamp8(contrast(r, 1.35) - 6);
      out[i + 1] = clamp8(contrast(g, 1.28) - 4);
      out[i + 2] = clamp8(contrast(b, 1.22) - 2);
    } else {
      out[i] = clamp8(r * 1.14 + 22);
      out[i + 1] = clamp8(g * 1.02 + 8);
      out[i + 2] = clamp8(b * 0.82);
    }
  }
  return out;
}

export function renderLookCanvas(source: HTMLCanvasElement, look: LookId, maxEdge?: number): HTMLCanvasElement {
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(source.width, source.height)) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (look === 'original') return canvas;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  image.data.set(applyLook(image.data, look));
  ctx.putImageData(image, 0, 0);
  return canvas;
}
