import { DEFAULT_OPENAI_MODEL, OPENAI_THINK_MAX_TOKENS } from './config';
import { clipError, redactSecrets } from './redact';
import { normalizeBaseUrl } from './settings';
import { VisionError } from './types';
import { schemaFor, userTextFor, type GeminiKind } from './gemini';

export interface OpenAICallInput {
  baseUrl: string;
  model: string;
  apiKey: string;
  kind: GeminiKind;
  systemText: string;
  base64Jpeg: string;
  mimeType?: string;
  /**
   * Per-request thinking for 小智 (Qwen4 via the factory gateway). Every photo read sets this to true
   * (Joey 2026-12-06: 所有讀圖都開思考). Sends `think: true` + `max_tokens`, and no `reasoning_effort`,
   * because the gateway turns `reasoning_effort: "none"` into thinking off.
   */
  think?: boolean;
}

export interface OpenAIHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** True when a 400 is about a field this server does not accept, such as reasoning_effort or think. */
export function rejectsUnknownField(status: number, body: string): boolean {
  if (status !== 400) return false;
  return /reasoning_effort|unknown field|unknown parameter|unrecognized|unexpected (field|parameter|property|keyword)|additional propert/i.test(
    body,
  );
}

/**
 * includeExtras=false is the retry for servers that reject non-standard fields: it drops
 * `reasoning_effort` and `think` but keeps `max_tokens`.
 */
export function buildOpenAIRequest(input: OpenAICallInput, includeExtras = true): OpenAIHttpRequest {
  const base = normalizeBaseUrl(input.baseUrl);
  if (!base) throw new VisionError('請先設定 OpenAI 相容的 Base URL。', 'config');
  const model = input.model.trim() || DEFAULT_OPENAI_MODEL;
  const schema = schemaFor(input.kind);
  const userText = `${userTextFor(input.kind)}\n只輸出 JSON，不要 Markdown。欄位如下：\n${JSON.stringify(schema)}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = input.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  const mime = input.mimeType || 'image/jpeg';
  const body: Record<string, unknown> = {
    model,
    stream: false,
    temperature: 0.2,
    messages: [
      { role: 'system', content: input.systemText },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: `data:${mime};base64,${input.base64Jpeg}` } },
        ],
      },
    ],
  };
  if (input.think === true) {
    body.max_tokens = OPENAI_THINK_MAX_TOKENS;
    if (includeExtras) body.think = true;
  } else if (includeExtras) {
    body.reasoning_effort = 'none';
  }
  return {
    url: `${base}/v1/chat/completions`,
    headers,
    body,
  };
}

export function openAIErrorDetail(body: string, secret = ''): string {
  let message = '';
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } | string; message?: unknown };
    const err = parsed?.error;
    if (typeof err === 'string') message = err;
    else if (err && typeof err === 'object' && typeof err.message === 'string') message = err.message;
    else if (typeof parsed?.message === 'string') message = parsed.message;
  } catch {
    message = '';
  }
  return clipError(redactSecrets(message, [secret]), 120);
}

function openAIHttpError(status: number, body: string, secret: string): VisionError {
  const detail = openAIErrorDetail(body, secret);
  if (status === 404) {
    return new VisionError(detail ? `找不到模型或位址。 ${detail}` : '找不到模型或位址。', 'http');
  }
  const base = `連線失敗（${status}）。`;
  return new VisionError(detail ? `${base} ${detail}` : base, 'http');
}

/** Answer text only: drops any <think>…</think> block a server might leave inside content (reasoning_content is never read). */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '')
    .trim();
}

export function readOpenAIText(payload: unknown): string | null {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const message = (choices[0] as Record<string, unknown> | undefined)?.message as Record<string, unknown> | undefined;
  const content = message?.content;
  if (typeof content === 'string' && stripThinking(content)) return stripThinking(content);
  if (Array.isArray(content)) {
    const texts = content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const item = part as Record<string, unknown>;
        return typeof item.text === 'string' ? item.text : '';
      })
      .filter(Boolean);
    const joined = stripThinking(texts.join('\n'));
    if (joined) return joined;
  }
  return null;
}

async function postOpenAI(
  request: OpenAIHttpRequest,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal,
): Promise<{ response: Response; bodyText: string }> {
  try {
    const response = await fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal,
    });
    return { response, bodyText: await response.text() };
  } catch {
    if (signal?.aborted) throw new VisionError('等太久了，請再試一次。', 'timeout');
    throw new VisionError('網路連不上，已保留上次的構圖。', 'network');
  }
}

export async function callOpenAI(
  input: OpenAICallInput,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal,
): Promise<string> {
  let request = buildOpenAIRequest(input, true);
  let { response, bodyText } = await postOpenAI(request, fetchImpl, signal);
  if (rejectsUnknownField(response.status, bodyText)) {
    request = buildOpenAIRequest(input, false);
    ({ response, bodyText } = await postOpenAI(request, fetchImpl, signal));
  }
  if (response.status === 429) throw new VisionError('請求太多，稍後再試。', 'rate');
  if (response.status === 401 || response.status === 403) {
    throw new VisionError('金鑰無效或這個位址拒絕連線。', 'http');
  }
  if (!response.ok) {
    throw openAIHttpError(response.status, bodyText, input.apiKey);
  }
  let payload: unknown = {};
  try {
    payload = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return bodyText;
  }
  const text = readOpenAIText(payload);
  if (!text) throw new VisionError('模型沒有回內容。', 'badresponse');
  return text;
}
