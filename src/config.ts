export const APP_STORAGE_KEY = 'ai-photo-coach:v1';

export const DEFAULT_COACH_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_REVIEW_MODEL = 'gemini-3.6-flash';
export const DEFAULT_OPENAI_BASE_URL = 'https://minijo-computing.taild4aa7e.ts.net';
export const DEFAULT_OPENAI_MODEL = 'orcarouter/Qwen3.8-27B-Uncensored:q8_0';

export const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com/v1beta/models';

export const COACH_LONG_EDGE = 896;
export const COACH_JPEG_QUALITY = 0.75;
export const REVIEW_LONG_EDGE = 1024;
export const REVIEW_JPEG_QUALITY = 0.8;
export const FULL_JPEG_QUALITY = 0.92;
export const FULL_MAX_EDGE = 3840;

/** 小智 (OpenAI-compatible) 復盤／在哪 開思考時的 max_tokens；構圖建議不開思考、也不帶這個上限（跟 main 一樣）。 */
export const OPENAI_THINK_MAX_TOKENS = 4096;
/** 構圖建議逾時，與 main 相同（vision.coach 使用字面 25000，此常數供對照與測試）。 */
export const COACH_TIMEOUT_MS = 25000;
export const REVIEW_TIMEOUT_MS = 45000;
export const PLACE_TIMEOUT_MS = 60000;
export const PLACE_LONG_EDGE = 1024;

export const COACH_MIN_INTERVAL_MS = 2500;
export const ADVICE_STALE_MS = 6000;
export const SMOOTH_ALPHA = 0.4;
export const READY_SCORE = 85;
export const SPEECH_HANG_MS = 4000;
export const CAMERA_WATCHDOG_MS = 2000;
export const CAMERA_WARMUP_MS = 2000;

export const COACH_USER_TEXT = '請依目前取景畫面給出構圖建議。';
export const REVIEW_USER_TEXT = '請依這張剛拍下的照片做一句話復盤。';
export const PLACE_USER_TEXT = '請判斷這張照片可能是在哪裡拍的。';
