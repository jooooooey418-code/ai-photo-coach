import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_MODEL, DEFAULT_OPENAI_MODEL, DEFAULT_REVIEW_MODEL } from '../src/config';
import {
  buildGeminiRequest,
  callGemini,
  geminiUrl,
  nextBackoffMs,
  parseRetryAfter,
  readGeminiOutcome,
} from '../src/gemini';
import { checkCoachGate } from '../src/gate';
import { buildOpenAIRequest, callOpenAI, readOpenAIText, rejectsUnknownField } from '../src/openai';
import { redactSecrets } from '../src/redact';
import { COACH_SCHEMA, REVIEW_SCHEMA, toOpenApiSchema } from '../src/schema';
import { createVisionClient, TINY_JPEG } from '../src/vision';

const KEY = 'test-key-value';
const JPEG = 'abc123base64';

describe('gemini request', () => {
  it('sends the key in a header and keeps it out of the URL', () => {
    const request = buildGeminiRequest(
      {
        apiKey: KEY,
        model: DEFAULT_COACH_MODEL,
        kind: 'coach',
        systemText: 'sys',
        base64Jpeg: JPEG,
      },
      { schema: 'json', thinking: 'MINIMAL', mediaResolution: true },
    );
    expect(request.url).toBe(geminiUrl(DEFAULT_COACH_MODEL));
    expect(request.url).not.toContain(KEY);
    expect(request.url).not.toContain('key=');
    expect(request.headers['x-goog-api-key']).toBe(KEY);
    expect(request.headers.Authorization).toBeUndefined();
    const config = request.body.generationConfig as Record<string, unknown>;
    expect(config.responseMimeType).toBe('application/json');
    expect(config.responseJsonSchema).toEqual(COACH_SCHEMA);
    expect(config.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(config.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
    expect(config.temperature).toBeUndefined();
    expect(config.maxOutputTokens).toBe(300);
    const parts = ((request.body.contents as { parts: Record<string, unknown>[] }[])[0]).parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: JPEG } });
    expect(JSON.stringify(parts)).not.toContain('data:image');
  });

  it('uses the review model settings and an OpenAPI fallback without mediaResolution', () => {
    const request = buildGeminiRequest(
      {
        apiKey: KEY,
        model: DEFAULT_REVIEW_MODEL,
        kind: 'review',
        systemText: 'sys',
        base64Jpeg: JPEG,
      },
      { schema: 'openapi', thinking: 'MINIMAL', mediaResolution: false },
    );
    expect(request.url).toContain(encodeURIComponent(DEFAULT_REVIEW_MODEL));
    const config = request.body.generationConfig as Record<string, unknown>;
    expect(config.responseSchema).toEqual(toOpenApiSchema(REVIEW_SCHEMA));
    expect(JSON.stringify(config)).not.toContain('propertyOrdering');
    expect(config.mediaResolution).toBeUndefined();
    expect((config.responseSchema as { type: string }).type).toBe('OBJECT');
  });

  it('falls back after a 400 and surfaces safety blocks', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'bad schema' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [{ thought: true, text: 'skip' }, { text: '{"ok":true}' }] },
            },
          ],
        }),
        { status: 200 },
      );
    };
    const text = await callGemini(
      { apiKey: KEY, model: DEFAULT_COACH_MODEL, kind: 'coach', systemText: 'sys', base64Jpeg: JPEG },
      fetchImpl,
    );
    expect(text).toBe('{"ok":true}');
    expect(bodies[1]?.generationConfig).toMatchObject({ responseSchema: expect.any(Object) });
    expect(readGeminiOutcome({ promptFeedback: { blockReason: 'SAFETY' } }).blockReason).toBe('SAFETY');
  });

  it('parses retry-after and grows backoff', () => {
    expect(parseRetryAfter('2', 0)).toBe(2000);
    expect(nextBackoffMs(0)).toBe(3000);
    expect(nextBackoffMs(3000)).toBe(6000);
    expect(nextBackoffMs(20000)).toBe(30000);
  });
});

