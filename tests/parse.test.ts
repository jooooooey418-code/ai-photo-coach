import { describe, expect, it } from 'vitest';
import { parseCoachResponse, parseReviewResponse } from '../src/parse';

const valid = {
  cropBox: [0.2, 0.2, 0.5, 0.5],
  instruction: '往左半步。',
  focalAngle: '1x 平視',
  readyToShoot: false,
  score: 70,
};

describe('parseCoachResponse', () => {
  it('reads a clean object', () => {
    const advice = parseCoachResponse(valid);
    expect(advice?.instruction).toBe('往左半步。');
    expect(advice?.cropBox).toEqual({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 });
    expect(advice?.ready).toBe(false);
  });

  it('strips markdown fences and trailing commas', () => {
    const raw = '好的：\n```json\n{"cropBox":[0.2,0.2,0.5,0.5],"instruction":"退後一步","focalAngle":"2x","readyToShoot":false,"score":40,}\n```';
    expect(parseCoachResponse(raw)?.instruction).toBe('退後一步');
  });

  it('accepts 0-1000 boxes and box_2d', () => {
    const scaled = parseCoachResponse({ ...valid, cropBox: [200, 200, 500, 500] });
    expect(scaled?.cropBox.x).toBeCloseTo(0.2);
    expect(scaled?.cropBox.w).toBeCloseTo(0.5);
    const box = parseCoachResponse({
      box_2d: [100, 200, 600, 700],
      instruction: '蹲低一點',
      score: 55,
    });
    expect(box?.cropBox.x).toBeCloseTo(0.2);
    expect(box?.cropBox.y).toBeCloseTo(0.1);
  });

  it('trusts score when readyToShoot disagrees', () => {
    const advice = parseCoachResponse({ ...valid, score: 90, readyToShoot: 'false' });
    expect(advice?.readyToShoot).toBe(false);
    expect(advice?.ready).toBe(true);
    const low = parseCoachResponse({ ...valid, score: 40, readyToShoot: true });
    expect(low?.ready).toBe(false);
  });

  it('joins cue aliases and does not throw on garbage', () => {
    const advice = parseCoachResponse({
      frames: [{ x: 0.2, y: 0.2, width: 0.5, height: 0.5 }],
      cues: ['手機拿穩'],
    });
    expect(advice?.instruction).toBe('手機拿穩');
    expect(advice?.score).toBe(50);
    expect(parseCoachResponse('not json')).toBeNull();
    expect(parseCoachResponse('```json\n{bad}\n```')).toBeNull();
    expect(parseCoachResponse({ instruction: '只有文字' })).toBeNull();
  });

  it('clamps a box that would leave the frame', () => {
    const advice = parseCoachResponse({ ...valid, cropBox: [0.8, 0.8, 0.9, 0.9] });
    expect(advice).not.toBeNull();
    const box = advice!.cropBox;
    expect(box.x + box.w).toBeLessThanOrEqual(1.001);
    expect(box.y + box.h).toBeLessThanOrEqual(1.001);
    expect(box.w).toBeGreaterThanOrEqual(0.1);
  });
});

describe('parseReviewResponse', () => {
  it('reads the review schema and trims a long sentence at punctuation', () => {
    const advice = parseReviewResponse({
      oneLineReview: '光線很柔，下次主體再靠近右下交叉點還要再多講一點才會超過三十個字。',
      highlight: '光線柔和而且很長的亮點說明',
      nextTip: '蹲低一點再往左邊移動半步以上',
    });
    expect(advice?.oneLineReview.endsWith('。') || advice!.oneLineReview.length <= 30).toBe(true);
    expect(Array.from(advice!.highlight).length).toBeLessThanOrEqual(12);
    expect(Array.from(advice!.nextTip).length).toBeLessThanOrEqual(15);
  });

  it('accepts fenced aliases and rejects empty input', () => {
    const raw = '```json\n{"review":"顏色清楚，下次把盤子移左。","keep":"顏色","tip":"盤子移左"}\n```';
    const advice = parseReviewResponse(raw);
    expect(advice?.oneLineReview).toContain('顏色清楚');
    expect(advice?.highlight).toBe('顏色');
    expect(parseReviewResponse('')).toBeNull();
  });
});
