import {
  APP_STORAGE_KEY,
  DEFAULT_COACH_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_REVIEW_MODEL,
} from './config';
import type { BackendId, Settings, ShootMode } from './types';

export const DEFAULT_SETTINGS: Settings = {
  backend: 'gemini',
  geminiApiKey: '',
  geminiCoachModel: DEFAULT_COACH_MODEL,
  geminiReviewModel: DEFAULT_REVIEW_MODEL,
  openaiBaseUrl: DEFAULT_OPENAI_BASE_URL,
  openaiModel: DEFAULT_OPENAI_MODEL,
  openaiApiKey: '',
  voiceEnabled: false,
  showGrid: false,
  showLevel: true,
  mode: 'food',
};

const BACKENDS: readonly BackendId[] = ['gemini', 'openai', 'demo'];
const MODES: readonly ShootMode[] = ['food', 'landscape', 'portrait'];

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

export function sanitizeSettings(raw: unknown): Settings {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const backend = BACKENDS.includes(record.backend as BackendId)
    ? (record.backend as BackendId)
    : DEFAULT_SETTINGS.backend;
  const mode = MODES.includes(record.mode as ShootMode) ? (record.mode as ShootMode) : DEFAULT_SETTINGS.mode;
  return {
    backend,
    geminiApiKey: str(record.geminiApiKey, ''),
    geminiCoachModel: str(record.geminiCoachModel, DEFAULT_COACH_MODEL).trim() || DEFAULT_COACH_MODEL,
    geminiReviewModel: str(record.geminiReviewModel, DEFAULT_REVIEW_MODEL).trim() || DEFAULT_REVIEW_MODEL,
    openaiBaseUrl: str(record.openaiBaseUrl, DEFAULT_OPENAI_BASE_URL).trim() || DEFAULT_OPENAI_BASE_URL,
    openaiModel: str(record.openaiModel, DEFAULT_OPENAI_MODEL).trim() || DEFAULT_OPENAI_MODEL,
    openaiApiKey: str(record.openaiApiKey, ''),
    voiceEnabled: record.voiceEnabled === true,
    showGrid: record.showGrid === true,
    showLevel: record.showLevel !== false,
    mode,
  };
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSettings(store?: KeyValueStore | null): Settings {
  const target = store ?? browserStore();
  if (!target) return { ...DEFAULT_SETTINGS };
  try {
    const raw = target.getItem(APP_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings, store?: KeyValueStore | null): void {
  const target = store ?? browserStore();
  if (!target) return;
  const clean = sanitizeSettings(settings);
  target.setItem(APP_STORAGE_KEY, JSON.stringify(clean));
}

export function normalizeBaseUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${path === '/' ? '' : path}`;
  } catch {
    return null;
  }
}

function browserStore(): KeyValueStore | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}
