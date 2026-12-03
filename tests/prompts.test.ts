import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COACH_PREFIX, MODE_PROMPTS, buildCoachSystemPrompt, buildReviewSystemPrompt } from '../src/prompts';
import { COACH_SCHEMA, REVIEW_SCHEMA } from '../src/schema';
import { loadSettings, normalizeBaseUrl, sanitizeSettings } from '../src/settings';
import { pickZhTwVoice, createSpeechController, type SpeechUtterance } from '../src/voice';
import { isIosDevice } from '../src/device';
import { dataUrlParts } from '../src/capture';
import { firstSentences } from '../src/hint';
import { mockCoach, mockReview } from '../src/mock';

describe('prompts and schema', () => {
  it('keeps the Taiwan coach rules and mode prompts', () => {
    expect(COACH_PREFIX).toContain('總字數 ≤ 25 字');
    expect(COACH_PREFIX).toContain('只輸出符合 schema 的 JSON');
    expect(buildCoachSystemPrompt('food')).toContain('【模式：美食／靜物】');
    expect(MODE_PROMPTS.landscape).toContain('地平線放下三分之一');
    expect(MODE_PROMPTS.portrait).toContain('頭頂留一拳空間');
    expect(buildReviewSystemPrompt('portrait')).toContain('拍攝模式是：人像');
    expect(buildReviewSystemPrompt('food')).toContain('oneLineReview');
  });

  it('matches the required coach and review fields', () => {
    expect(COACH_SCHEMA.required).toEqual(['cropBox', 'instruction', 'focalAngle', 'readyToShoot', 'score']);
    expect(REVIEW_SCHEMA.required).toEqual(['oneLineReview', 'highlight', 'nextTip']);
    expect(COACH_SCHEMA.properties?.cropBox.minItems).toBe(4);
  });
});

describe('settings', () => {
  it('defaults to the 2026 flash models and never invents a key', () => {
    const settings = sanitizeSettings({ backend: 'nope', geminiApiKey: '  ' });
    expect(settings.backend).toBe('gemini');
    expect(settings.geminiApiKey).toBe('  ');
    expect(settings.geminiCoachModel).toBe('gemini-3.5-flash-lite');
    expect(settings.geminiReviewModel).toBe('gemini-3.6-flash');
    expect(settings.openaiBaseUrl).toBe('https://minijo-computing.taild4aa7e.ts.net');
    expect(settings.openaiModel).toBe('orcarouter/Qwen3.8-27B-Uncensored:q8_0');
    expect(sanitizeSettings({ openaiBaseUrl: '  ' }).openaiBaseUrl).toBe('https://minijo-computing.taild4aa7e.ts.net');
    expect(loadSettings({ getItem: () => null, setItem: () => undefined }).geminiApiKey).toBe('');
    expect(normalizeBaseUrl('https://host.ts.net/ollama/')).toBe('https://host.ts.net/ollama');
    expect(normalizeBaseUrl('ftp://nope')).toBeNull();
  });
});

describe('speech', () => {
  it('forces zh-TW and cancels a hung utterance after 4 seconds', () => {
    expect(pickZhTwVoice([{ lang: 'zh-CN', name: 'Yaoyao' }, { lang: 'zh-TW', name: 'Meijia' }])?.name).toBe('Meijia');
    const spoken: SpeechUtterance[] = [];
    let cancelled = 0;
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const controller = createSpeechController({
      synth: {
        cancel() {
          cancelled += 1;
        },
        speak(utterance) {
          spoken.push(utterance);
        },
        getVoices: () => [{ lang: 'zh-TW', name: 'Meijia' }],
        onvoiceschanged: null,
      },
      setTimer: (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
      },
      clearTimer: () => undefined,
    });
    controller.unlock();
    expect(spoken[0]?.lang).toBe('zh-TW');
    expect(spoken[0]?.volume).toBe(0);
    controller.setEnabled(true);
    controller.speak('往左半步');
    expect(spoken.at(-1)?.voice?.lang).toBe('zh-TW');
    expect(timers.at(-1)?.ms).toBe(4000);
    timers.at(-1)?.fn();
    expect(spoken).toHaveLength(3);
    timers.at(-1)?.fn();
    expect(spoken).toHaveLength(3);
    expect(cancelled).toBeGreaterThan(1);
    expect(firstSentences('往左半步。然後退後。還有第三句。', 2)).toBe('往左半步。然後退後。');
  });
});

describe('device and capture helpers', () => {
  it('detects iOS and splits a jpeg data url', () => {
    expect(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBe(true);
    expect(isIosDevice('Mozilla/5.0 (Macintosh)', 'MacIntel', 5)).toBe(true);
    expect(isIosDevice('Mozilla/5.0 (Linux)', 'Linux', 0)).toBe(false);
    expect(dataUrlParts('data:image/jpeg;base64,aaaa')).toEqual({ mimeType: 'image/jpeg', base64: 'aaaa' });
  });
});

describe('mock copy limits', () => {
  it('keeps demo lines inside the schema budgets', () => {
    for (const mode of ['food', 'landscape', 'portrait'] as const) {
      const coach = mockCoach(mode);
      expect(Array.from(coach.instruction).length).toBeLessThanOrEqual(25);
      expect(coach.cropBox.w).toBeGreaterThan(0);
      const review = mockReview(mode);
      expect(Array.from(review.oneLineReview).length).toBeLessThanOrEqual(30);
      expect(Array.from(review.highlight).length).toBeLessThanOrEqual(12);
      expect(Array.from(review.nextTip).length).toBeLessThanOrEqual(15);
    }
  });
});

describe('repo guards', () => {
  const files = walk('src').concat(walk('public')).concat(['index.html', 'README.md', 'package.json']);

  it('has no hardcoded keys, retired models, or console noise', () => {
    const forbidden = [
      /AIza[0-9A-Za-z_-]{8,}/,
      /sk-[A-Za-z0-9]{10,}/,
      /gemini-2\.5-flash/,
      /thinkingBudget/,
      /facingMode:\s*\{\s*exact/,
      /console\.(log|debug|info|warn|error)/,
      /\?key=\$\{/,
    ];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(text, `${file} matches ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it('ships the PWA markers and an API-safe service worker', () => {
    const html = readFileSync('index.html', 'utf8');
    const css = readFileSync('src/styles.css', 'utf8');
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(html).toContain('playsinline');
    expect(html).toContain('webkit-playsinline');
    expect(html).toContain('type="password"');
    expect(html).toContain('apple-mobile-web-app-capable');
    expect(css).toContain('100dvh');
    expect(css).toContain('safe-area-inset-top');
    expect(css).toContain('min-height: 44px');
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("request.method !== 'GET'");
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return [full];
  });
}
