import { COACH_USER_TEXT, GEMINI_ORIGIN, PLACE_USER_TEXT, REVIEW_USER_TEXT } from './config';
import { clipError, redactSecrets } from './redact';
import { COACH_SCHEMA, PLACE_SCHEMA, REVIEW_SCHEMA, toOpenApiSchema, type JsonSchema } from './schema';
import { VisionError, type VisionCode } from './types';

export type GeminiKind = 'coach' | 'review' | 'place';

export function schemaFor(kind: GeminiKind): JsonSchema {
  if (kind === 'coach') return COACH_SCHEMA;
  if (kind === 'place') return PLACE_SCHEMA;
  return REVIEW_SCHEMA;
}

export function userTextFor(kind: GeminiKind): string {
  if (kind === 'coach') return COACH_USER_TEXT;
  if (kind === 'place') return PLACE_USER_TEXT;
  return REVIEW_USER_TEXT;
}
export type SchemaMode = 'json' | 'openapi' | 'none';
export type ThinkingMode = 'MINIMAL' | 'LOW' | 'none';

export interface GeminiAttempt {
  schema: SchemaMode;
  thinking: ThinkingMode;
  mediaResolution: boolean;
}

export interface GeminiCallInput {
  apiKey: string;
  model: string;
  kind: GeminiKind;
  systemText: string;
  base64Jpeg: string;
  mimeType?: string;
}

export interface GeminiHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

const COACH_ATTEMPTS: GeminiAttempt[] = [
  { schema: 'json', thinking: 'MINIMAL', mediaResolution: true },
  { schema: 'openapi', thinking: 'MINIMAL', mediaResolution: false },
  { schema: 'none', thinking: 'MINIMAL', mediaResolution: false },
  { schema: 'none', thinking: 'none', mediaResolution: false },
];

const REVIEW_ATTEMPTS: GeminiAttempt[] = [
  { schema: 'json', thinking: 'MINIMAL', mediaResolution: false },
  { schema: 'openapi', thinking: 'MINIMAL', mediaResolution: false },
  { schema: 'none', thinking: 'MINIMAL', mediaResolution: false },
  { schema: 'none', thinking: 'none', mediaResolution: false },
];

export function attemptsFor(kind: GeminiKind): GeminiAttempt[] {
  return kind === 'coach' ? COACH_ATTEMPTS : REVIEW_ATTEMPTS;
}

export function normalizeModelId(model: string, fallback: string): string {
  const cleaned = model.trim().replace(/^models\//, '');
  return cleaned || fallback;
}

export function geminiUrl(model: string): string {
  return `${GEMINI_ORIGIN}/${encodeURIComponent(model)}:generateContent`;
}

export function buildGeminiRequest(input: GeminiCallInput, attempt: GeminiAttempt): GeminiHttpRequest {
  const key = input.apiKey.trim();
  if (!key) throw new VisionError('請先在設定貼上 Gemini API 金鑰，或改用示範模式。', 'config');
  const model = normalizeModelId(input.model, input.kind === 'coach' ? 'gemini-3.5-flash-lite' : 'gemini-3.6-flash');
  const url = geminiUrl(model);
  if (url.includes(key) || /[?&]key=/.test(url)) {
    throw new VisionError('金鑰不能放在網址裡。', 'config');
  }
  const schema = schemaFor(input.kind);
  const userText = schemaPrompt(input.kind, schema, attempt.schema === 'none');
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    maxOutputTokens: input.kind === 'coach' ? 300 : 512,
  };
  if (attempt.schema === 'json') generationConfig.responseJsonSchema = schema;
  if (attempt.schema === 'openapi') generationConfig.responseSchema = toOpenApiSchema(schema);
  if (attempt.thinking !== 'none') {
    generationConfig.thinkingConfig = { thinkingLevel: attempt.thinking };
  }
  if (attempt.mediaResolution && input.kind === 'coach') {
    generationConfig.mediaResolution = 'MEDIA_RESOLUTION_LOW';
  }
  return {
    url,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: {
      systemInstruction: { parts: [{ text: input.systemText }] },
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: input.mimeType || 'image/jpeg', data: input.base64Jpeg } },
            { text: userText },
          ],
        },
      ],
      generationConfig,
    },
  };
}

function schemaPrompt(kind: GeminiKind, schema: JsonSchema, include: boolean): string {
  const base = userTextFor(kind);
  if (!include) return base;
  return `${base}\n只輸出 JSON，符合這個 schema：\n${JSON.stringify(schema)}`;
}

export interface GeminiOutcome {
  text: string | null;
  finishReason: string | null;
  blockReason: string | null;
}

