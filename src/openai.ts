import { COACH_SCHEMA, REVIEW_SCHEMA } from './schema';
import { COACH_USER_TEXT, REVIEW_USER_TEXT } from './config';
import { normalizeBaseUrl } from './settings';
import { VisionError } from './types';
import type { GeminiKind } from './gemini';

export interface OpenAICallInput {
  baseUrl: string;
  model: string;
  apiKey: string;
  kind: GeminiKind;
  systemText: string;
  base64Jpeg: string;
  mimeType?: string;
}

export interface OpenAIHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export function buildOpenAIRequest(input: OpenAICallInput): OpenAIHttpRequest {
  const base = normalizeBaseUrl(input.baseUrl);
  if (!base) throw new VisionError('請先設定 OpenAI 相容的 Base URL。', 'config');
  const model = input.model.trim() || 'qwen2.5vl:7b';
  const schema = input.kind === 'coach' ? COACH_SCHEMA : REVIEW_SCHEMA;
  const userText = `${input.kind === 'coach' ? COACH_USER_TEXT : REVIEW_USER_TEXT}\n只輸出 JSON，不要 Markdown。欄位如下：\n${JSON.stringify(schema)}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = input.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  const mime = input.mimeType || 'image/jpeg';
  return {
    url: `${base}/v1/chat/completions`,
    headers,
    body: {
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
    },
  };
}

export function readOpenAIText(payload: unknown): string | null {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const message = (choices[0] as Record<string, unknown> | undefined)?.message as Record<string, unknown> | undefined;
  const content = message?.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (Array.isArray(content)) {
    const texts = content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const item = part as Record<string, unknown>;
        return typeof item.text === 'string' ? item.text : '';
      })
      .filter(Boolean);
    if (texts.length) return texts.join('\n');
  }
  return null;
}

export async function callOpenAI(
  input: OpenAICallInput,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  signal?: AbortSignal,
): Promise<string> {
  const request = buildOpenAIRequest(input);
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
  if (response.status === 429) throw new VisionError('請求太多，稍後再試。', 'rate');
  if (response.status === 401 || response.status === 403) {
    throw new VisionError('金鑰無效或這個位址拒絕連線。', 'http');
  }
  if (!response.ok) {
    throw new VisionError(response.status === 404 ? '找不到模型或位址。' : `連線失敗（${response.status}）。`, 'http');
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
