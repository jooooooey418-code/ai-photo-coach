import { CAMERA_WATCHDOG_MS } from './config';
import { shouldRestartCamera } from './watchdog';
import { findUltraWideDeviceId } from './zoom';

export type Facing = 'user' | 'environment';

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '沒有相機權限。可以改從相簿選照片，或用範例畫面練習。';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') {
    return '找不到可用的相機。可以改從相簿選照片。';
  }
  return '相機開不起來。可以改從相簿選照片，或用範例畫面練習。';
}

export interface ZoomRange {
  min: number;
  max: number;
  step: number;
}

interface ZoomCaps {
  zoom?: { min?: number; max?: number; step?: number };
}

export function attachCamera(
  video: HTMLVideoElement,
  hooks: {
    onLive: (facing: Facing) => void;
    onStopped: () => void;
    onError: (message: string) => void;
    onNeedGesture: () => void;
    onHidden: () => void;
  },
) {
  let stream: MediaStream | null = null;
  let facing: Facing = 'environment';
  let overrideDeviceId: string | null = null;
  let primaryDeviceId: string | null = null;
  let want = false;
  let startedAt = 0;
  let lastAdvanceAt = 0;
  let lastTime = -1;
  let restarting = false;
  let lastRestart = 0;
  let wake: WakeLockSentinel | null = null;

  function stopTracks(): void {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video.srcObject) video.srcObject = null;
  }

  async function requestWake(): Promise<void> {
    try {
      if (!navigator.wakeLock) return;
      wake = await navigator.wakeLock.request('screen');
    } catch {
      wake = null;
    }
  }

  function releaseWake(): void {
    const current = wake;
    wake = null;
    if (!current) return;
    current.release().catch(() => undefined);
  }

  function constraintsFor(mode: Facing): MediaStreamConstraints[] {
    if (overrideDeviceId) {
      return [
        {
          audio: false,
          video: { deviceId: { exact: overrideDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        },
        { audio: false, video: { deviceId: { exact: overrideDeviceId } } },
      ];
    }
    return [
      {
        audio: false,
        video: { facingMode: { ideal: mode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      },
      { audio: false, video: { facingMode: { ideal: mode } } },
      { audio: false, video: true },
    ];
  }

  function bindTrack(track: MediaStreamTrack): void {
    track.addEventListener('ended', () => {
      if (want && !document.hidden) void recover();
    });
    track.addEventListener('mute', () => {
      window.setTimeout(() => {
        if (track.muted && want && !document.hidden) void recover();
      }, 500);
    });
  }

  async function open(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('找不到相機', 'NotFoundError');
    }
    stopTracks();
    let opened: MediaStream | null = null;
    let lastError: unknown = null;
    for (const constraints of constraintsFor(facing)) {
      try {
        opened = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!opened) throw lastError ?? new DOMException('找不到相機', 'NotFoundError');
    if (!want) {
      opened.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = opened;
    const track = stream.getVideoTracks()[0];
    if (track) {
      bindTrack(track);
      const currentId = track.getSettings?.().deviceId;
      if (!overrideDeviceId && currentId) primaryDeviceId = currentId;
    }
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.srcObject = stream;
    video.classList.toggle('mirror', facing === 'user');
    try {
      await video.play();
    } catch {
      hooks.onNeedGesture();
    }
    startedAt = Date.now();
    lastAdvanceAt = startedAt;
    lastTime = video.currentTime;
    hooks.onLive(facing);
    void requestWake();
  }

  async function recover(): Promise<void> {
    if (!want || document.hidden) return;
    const now = Date.now();
    if (restarting || now - lastRestart < 1500) return;
    restarting = true;
    lastRestart = now;
    try {
      await open();
    } catch (error) {
      want = false;
      stopTracks();
      hooks.onError(cameraErrorMessage(error));
    } finally {
      restarting = false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hooks.onHidden();
      stopTracks();
      releaseWake();
      return;
    }
    void requestWake();
    if (want) void recover();
  });

  window.addEventListener('pageshow', () => {
    if (want && !document.hidden) void recover();
  });

  window.setInterval(() => {
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      lastAdvanceAt = Date.now();
    }
    if (
      shouldRestartCamera({
        hidden: document.hidden,
        active: want && !!stream,
        readyState: video.readyState,
        lastAdvanceAt,
        startedAt,
        now: Date.now(),
      })
    ) {
      void recover();
    }
  }, CAMERA_WATCHDOG_MS);

  return {
    get facing() {
      return facing;
    },
    async start(next: Facing = facing) {
      facing = next;
      want = true;
      try {
        await open();
      } catch (error) {
        want = false;
        stopTracks();
        hooks.onError(cameraErrorMessage(error));
        throw error;
      }
    },
    async flip() {
      facing = facing === 'environment' ? 'user' : 'environment';
      overrideDeviceId = null;
      want = true;
      try {
        await open();
      } catch (error) {
        want = false;
        stopTracks();
        hooks.onError(cameraErrorMessage(error));
      }
    },
    stop() {
      want = false;
      stopTracks();
      video.classList.remove('mirror');
      releaseWake();
      hooks.onStopped();
    },
    async replay() {
      if (!stream) return;
      try {
        await video.play();
      } catch {
        hooks.onNeedGesture();
      }
    },
    zoomRange(): ZoomRange | null {
      const track = stream?.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as ZoomCaps | undefined;
      const zoom = caps?.zoom;
      if (!zoom || zoom.min == null || zoom.max == null || zoom.max <= zoom.min) return null;
      return { min: zoom.min, max: zoom.max, step: zoom.step && zoom.step > 0 ? zoom.step : 0.1 };
    },
    async setZoom(value: number) {
      const track = stream?.getVideoTracks()[0];
      if (!track) return;
      await track.applyConstraints({ advanced: [{ zoom: value }] } as unknown as MediaTrackConstraints);
    },
    usingOverride() {
      return overrideDeviceId != null;
    },
    async useDevice(deviceId: string | null) {
      overrideDeviceId = deviceId;
      want = true;
      await open();
    },
    async findUltraWide() {
      if (!navigator.mediaDevices?.enumerateDevices) return null;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const id = findUltraWideDeviceId(
          devices.map((device) => ({ kind: device.kind, deviceId: device.deviceId, label: device.label })),
        );
        if (!id || id === primaryDeviceId) return null;
        return id;
      } catch {
        return null;
      }
    },
  };
}
