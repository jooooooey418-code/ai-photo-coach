import { COACH_MIN_INTERVAL_MS } from './config';

export interface GateState {
  now: number;
  lastStartedAt: number;
  inflight: boolean;
  backoffUntil: number;
}

export type GateResult =
  | { ok: true }
  | { ok: false; reason: 'throttle' | 'busy' | 'backoff'; retryInMs: number; message: string };

export function checkCoachGate(state: GateState, minIntervalMs = COACH_MIN_INTERVAL_MS): GateResult {
  if (state.inflight) {
    return { ok: false, reason: 'busy', retryInMs: 0, message: '上一次還在看，請稍候。' };
  }
  if (state.now < state.backoffUntil) {
    const retryInMs = state.backoffUntil - state.now;
    const seconds = Math.max(1, Math.ceil(retryInMs / 1000));
    return { ok: false, reason: 'backoff', retryInMs, message: `請求太多，${seconds} 秒後再試。` };
  }
  const elapsed = state.now - state.lastStartedAt;
  if (state.lastStartedAt > 0 && elapsed < minIntervalMs) {
    const retryInMs = minIntervalMs - elapsed;
    return { ok: false, reason: 'throttle', retryInMs, message: '請稍候再按一次。' };
  }
  return { ok: true };
}
