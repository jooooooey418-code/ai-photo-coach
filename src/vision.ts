import { DEFAULT_COACH_MODEL, DEFAULT_REVIEW_MODEL } from './config';
import { callGemini, type FetchLike } from './gemini';
import { nextBackoffMs } from './gemini';
import { checkCoachGate } from './gate';
import { mockCoach, mockReview } from './mock';
import { callOpenAI } from './openai';
import { parseCoachResponse, parseReviewResponse } from './parse';
import { buildCoachSystemPrompt, buildReviewSystemPrompt } from './prompts';
import { VisionError, type CoachAdvice, type ReviewAdvice, type Settings, type ShootMode } from './types';

export interface VisionDeps {
  fetchImpl?: FetchLike;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

interface Runtime {
  inflightCoach: boolean;
  inflightReview: boolean;
  lastCoachAt: number;
  backoffUntil: number;
  backoffMs: number;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function createVisionClient(deps: VisionDeps = {}) {
  const fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? defaultSleep;
  const runtime: Runtime = {
    inflightCoach: false,
    inflightReview: false,
    lastCoachAt: 0,
    backoffUntil: 0,
    backoffMs: 0,
  };

  function noteRateLimit(retryInMs: number): void {
    const wait = retryInMs > 0 ? retryInMs : nextBackoffMs(runtime.backoffMs);
    runtime.backoffMs = wait;
    runtime.backoffUntil = now() + wait;
  }

  function noteSuccess(): void {
    runtime.backoffMs = 0;
    runtime.backoffUntil = 0;
  }

  async function generate(settings: Settings, kind: 'coach' | 'review', base64: string, mode: ShootMode, signal: AbortSignal): Promise<string> {
    if (settings.backend === 'gemini') {
      return callGemini(
        {
          apiKey: settings.geminiApiKey,
          model: kind === 'coach' ? settings.geminiCoachModel || DEFAULT_COACH_MODEL : settings.geminiReviewModel || DEFAULT_REVIEW_MODEL,
          kind,
          systemText: kind === 'coach' ? buildCoachSystemPrompt(mode) : buildReviewSystemPrompt(mode),
          base64Jpeg: base64,
        },
        fetchImpl,
        signal,
      );
    }
    return callOpenAI(
      {
        baseUrl: settings.openaiBaseUrl,
        model: settings.openaiModel,
        apiKey: settings.openaiApiKey,
        kind,
        systemText: kind === 'coach' ? buildCoachSystemPrompt(mode) : buildReviewSystemPrompt(mode),
        base64Jpeg: base64,
      },
      fetchImpl,
      signal,
    );
  }

  return {
    peekCoach(settings: Settings) {
      return checkCoachGate({
        now: now(),
        lastStartedAt: settings.backend === 'demo' ? 0 : runtime.lastCoachAt,
        inflight: runtime.inflightCoach,
        backoffUntil: settings.backend === 'demo' ? 0 : runtime.backoffUntil,
      });
    },

    async coach(settings: Settings, base64: string, mode: ShootMode): Promise<CoachAdvice> {
      const gate = this.peekCoach(settings);
      if (!gate.ok) throw new VisionError(gate.message, gate.reason === 'backoff' ? 'rate' : gate.reason, gate.retryInMs);
      runtime.inflightCoach = true;
      runtime.lastCoachAt = now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        if (settings.backend === 'demo') {
          await sleep(420, controller.signal);
          noteSuccess();
          return mockCoach(mode);
        }
        const text = await generate(settings, 'coach', base64, mode, controller.signal);
        const advice = parseCoachResponse(text);
        if (!advice) throw new VisionError('這次回應讀不起來，已保留上次的構圖。', 'badresponse');
        noteSuccess();
        return advice;
      } catch (error) {
        if (error instanceof VisionError && error.code === 'rate') noteRateLimit(error.retryInMs);
        if (error instanceof DOMException && error.name === 'AbortError') {
          throw new VisionError('等太久了，請再試一次。', 'timeout');
        }
        throw error;
      } finally {
        clearTimeout(timer);
        runtime.inflightCoach = false;
      }
    },

    async review(settings: Settings, base64: string, mode: ShootMode): Promise<ReviewAdvice> {
      if (runtime.inflightReview) throw new VisionError('復盤進行中。', 'busy');
      if (settings.backend !== 'demo' && now() < runtime.backoffUntil) {
        const retryInMs = runtime.backoffUntil - now();
        const seconds = Math.max(1, Math.ceil(retryInMs / 1000));
        throw new VisionError(`請求太多，${seconds} 秒後再試。`, 'rate', retryInMs);
      }
      runtime.inflightReview = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        if (settings.backend === 'demo') {
          await sleep(380, controller.signal);
          return mockReview(mode);
        }
        const text = await generate(settings, 'review', base64, mode, controller.signal);
        const advice = parseReviewResponse(text);
        if (!advice) throw new VisionError('這句復盤讀不起來。', 'badresponse');
        noteSuccess();
        return advice;
      } catch (error) {
        if (error instanceof VisionError && error.code === 'rate') noteRateLimit(error.retryInMs);
        throw error;
      } finally {
        clearTimeout(timer);
        runtime.inflightReview = false;
      }
    },

    async testConnection(settings: Settings): Promise<string> {
      if (settings.backend === 'demo') return '示範模式不需要連線。';
      const tiny = TINY_JPEG;
      if (settings.backend === 'gemini') {
        if (!settings.geminiApiKey.trim()) throw new VisionError('請先貼上 Gemini API 金鑰。', 'config');
        try {
          await callGemini(
            {
              apiKey: settings.geminiApiKey,
              model: settings.geminiCoachModel || DEFAULT_COACH_MODEL,
              kind: 'coach',
              systemText: '你是連線測試。只輸出 JSON。',
              base64Jpeg: tiny,
            },
            fetchImpl,
          );
        } catch (error) {
          if (!(error instanceof VisionError) || error.code !== 'blocked') throw error;
        }
        return '連線成功。';
      }
      if (!settings.openaiBaseUrl.trim()) throw new VisionError('請先設定 Base URL。', 'config');
      await callOpenAI(
        {
          baseUrl: settings.openaiBaseUrl,
          model: settings.openaiModel,
          apiKey: settings.openaiApiKey,
          kind: 'coach',
          systemText: '你是連線測試。只輸出 JSON。',
          base64Jpeg: tiny,
        },
        fetchImpl,
      );
      return '連線成功。';
    },
  };
}

export const vision = createVisionClient();

/** 8×8 JPEG used only to verify the pipe. Not a photo. */
export const TINY_JPEG =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwAooooA/9k=';
