import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_MODEL, DEFAULT_OPENAI_MODEL, DEFAULT_REVIEW_MODEL, OPENAI_THINK_MAX_TOKENS } from '../src/config';
import { buildGeminiRequest } from '../src/gemini';
import { buildOpenAIRequest, callOpenAI, readOpenAIText, rejectsUnknownField, stripThinking } from '../src/openai';
import { parsePlaceResponse, repairBrackets } from '../src/parse';
import { buildPlaceSystemPrompt } from '../src/prompts';
import { PLACE_SCHEMA } from '../src/schema';
import { createVisionClient } from '../src/vision';

const JPEG = 'abc123base64';

const OPENAI_SETTINGS = {
  backend: 'openai' as const,
  geminiApiKey: '',
  geminiCoachModel: DEFAULT_COACH_MODEL,
  geminiReviewModel: DEFAULT_REVIEW_MODEL,
  openaiBaseUrl: 'https://minijo-computing.taild4aa7e.ts.net',
  openaiModel: DEFAULT_OPENAI_MODEL,
  openaiApiKey: '',
  voiceEnabled: false,
  showGrid: false,
  showLevel: true,
  mode: 'landscape' as const,
};

function reply(content: string, reasoning = '') {
  return new Response(
    JSON.stringify({ choices: [{ message: { content, reasoning_content: reasoning }, finish_reason: 'stop' }] }),
    { status: 200 },
  );
}

describe('小智 per-request thinking（方案 1：構圖建議不開，復盤／在哪開）', () => {
  it('think=true sends think and max_tokens, and never reasoning_effort', () => {
    const request = buildOpenAIRequest({
      baseUrl: 'https://host.ts.net',
      model: DEFAULT_OPENAI_MODEL,
      apiKey: '',
      kind: 'coach',
      systemText: 'sys',
      base64Jpeg: JPEG,
      think: true,
    });
    expect(request.body.think).toBe(true);
    expect(request.body.max_tokens).toBe(OPENAI_THINK_MAX_TOKENS);
    expect(OPENAI_THINK_MAX_TOKENS).toBeGreaterThanOrEqual(4096);
    expect(request.body.reasoning_effort).toBeUndefined();
    expect('chat_template_kwargs' in request.body).toBe(false);
  });

  it('without think the request is unchanged (reasoning_effort none, no max_tokens)', () => {
    const request = buildOpenAIRequest({
      baseUrl: 'https://host.ts.net',
      model: DEFAULT_OPENAI_MODEL,
      apiKey: '',
      kind: 'coach',
      systemText: 'sys',
      base64Jpeg: JPEG,
    });
    expect(request.body.reasoning_effort).toBe('none');
    expect(request.body.think).toBeUndefined();
    expect(request.body.max_tokens).toBeUndefined();
  });

  it('coach request matches main: reasoning_effort none, no think, no max_tokens', async () => {
    const bodies: Record<string, unknown>[] = [];
    const client = createVisionClient({
      now: () => 100000 + bodies.length * 5000,
      sleep: async () => undefined,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        const user = JSON.stringify(body.messages);
        if (user.includes('構圖建議')) {
          return reply('{"cropBox":[0.1,0.1,0.8,0.8],"instruction":"手機轉正。","focalAngle":"1x 平視","readyToShoot":false,"score":60}');
        }
        if (user.includes('在哪裡拍')) return reply('{"place":"台北市信義區 台北101周邊","confidence":"high","clues":["台北101"]}', '想一下…');
        return reply('{"oneLineReview":"天空很乾淨，下次地平線放低。","highlight":"天空乾淨","nextTip":"地平線放低"}');
      },
    });
    await client.coach(OPENAI_SETTINGS, JPEG, 'landscape');
    await client.review(OPENAI_SETTINGS, JPEG, 'landscape');
    const place = await client.place(OPENAI_SETTINGS, JPEG);
    expect(bodies).toHaveLength(3);
    const [coach, review, placeBody] = bodies;
    expect(coach?.think).toBeUndefined();
    expect(coach?.max_tokens).toBeUndefined();
    expect(coach?.reasoning_effort).toBe('none');
    for (const body of [review, placeBody]) {
      expect(body?.think).toBe(true);
      expect(body?.max_tokens).toBe(OPENAI_THINK_MAX_TOKENS);
      expect(body?.reasoning_effort).toBeUndefined();
    }
    expect(place).toEqual({ place: '台北市信義區 台北101周邊', confidence: 'high', clues: ['台北101'] });
  });

  it('retry for servers that reject think drops think but keeps max_tokens', async () => {
    const bodies: Record<string, unknown>[] = [];
    const text = await callOpenAI(
      {
        baseUrl: 'https://example.com',
        model: 'other-model',
        apiKey: '',
        kind: 'review',
        systemText: 'sys',
        base64Jpeg: JPEG,
        think: true,
      },
      async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        if (bodies.length === 1) return new Response(JSON.stringify({ error: { message: 'unknown field: think' } }), { status: 400 });
        return reply('{"ok":true}');
      },
    );
    expect(text).toBe('{"ok":true}');
    expect(bodies[0]?.think).toBe(true);
    expect(bodies[1]?.think).toBeUndefined();
    expect(bodies[1]?.reasoning_effort).toBeUndefined();
    expect(bodies[1]?.max_tokens).toBe(OPENAI_THINK_MAX_TOKENS);
    expect(rejectsUnknownField(400, 'unknown field: think')).toBe(true);
    expect(rejectsUnknownField(400, 'I think the image is broken')).toBe(false);
  });

  it('never shows reasoning: reads content only and strips stray <think> blocks', () => {
    expect(readOpenAIText({ choices: [{ message: { content: '{"a":1}', reasoning_content: 'secret plan' } }] })).toBe('{"a":1}');
    expect(readOpenAIText({ choices: [{ message: { content: '<think>plan</think>\n{"a":1}' } }] })).toBe('{"a":1}');
    expect(stripThinking('plan only</think>{"b":2}')).toBe('{"b":2}');
    expect(readOpenAIText({ choices: [{ message: { content: '<think>only thinking, cut off</think>', reasoning_content: 'x' } }] })).toBeNull();
  });

  it('only-thinking replies (truncated) surface as an error, not as reasoning text', async () => {
    await expect(
      callOpenAI(
        { baseUrl: 'https://example.com', model: DEFAULT_OPENAI_MODEL, apiKey: '', kind: 'coach', systemText: 's', base64Jpeg: JPEG, think: true },
        async () => reply('', 'long thinking that never finished'),
      ),
    ).rejects.toMatchObject({ code: 'badresponse' });
  });
});