export function readGeminiOutcome(payload: unknown): GeminiOutcome {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const promptFeedback = record.promptFeedback as Record<string, unknown> | undefined;
  const blockReason = typeof promptFeedback?.blockReason === 'string' ? promptFeedback.blockReason : null;
  const candidates = Array.isArray(record.candidates) ? record.candidates : [];
  const first = candidates[0] as Record<string, unknown> | undefined;
  const finishReason = typeof first?.finishReason === 'string' ? first.finishReason : null;
  const content = first?.content as Record<string, unknown> | undefined;
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  const texts: string[] = [];
  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    const item = part as Record<string, unknown>;
    if (item.thought === true) continue;
    if (typeof item.text === 'string' && item.text.trim()) texts.push(item.text);
  }
  return {
    text: texts.length ? texts.join('\n') : null,
    finishReason,
    blockReason,
  };
}

const BLOCKED = new Set([
  'SAFETY',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'IMAGE_SAFETY',
  'SPII',
  'RECITATION',
]);

export function outcomeError(outcome: GeminiOutcome): VisionError | null {
  if (outcome.blockReason && BLOCKED.has(outcome.blockReason)) {
    return new VisionError(blockedMessage(), 'blocked');
  }
  if (outcome.finishReason && BLOCKED.has(outcome.finishReason) && !outcome.text) {
    return new VisionError(blockedMessage(), 'blocked');
  }
  if (!outcome.text && outcome.finishReason === 'MAX_TOKENS') {
    return new VisionError('回應不完整，請再試一次。', 'badresponse');
  }
  return null;
}

export function blockedMessage(): string {
  return '這張可能被安全篩選擋住了。人像可以換個角度，或改拍側臉與環境。';
}

export function geminiHttpError(status: number, body: string, secret: string): VisionError {
  const redacted = clipError(redactSecrets(body, [secret]));
  if (status === 429) {
    return new VisionError('請求太多，稍後再試。', 'rate');
  }
  if (status === 401 || status === 403) {
    return new VisionError('金鑰無效，或參照網址限制擋下了這個網站。', 'http');
  }
  if (status === 400) {
    return new VisionError(redacted || '請求參數不被接受。', 'badresponse');
  }
  return new VisionError(redacted || `連線失敗（${status}）。`, 'http');
}

export function parseRetryAfter(header: string | null, now: number): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(60_000, Math.round(seconds * 1000));
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.min(60_000, Math.max(0, date - now));
  return null;
}

export function nextBackoffMs(previousMs: number): number {
  if (previousMs <= 0) return 3000;
  return Math.min(30_000, previousMs * 2);
}

export interface FetchLike {
  (url: string, init?: RequestInit): Promise<Response>;
}

export async function callGemini(
  input: GeminiCallInput,
  fetchImpl: FetchLike,
  signal?: AbortSignal,
): Promise<string> {
  const attempts = attemptsFor(input.kind);
  let lastError: VisionError | null = null;
  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    if (!attempt) continue;
    const request = buildGeminiRequest(input, attempt);
    let response: Response;
    try {
      response = await fetchImpl(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal,
      });
    } catch {
      if (signal?.aborted) throw new VisionError('等太久了，請再試一次。', 'timeout');
      throw new VisionError('網路連不上，已保留上次的構圖。', 'network');
    }
    const bodyText = await response.text();
    if (response.status === 400 && index < attempts.length - 1) {
      lastError = geminiHttpError(response.status, bodyText, input.apiKey);
      continue;
    }
    if (!response.ok) {
      const httpError = geminiHttpError(response.status, bodyText, input.apiKey);
      if (response.status === 429) {
        const retry = parseRetryAfter(response.headers.get('Retry-After'), Date.now());
        throw new VisionError(httpError.message, 'rate', retry ?? 0);
      }
      throw httpError;
    }
    let payload: unknown = {};
    try {
      payload = bodyText ? JSON.parse(bodyText) : {};
    } catch {
      throw new VisionError('回應不是 JSON。', 'badresponse');
    }
    const outcome = readGeminiOutcome(payload);
    const failure = outcomeError(outcome);
    if (failure) throw failure;
    if (!outcome.text) throw new VisionError('模型沒有回內容。', 'badresponse');
    return outcome.text;
  }
  throw lastError ?? new VisionError('請求參數不被接受。', 'badresponse');
}

export function friendlyVisionMessage(error: unknown): string {
  if (error instanceof VisionError) return error.message;
  if (error instanceof Error && error.message) return clipError(error.message);
  return '分析失敗，請再試一次。';
}

export function visionCode(error: unknown): VisionCode | null {
  return error instanceof VisionError ? error.code : null;
}
