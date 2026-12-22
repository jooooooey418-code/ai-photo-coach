import { horizonFromOrientation, type HorizonReading } from './level';

export type OrientationPermission = 'granted' | 'denied' | 'unsupported' | 'prompt';

export interface OrientationLike {
  beta: number | null;
  gamma: number | null;
}

export interface LevelSensorHost {
  addEventListener(type: 'deviceorientation', listener: (event: OrientationLike) => void): void;
  removeEventListener(type: 'deviceorientation', listener: (event: OrientationLike) => void): void;
  screenAngle(): number;
  requestPermission?: () => Promise<string>;
  now?: () => number;
  setTimeout?: (handler: () => void, ms: number) => number;
  clearTimeout?: (id: number) => void;
}

export const LEVEL_SENSOR_WAIT_MS = 1600;

export function orientationPermissionNeeded(
  requestPermission: unknown = typeof DeviceOrientationEvent !== 'undefined'
    ? (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission
    : undefined,
): boolean {
  return typeof requestPermission === 'function';
}

export async function requestOrientationPermission(
  requestPermission?: () => Promise<string>,
): Promise<OrientationPermission> {
  const request =
    requestPermission ??
    (typeof DeviceOrientationEvent !== 'undefined'
      ? (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission
      : undefined);
  if (typeof request !== 'function') return 'unsupported';
  try {
    const result = await request();
    if (result === 'granted') return 'granted';
    if (result === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'denied';
  }
}

export function readScreenAngle(win: Window = window): number {
  const angle = win.screen?.orientation?.angle;
  if (typeof angle === 'number' && Number.isFinite(angle)) return angle;
  const legacy = (win as Window & { orientation?: number }).orientation;
  if (typeof legacy === 'number' && Number.isFinite(legacy)) return legacy;
  return win.innerWidth > win.innerHeight ? 90 : 0;
}

export function browserLevelHost(win: Window = window): LevelSensorHost {
  return {
    addEventListener(type, listener) {
      win.addEventListener(type, listener as unknown as EventListener);
    },
    removeEventListener(type, listener) {
      win.removeEventListener(type, listener as unknown as EventListener);
    },
    screenAngle() {
      return readScreenAngle(win);
    },
    requestPermission:
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission ===
        'function'
        ? () =>
            (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission()
        : undefined,
    now: () => Date.now(),
    setTimeout: (handler, ms) => win.setTimeout(handler, ms),
    clearTimeout: (id) => win.clearTimeout(id),
  };
}

export function attachLevelSensor(
  host: LevelSensorHost,
  hooks: {
    onReading: (reading: HorizonReading) => void;
    onUnavailable: () => void;
  },
) {
  let listening = false;
  let waitTimer = 0;
  let sawUsable = false;

  const onOrientation = (event: OrientationLike) => {
    const reading = horizonFromOrientation({ beta: event.beta, gamma: event.gamma }, host.screenAngle());
    if (!reading.usable) {
      if (!sawUsable) return;
      hooks.onReading(reading);
      return;
    }
    sawUsable = true;
    if (waitTimer) {
      host.clearTimeout?.(waitTimer);
      waitTimer = 0;
    }
    hooks.onReading(reading);
  };

  function stop(): void {
    if (waitTimer) {
      host.clearTimeout?.(waitTimer);
      waitTimer = 0;
    }
    if (!listening) return;
    host.removeEventListener('deviceorientation', onOrientation);
    listening = false;
    sawUsable = false;
  }

  function start(): void {
    if (listening) return;
    listening = true;
    sawUsable = false;
    host.addEventListener('deviceorientation', onOrientation);
    const schedule = host.setTimeout ?? ((handler, ms) => window.setTimeout(handler, ms));
    waitTimer = schedule(() => {
      waitTimer = 0;
      if (!sawUsable) hooks.onUnavailable();
    }, LEVEL_SENSOR_WAIT_MS);
  }

  return {
    get listening() {
      return listening;
    },
    start,
    stop,
    async requestAccess(): Promise<OrientationPermission> {
      if (!orientationPermissionNeeded(host.requestPermission)) return 'unsupported';
      const permission = await requestOrientationPermission(host.requestPermission);
      if (permission !== 'granted') stop();
      return permission;
    },
    async enableFromGesture(): Promise<OrientationPermission> {
      if (orientationPermissionNeeded(host.requestPermission)) {
        const permission = await requestOrientationPermission(host.requestPermission);
        if (permission !== 'granted') {
          stop();
          return permission;
        }
        start();
        return 'granted';
      }
      start();
      return 'unsupported';
    },
  };
}
