export const ZOOM_PRESETS = [0.5, 1, 2, 2.5, 3] as const;
export const ZOOM_STEP = 0.1;
export const ZOOM_FLOOR = 0.5;
export const ZOOM_DIGITAL_MAX = 3;
export const ZOOM_CEILING = 5;

export interface HardwareZoom {
  min: number;
  max: number;
}

export interface ZoomPlan {
  value: number;
  hardwareZoom: number | null;
  /** Extra center crop after hardware zoom. Always >= 1 so the frame is never letterboxed. */
  digitalZoom: number;
  useUltraWide: boolean;
}

export interface ZoomPresetState {
  level: number;
  enabled: boolean;
  title: string;
}

export function roundZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.round(value * 10) / 10;
}

export function formatZoom(value: number): string {
  return `${roundZoom(value).toFixed(1)}x`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hardwareSupportsHalf(hardware: HardwareZoom | null): boolean {
  return hardware != null && hardware.min <= ZOOM_FLOOR + 0.001;
}

export function sliderRange(
  hardware: HardwareZoom | null,
  ultraWide: boolean,
): { min: number; max: number; step: number } {
  const min = hardwareSupportsHalf(hardware) || ultraWide ? ZOOM_FLOOR : Math.max(1, hardware?.min ?? 1);
  const max = Math.min(ZOOM_CEILING, Math.max(ZOOM_DIGITAL_MAX, hardware?.max ?? ZOOM_DIGITAL_MAX));
  return { min: roundZoom(min), max: roundZoom(max), step: ZOOM_STEP };
}

export function planZoom(requested: number, hardware: HardwareZoom | null, ultraWide: boolean): ZoomPlan {
  const range = sliderRange(hardware, ultraWide);
  let value = clamp(roundZoom(requested), range.min, range.max);

  if (value < 0.999) {
    if (hardwareSupportsHalf(hardware) && hardware) {
      const hardwareZoom = clamp(value, hardware.min, hardware.max);
      return { value: roundZoom(hardwareZoom), hardwareZoom, digitalZoom: 1, useUltraWide: false };
    }
    if (ultraWide) {
      return { value: ZOOM_FLOOR, hardwareZoom: null, digitalZoom: 1, useUltraWide: true };
    }
    value = Math.max(1, range.min);
  }

  if (hardware && value >= hardware.min - 0.001 && value <= hardware.max + 0.001) {
    return { value, hardwareZoom: value, digitalZoom: 1, useUltraWide: false };
  }
  if (hardware && value > hardware.max) {
    return { value, hardwareZoom: hardware.max, digitalZoom: value / hardware.max, useUltraWide: false };
  }
  return { value, hardwareZoom: null, digitalZoom: Math.max(1, value), useUltraWide: false };
}

export function presetStates(hardware: HardwareZoom | null, ultraWide: boolean): ZoomPresetState[] {
  return ZOOM_PRESETS.map((level) => {
    if (level >= 1) return { level, enabled: true, title: formatZoom(level) };
    if (hardwareSupportsHalf(hardware) || ultraWide) return { level, enabled: true, title: formatZoom(level) };
    return { level, enabled: false, title: '此瀏覽器鏡頭最低 1x' };
  });
}

export interface SourceCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Center crop for digital zoom. Factors below 1 keep the full frame (no fake shrink). */
export function sourceCrop(width: number, height: number, digitalZoom: number): SourceCrop {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const z = Math.max(1, Number.isFinite(digitalZoom) ? digitalZoom : 1);
  const sw = safeWidth / z;
  const sh = safeHeight / z;
  return {
    sx: (safeWidth - sw) / 2,
    sy: (safeHeight - sh) / 2,
    sw,
    sh,
  };
}

export function suggestedZoom(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*[x×ｘ]/i);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < ZOOM_FLOOR || value > ZOOM_CEILING) return null;
  return roundZoom(value);
}

export function findUltraWideDeviceId(
  devices: { kind: string; deviceId: string; label: string }[],
): string | null {
  const videos = devices.filter((device) => device.kind === 'videoinput' && device.deviceId && device.label);
  const rear = videos.find(
    (device) => /ultra[\s-]?wide|超廣角/i.test(device.label) && !/front|user|face|前鏡|前置/i.test(device.label),
  );
  return rear?.deviceId ?? null;
}