describe('「這張照片在哪」', () => {
  it('parses a place answer and clamps clues', () => {
    expect(
      parsePlaceResponse('```json\n{"place":"台北市松山區 饒河街觀光夜市","confidence":"medium","clues":["牌樓寫饒河街","夜市攤販","中文招牌","第四條"]}\n```'),
    ).toEqual({ place: '台北市松山區 饒河街觀光夜市', confidence: 'medium', clues: ['牌樓寫饒河街', '夜市攤販', '中文招牌'] });
    expect(parsePlaceResponse('{"place":"看不出來","confidence":"???","clues":[]}')).toEqual({ place: '看不出來', confidence: 'low', clues: [] });
    expect(parsePlaceResponse('{"confidence":"high"}')).toBeNull();
  });

  it('repairs brackets closed in the wrong order (real 小智 reply on Pixel 9, 2026-12-06)', () => {
    const real =
      '{"place":"台北市松山區 饒河街觀光夜市","confidence":"high","clues":["牌樓寫「饒河街觀光夜市」","繁體中文招牌「藍世界牛仔世界」","夜間牌樓燈飾與人群擁擠"}]}';
    expect(parsePlaceResponse(real)).toEqual({
      place: '台北市松山區 饒河街觀光夜市',
      confidence: 'high',
      clues: ['牌樓寫「饒河街觀光夜市」', '繁體中文招牌「藍世界牛仔世界」', '夜間牌樓燈飾與人群擁擠'],
    });
    expect(repairBrackets('{"a":["x}","y"}]}')).toBe('{"a":["x}","y"]}');
    expect(repairBrackets('{"a":[1,2')).toBe('{"a":[1,2]}');
  });

  it('prompt forbids guessing without clues and the schema requires place/confidence/clues', () => {
    expect(buildPlaceSystemPrompt()).toContain('不要編造');
    expect(buildPlaceSystemPrompt()).toContain('繁體中文');
    expect(PLACE_SCHEMA.required).toEqual(['place', 'confidence', 'clues']);
  });

  it('place also works on Gemini (review model, place schema)', () => {
    const request = buildGeminiRequest(
      { apiKey: 'k', model: DEFAULT_REVIEW_MODEL, kind: 'place', systemText: 'sys', base64Jpeg: JPEG },
      { schema: 'json', thinking: 'MINIMAL', mediaResolution: false },
    );
    const config = request.body.generationConfig as Record<string, unknown>;
    expect(config.responseJsonSchema).toBe(PLACE_SCHEMA);
  });

  it('demo mode answers without a network call', async () => {
    const client = createVisionClient({ sleep: async () => undefined, fetchImpl: async () => { throw new Error('no network'); } });
    const place = await client.place({ ...OPENAI_SETTINGS, backend: 'demo' }, JPEG);
    expect(place.place).toContain('示範');
  });
});
