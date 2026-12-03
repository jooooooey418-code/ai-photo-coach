import { CAMERA_WARMUP_MS, CAMERA_WATCHDOG_MS } from './config';

export interface WatchdogInput {
  hidden: boolean;
  active: boolean;
  readyState: number;
  lastAdvanceAt: number;
  startedAt: number;
  now: number;
}

/** True when a visible, wanted camera preview looks frozen or not producing frames. */
export function shouldRestartCamera(input: WatchdogInput): boolean {
  if (!input.active || input.hidden) return false;
  if (input.now - input.startedAt < CAMERA_WARMUP_MS) return false;
  if (input.readyState < 2) return true;
  return input.now - input.lastAdvanceAt >= CAMERA_WATCHDOG_MS;
}
