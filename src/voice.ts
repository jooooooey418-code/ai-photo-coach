import { SPEECH_HANG_MS } from './config';

export interface SpeechVoice {
  lang: string;
  name?: string;
}

export interface SpeechUtterance {
  text: string;
  lang: string;
  rate: number;
  volume: number;
  voice: SpeechVoice | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface SpeechSynth {
  speaking?: boolean;
  cancel(): void;
  speak(utterance: SpeechUtterance): void;
  getVoices(): SpeechVoice[];
  onvoiceschanged: (() => void) | null;
}

export function pickZhTwVoice(voices: SpeechVoice[]): SpeechVoice | null {
  const norm = (lang: string) => lang.toLowerCase().replace(/_/g, '-');
  const exact = voices.find((voice) => norm(voice.lang) === 'zh-tw' || norm(voice.lang) === 'zh-hant-tw');
  if (exact) return exact;
  const named = voices.find((voice) => /taiwan|meijia|ting-ting/i.test(`${voice.lang} ${voice.name ?? ''}`));
  if (named) return named;
  return voices.find((voice) => norm(voice.lang).startsWith('zh')) ?? null;
}

type Timer = (fn: () => void, ms: number) => number;

export function createSpeechController(deps: {
  synth: SpeechSynth;
  setTimer?: Timer;
  clearTimer?: (id: number) => void;
}) {
  const setTimer = deps.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms) as unknown as number);
  const clearTimer = deps.clearTimer ?? ((id) => window.clearTimeout(id));
  let enabled = false;
  let voices: SpeechVoice[] = [];
  let hangId: number | null = null;
  let retried = false;
  let generation = 0;

  function refreshVoices(): void {
    try {
      const next = deps.synth.getVoices();
      if (next.length) voices = next;
    } catch {
      voices = [];
    }
  }

  function clearHang(): void {
    if (hangId != null) {
      clearTimer(hangId);
      hangId = null;
    }
  }

  function makeUtterance(text: string, volume: number): SpeechUtterance {
    return {
      text,
      lang: 'zh-TW',
      rate: 1.05,
      volume,
      voice: pickZhTwVoice(voices),
      onend: null,
      onerror: null,
    };
  }

  function speakNow(text: string, isRetry: boolean): void {
    const token = ++generation;
    clearHang();
    const utterance = makeUtterance(text, 1);
    const finish = () => {
      if (token === generation) clearHang();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    try {
      deps.synth.cancel();
    } catch {
      /* ignore */
    }
    deps.synth.speak(utterance);
    hangId = setTimer(() => {
      if (token !== generation) return;
      hangId = null;
      utterance.onend = null;
      utterance.onerror = null;
      try {
        deps.synth.cancel();
      } catch {
        /* ignore */
      }
      if (!isRetry && !retried) {
        retried = true;
        speakNow(text, true);
      }
    }, SPEECH_HANG_MS);
  }

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(value: boolean) {
      enabled = value;
      if (!value) this.cancel();
    },
    unlock() {
      refreshVoices();
      deps.synth.onvoiceschanged = () => refreshVoices();
      const utterance = makeUtterance('開始', 0);
      deps.synth.cancel();
      deps.synth.speak(utterance);
      refreshVoices();
      setTimer(() => refreshVoices(), 300);
      setTimer(() => refreshVoices(), 800);
      setTimer(() => refreshVoices(), 1600);
    },
    cancel() {
      generation += 1;
      clearHang();
      retried = false;
      try {
        deps.synth.cancel();
      } catch {
        /* ignore */
      }
    },
    speak(text: string) {
      const line = text.trim();
      if (!enabled || !line) return;
      retried = false;
      clearHang();
      refreshVoices();
      speakNow(line, false);
    },
  };
}

export function browserSynth(): SpeechSynth | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const synth = window.speechSynthesis;
  return {
    get speaking() {
      return synth.speaking;
    },
    cancel: () => synth.cancel(),
    getVoices: () => synth.getVoices().map((voice) => ({ lang: voice.lang, name: voice.name })),
    speak(utterance) {
      const native = new SpeechSynthesisUtterance(utterance.text);
      native.lang = 'zh-TW';
      native.rate = utterance.rate;
      native.volume = utterance.volume;
      const match = synth.getVoices().find((voice) => {
        if (!utterance.voice) return false;
        return voice.lang === utterance.voice.lang && voice.name === utterance.voice.name;
      });
      if (match) native.voice = match;
      native.onend = () => utterance.onend?.();
      native.onerror = () => utterance.onerror?.();
      synth.speak(native);
    },
    set onvoiceschanged(handler: (() => void) | null) {
      synth.onvoiceschanged = handler
        ? () => {
            handler();
          }
        : null;
    },
  };
}