describe('openai request', () => {
  it('posts a data-url image and omits the bearer when no key is set', () => {
    const request = buildOpenAIRequest({
      baseUrl: 'https://host.ts.net/ollama/',
      model: DEFAULT_OPENAI_MODEL,
      apiKey: '',
      kind: 'coach',
      systemText: 'sys',
      base64Jpeg: JPEG,
    });
    expect(request.url).toBe('https://host.ts.net/ollama/v1/chat/completions');
    expect(request.headers.Authorization).toBeUndefined();
    expect(request.body.reasoning_effort).toBe('none');
    expect(request.body.stream).toBe(false);
    const content = ((request.body.messages as { content: unknown }[])[1]).content as {
      image_url: { url: string };
    }[];
    expect(content[1].image_url.url).toBe(`data:image/jpeg;base64,${JPEG}`);
  });

  it('adds a bearer header and reads array content', () => {
    const request = buildOpenAIRequest({
      baseUrl: 'https://example.com',
      model: '',
      apiKey: 'secret-token',
      kind: 'review',
      systemText: 'sys',
      base64Jpeg: JPEG,
    });
    expect(request.headers.Authorization).toBe('Bearer secret-token');
    expect(request.body.model).toBe('orcarouter/Qwen3.8-27B-Uncensored:q8_0');
    expect(request.body.reasoning_effort).toBe('none');
    expect(readOpenAIText({ choices: [{ message: { content: [{ type: 'text', text: '{"a":1}' }] } }] })).toBe('{"a":1}');
  });

  it('retries without reasoning_effort when a server rejects that field', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      if (bodies.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'unknown field: reasoning_effort' } }), { status: 400 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
    };
    const text = await callOpenAI(
      {
        baseUrl: 'https://minijo-computing.taild4aa7e.ts.net',
        model: DEFAULT_OPENAI_MODEL,
        apiKey: '',
        kind: 'coach',
        systemText: 'sys',
        base64Jpeg: JPEG,
      },
      fetchImpl,
    );
    expect(text).toBe('{"ok":true}');
    expect(bodies[0]?.reasoning_effort).toBe('none');
    expect(bodies[1]?.reasoning_effort).toBeUndefined();
    expect(rejectsUnknownField(400, 'unknown field: reasoning_effort')).toBe(true);
    expect(rejectsUnknownField(400, 'invalid image')).toBe(false);
  });

  it('does not retry a 400 that is not about an unknown field', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response('invalid image', { status: 400 });
    };
    await expect(
      callOpenAI(
        {
          baseUrl: 'https://example.com',
          model: DEFAULT_OPENAI_MODEL,
          apiKey: '',
          kind: 'coach',
          systemText: 'sys',
          base64Jpeg: JPEG,
        },
        fetchImpl,
      ),
    ).rejects.toMatchObject({ code: 'http' });
    expect(calls).toBe(1);
  });

  it('includes error.message from a failed response', async () => {
    const fetchImpl = async () =>
      new Response(JSON.stringify({ error: { message: 'Failed to load image or audio file' } }), { status: 400 });
    await expect(
      callOpenAI(
        {
          baseUrl: 'https://example.com',
          model: DEFAULT_OPENAI_MODEL,
          apiKey: '',
          kind: 'coach',
          systemText: 'sys',
          base64Jpeg: JPEG,
        },
        fetchImpl,
      ),
    ).rejects.toThrow(/連線失敗（400）。 Failed to load image or audio file/);
  });
});

describe('TINY_JPEG', () => {
  it('is a real JPEG with SOI, SOF0, SOS, and EOI', () => {
    const bytes = Buffer.from(TINY_JPEG, 'base64');
    const hex = bytes.toString('hex');
    expect(hex.startsWith('ffd8')).toBe(true);
    expect(hex.includes('ffc0')).toBe(true);
    expect(hex.includes('ffda')).toBe(true);
    expect(hex.endsWith('ffd9')).toBe(true);
  });
});

describe('coach gate', () => {
  it('blocks overlap, backoff, and a second tap inside 2.5s', () => {
    expect(checkCoachGate({ now: 1000, lastStartedAt: 0, inflight: true, backoffUntil: 0 }).ok).toBe(false);
    const backed = checkCoachGate({ now: 1000, lastStartedAt: 0, inflight: false, backoffUntil: 4000 });
    expect(backed.ok).toBe(false);
    if (!backed.ok) expect(backed.reason).toBe('backoff');
    const throttled = checkCoachGate({ now: 3000, lastStartedAt: 2000, inflight: false, backoffUntil: 0 });
    expect(throttled.ok).toBe(false);
    expect(checkCoachGate({ now: 5000, lastStartedAt: 2000, inflight: false, backoffUntil: 0 }).ok).toBe(true);
  });
});

describe('vision client', () => {
  it('throttles a second Gemini call and lets demo mode repeat', async () => {
    let now = 10_000;
    const payload = {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                text: JSON.stringify({
                  cropBox: [0.2, 0.2, 0.5, 0.5],
                  instruction: '往左半步',
                  focalAngle: '1x',
                  readyToShoot: false,
                  score: 40,
                }),
              },
            ],
          },
        },
      ],
    };
    const client = createVisionClient({
      now: () => now,
      sleep: async () => undefined,
      fetchImpl: async () => new Response(JSON.stringify(payload), { status: 200 }),
    });
    const gemini = {
      backend: 'gemini' as const,
      geminiApiKey: KEY,
      geminiCoachModel: DEFAULT_COACH_MODEL,
      geminiReviewModel: DEFAULT_REVIEW_MODEL,
      openaiBaseUrl: '',
      openaiModel: DEFAULT_OPENAI_MODEL,
      openaiApiKey: '',
      voiceEnabled: false,
      showGrid: false,
      showLevel: true,
      mode: 'food' as const,
    };
    expect((await client.coach(gemini, JPEG, 'food')).instruction).toBe('往左半步');
    await expect(client.coach(gemini, JPEG, 'food')).rejects.toMatchObject({ code: 'throttle' });
    now += 3000;
    expect((await client.coach(gemini, JPEG, 'food')).score).toBe(40);
    const demo = { ...gemini, backend: 'demo' as const, geminiApiKey: '' };
    const again = await client.coach(demo, JPEG, 'landscape');
    expect(again.ready).toBe(true);
    expect(redactSecrets(`key=${KEY} Bearer ${KEY}`, [KEY])).not.toContain(KEY);
  });
});
