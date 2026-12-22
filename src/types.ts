export type ShootMode = 'food' | 'landscape' | 'portrait';

export type BackendId = 'gemini' | 'openai' | 'demo';

export type HintDirection =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'closer'
  | 'farther'
  | 'lower'
  | 'higher'
  | 'zoom';

export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CoachAdvice {
  cropBox: CropBox;
  instruction: string;
  focalAngle: string;
  readyToShoot: boolean;
  score: number;
  /** Score is the source of truth when it disagrees with readyToShoot. */
  ready: boolean;
}

export interface ReviewAdvice {
  oneLineReview: string;
  highlight: string;
  nextTip: string;
}

export type PlaceConfidence = 'high' | 'medium' | 'low';

export interface PlaceAdvice {
  /** Best guess in 繁體中文, e.g.「台北市松山區 饒河街觀光夜市」. 「看不出來」 when there is no real clue. */
  place: string;
  confidence: PlaceConfidence;
  /** Up to three visible clues the guess is based on. */
  clues: string[];
}

export interface Settings {
  backend: BackendId;
  geminiApiKey: string;
  geminiCoachModel: string;
  geminiReviewModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  openaiApiKey: string;
  voiceEnabled: boolean;
  showGrid: boolean;
  showLevel: boolean;
  mode: ShootMode;
}

export interface MoveHint {
  direction: HintDirection;
  badge: string;
}

export type VisionCode =
  | 'config'
  | 'rate'
  | 'busy'
  | 'throttle'
  | 'blocked'
  | 'network'
  | 'badresponse'
  | 'http'
  | 'timeout';

export class VisionError extends Error {
  readonly code: VisionCode;
  readonly retryInMs: number;

  constructor(message: string, code: VisionCode, retryInMs = 0) {
    super(message);
    this.name = 'VisionError';
    this.code = code;
    this.retryInMs = retryInMs;
  }
}
