import { READY_SCORE } from './config';
import { clampCropBox, normalizeScale } from './geometry';
import type { CoachAdvice, CropBox, PlaceAdvice, PlaceConfidence, ReviewAdvice } from './types';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function extractJsonValue(raw: string): unknown {
  let text = raw.trim().replace(/^\uFEFF/, '');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) text = fenced[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  try {
    return JSON.parse(text);
  } catch {
    const repaired = text.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(repaired);
    } catch {
      return JSON.parse(repairBrackets(repaired));
    }
  }
}

/**
 * Last-resort fix for small models that close brackets in the wrong order, e.g. `["a","b"}]}` (seen from 小智 on
 * 「這張照片在哪」): outside strings, a closer that does not match the innermost opener is dropped, and any openers
 * left at the end are closed.
 */
export function repairBrackets(text: string): string {
  const stack: string[] = [];
  let out = '';
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch === '{' ? '}' : ']');
      out += ch;
    } else if (ch === '}' || ch === ']') {
      if (stack[stack.length - 1] === ch) {
        stack.pop();
        out += ch;
      }
    } else {
      out += ch;
    }
  }
  while (stack.length) out += stack.pop();
  return out;
}

function unwrap(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return unwrap(extractJsonValue(value));
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) {
    const first = value.find((item) => item && typeof item === 'object');
    return first ?? value;
  }
  return value;
}

function parseBool(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const token = value.trim().toLowerCase();
    if (['true', 'yes', '1', '是'].includes(token)) return true;
    if (['false', 'no', '0', '否'].includes(token)) return false;
  }
  return null;
}

function parseScore(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(100, Math.max(0, n)));
}

function textField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value)) {
      const joined = value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
        .join('');
      if (joined) return joined;
    }
  }
  return '';
}

function numbersFrom(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length < 4) return null;
  const nums = value.slice(0, 4).map((item) => Number(item));
  if (!nums.every((n) => Number.isFinite(n))) return null;
  return nums;
}

function boxFromObject(value: unknown): number[] | null {
  const record = asRecord(value);
  if (!record) return numbersFrom(value);
  const xywh = numbersFrom(record.cropBox ?? record.box ?? record.bbox ?? record.rect);
  if (xywh) return xywh;
  const box2d = numbersFrom(record.box_2d ?? record.box2d);
  if (box2d) {
    const [ymin, xmin, ymax, xmax] = normalizeScale(box2d);
    return [xmin, ymin, Math.max(0, xmax - xmin), Math.max(0, ymax - ymin)];
  }
  const x = record.x ?? record.left;
  const y = record.y ?? record.top;
  const w = record.w ?? record.width;
  const h = record.h ?? record.height;
  if (x == null || y == null || w == null || h == null) return null;
  const nums = [x, y, w, h].map((item) => Number(item));
  if (!nums.every((n) => Number.isFinite(n))) return null;
  return nums;
}

function readCrop(record: Record<string, unknown>): CropBox | null {
  const direct = boxFromObject(record);
  if (direct) {
    const box = clampCropBox(direct);
    if (box) return box;
  }
  const frames = record.frames ?? record.crops ?? record.boxes;
  if (Array.isArray(frames)) {
    for (const frame of frames) {
      const nums = boxFromObject(frame) ?? numbersFrom(frame);
      if (!nums) continue;
      const box = clampCropBox(nums);
      if (box) return box;
    }
  }
  return null;
}

function softTrim(text: string, limit: number): string {
  const chars = Array.from(text.trim());
  if (chars.length <= limit) return chars.join('');
  const head = chars.slice(0, limit).join('');
  const punct = Math.max(head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'));
  if (punct >= Math.min(8, head.length - 1)) return head.slice(0, punct + 1);
  return text.trim();
}

export function parseCoachResponse(input: unknown): CoachAdvice | null {
  try {
    const value = typeof input === 'string' ? extractJsonValue(input) : input;
    const record = asRecord(unwrap(value));
    if (!record) return null;
    const cropBox = readCrop(record);
    const instruction = textField(record, ['instruction', 'cue', 'text', 'cues', 'advice']);
    if (!cropBox || !instruction) return null;
    const score = parseScore(record.score ?? record.compositionScore) ?? 50;
    const readyToShoot = parseBool(record.readyToShoot ?? record.ready) ?? false;
    const focalAngle = textField(record, ['focalAngle', 'angle', 'lens', 'label']);
    return {
      cropBox,
      instruction,
      focalAngle,
      readyToShoot,
      score,
      ready: score >= READY_SCORE,
    };
  } catch {
    return null;
  }
}

export function parseReviewResponse(input: unknown): ReviewAdvice | null {
  try {
    const value = typeof input === 'string' ? extractJsonValue(input) : input;
    const record = asRecord(unwrap(value));
    if (!record) return null;
    const oneLineReview = textField(record, ['oneLineReview', 'review', 'micro_review', 'lesson', 'summary']);
    if (!oneLineReview) return null;
    const highlight = textField(record, ['highlight', 'keep', 'good']);
    const nextTip = textField(record, ['nextTip', 'next', 'tip', 'improve']);
    return {
      oneLineReview: softTrim(oneLineReview, 30),
      highlight: Array.from(highlight).slice(0, 12).join(''),
      nextTip: Array.from(nextTip).slice(0, 15).join(''),
    };
  } catch {
    return null;
  }
}

const CONFIDENCE: Record<string, PlaceConfidence> = {
  high: 'high',
  medium: 'medium',
  mid: 'medium',
  low: 'low',
  高: 'high',
  中: 'medium',
  低: 'low',
};

export function parsePlaceResponse(input: unknown): PlaceAdvice | null {
  try {
    const value = typeof input === 'string' ? extractJsonValue(input) : input;
    const record = asRecord(unwrap(value));
    if (!record) return null;
    const place = textField(record, ['place', 'location', 'where', 'answer']);
    if (!place) return null;
    const rawConfidence = String(record.confidence ?? record.certainty ?? '').trim().toLowerCase();
    const confidence = CONFIDENCE[rawConfidence] ?? 'low';
    const rawClues = Array.isArray(record.clues) ? record.clues : Array.isArray(record.evidence) ? record.evidence : [];
    const clues = rawClues
      .map((clue) => (typeof clue === 'string' ? clue.trim() : ''))
      .filter(Boolean)
      .slice(0, 3)
      .map((clue) => Array.from(clue).slice(0, 24).join(''));
    return { place: Array.from(place.trim()).slice(0, 40).join(''), confidence, clues };
  } catch {
    return null;
  }
}
