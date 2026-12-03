import type { MoveHint } from './types';

/**
 * A screen badge derived from the coach sentence.
 * focalAngle is only a label; it does not switch lenses.
 */
function matchMove(text: string): MoveHint | null {
  if (/0\.5\s*x|廣角/.test(text)) return { direction: 'farther', badge: '退遠一點' };
  if (/2\s*x|２ｘ|放大/.test(text)) return { direction: 'zoom', badge: '站遠用 2x' };
  if (/退後|往後|遠一點|退半|退一步/.test(text)) return { direction: 'farther', badge: '往後退' };
  if (/靠近|走近|近一點|再近/.test(text)) return { direction: 'closer', badge: '再靠近' };
  if (/正上方|俯拍|從上/.test(text)) return { direction: 'higher', badge: '移到上方' };
  if (/壓低|放低|蹲低|降低|往下/.test(text)) return { direction: 'lower', badge: '再低一點' };
  if (/抬高|提高|往上|抬一點/.test(text)) return { direction: 'higher', badge: '再高一點' };
  if (/往左|向左|左轉|偏左/.test(text)) return { direction: 'left', badge: '往左移' };
  if (/往右|向右|右轉|偏右/.test(text)) return { direction: 'right', badge: '往右移' };
  if (/轉正|拉平/.test(text)) return { direction: 'right', badge: '把線轉正' };
  return null;
}

/** Prefer the spoken instruction. focalAngle is only a fallback label. */
export function inferMove(instruction: string, focalAngle = ''): MoveHint | null {
  return matchMove(instruction) ?? matchMove(focalAngle);
}

export function firstSentences(text: string, count: number): string {
  const parts = text
    .split(/(?<=[。！？!?])/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return text.trim();
  return parts.slice(0, Math.max(1, count)).join('');
}

export function splitCueLines(instruction: string): string[] {
  const parts = instruction
    .split(/(?<=[。！？!?])/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return [instruction.trim()];
  return parts.slice(0, 2);
}
