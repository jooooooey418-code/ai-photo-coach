import type { CoachAdvice, PlaceAdvice, ReviewAdvice, ShootMode } from './types';

const COACH: Record<ShootMode, CoachAdvice> = {
  food: {
    cropBox: { x: 0.24, y: 0.26, w: 0.48, h: 0.48 },
    instruction: '盤子往左半步。',
    focalAngle: '1x 俯拍 90°',
    readyToShoot: false,
    score: 64,
    ready: false,
  },
  landscape: {
    cropBox: { x: 0.18, y: 0.18, w: 0.64, h: 0.64 },
    instruction: '這樣就可以拍了。',
    focalAngle: '1x 平視',
    readyToShoot: true,
    score: 88,
    ready: true,
  },
  portrait: {
    cropBox: { x: 0.16, y: 0.16, w: 0.68, h: 0.68 },
    instruction: '退後一步，頭頂留空間。',
    focalAngle: '2x 眼平',
    readyToShoot: false,
    score: 71,
    ready: false,
  },
};

const REVIEW: Record<ShootMode, ReviewAdvice> = {
  food: {
    oneLineReview: '食物顏色清楚，下次把亮窗移開。',
    highlight: '顏色清楚',
    nextTip: '把亮窗移開',
  },
  landscape: {
    oneLineReview: '層次有出來，下次把地平線放低。',
    highlight: '層次清楚',
    nextTip: '地平線放低',
  },
  portrait: {
    oneLineReview: '眼神清楚，下次鏡頭再低一點。',
    highlight: '眼神清楚',
    nextTip: '鏡頭再低一點',
  },
};

export function mockCoach(mode: ShootMode): CoachAdvice {
  return { ...COACH[mode], cropBox: { ...COACH[mode].cropBox } };
}

export function mockReview(mode: ShootMode): ReviewAdvice {
  return { ...REVIEW[mode] };
}

export function mockPlace(): PlaceAdvice {
  return { place: '示範：台北市 街頭', confidence: 'low', clues: ['示範模式，沒有真的看照片'] };
}
