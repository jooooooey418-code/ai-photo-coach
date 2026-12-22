import { attachCamera } from './camera';
import { canCapture, safetyLabel } from './controls';
import {
  ADVICE_STALE_MS,
  COACH_JPEG_QUALITY,
  COACH_LONG_EDGE,
  DEFAULT_COACH_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_REVIEW_MODEL,
  FULL_JPEG_QUALITY,
  FULL_MAX_EDGE,
  REVIEW_JPEG_QUALITY,
  REVIEW_LONG_EDGE,
} from './config';
import { captureCanvas, dataUrlParts, jpegDataUrl } from './capture';
import { levelIndicatorRect, mapBoxIntoFrame, viewfinderFrameRect, type FrameMode } from './frame';
import { horizonLineTransform, nextHorizonLock, smoothAngle } from './level';
import {
  attachLevelSensor,
  browserLevelHost,
  orientationPermissionNeeded,
  type OrientationPermission,
} from './levelSensor';
import { LOOKS, renderLookCanvas, type LookId } from './filters';
import {
  DEFAULT_MASTER_STYLES,
  MASTER_STYLES,
  masterButtonLabel,
  masterFilename,
  masterPrompt,
} from './masterShare';
import { formatZoom, planZoom, presetStates, sliderRange, suggestedZoom, ZOOM_PRESETS, type HardwareZoom } from './zoom';
import { thisDeviceIsIos } from './device';
import { friendlyVisionMessage } from './gemini';
import { mapBox, smoothCrop } from './geometry';
import { firstSentences, inferMove, splitCueLines } from './hint';
import { MODE_IDLE, MODE_LABEL } from './prompts';
import { drawSampleScene } from './sampleScene';
import { loadSettings, saveSettings } from './settings';
import type { BackendId, CoachAdvice, CropBox, HintDirection, PlaceConfidence, ShootMode } from './types';
import { vision } from './vision';

const PLACE_CONFIDENCE_LABEL: Record<PlaceConfidence, string> = { high: '很有把握', medium: '有點把握', low: '沒什麼把握' };
import { browserSynth, createSpeechController } from './voice';
import { bindViewport } from './viewport';

const MODES: ShootMode[] = ['food', 'landscape', 'portrait'];

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`缺少畫面元件`);
  return node as T;
}

function arrow(direction: HintDirection): string {
  if (direction === 'left') return '←';
  if (direction === 'right') return '→';
  if (direction === 'up' || direction === 'higher') return '↑';
  if (direction === 'down' || direction === 'lower') return '↓';
  if (direction === 'closer') return '+';
  if (direction === 'farther') return '−';
  return '2×';
}

export function startApp(): void {
  try {
    boot();
  } catch {
    document.body.textContent = '畫面沒有準備好，請重新整理。';
  }
}

function boot(): void {
  const stage = byId<HTMLDivElement>('stage');
  const video = byId<HTMLVideoElement>('video');
  const still = byId<HTMLImageElement>('still');
  const grid = byId<HTMLDivElement>('grid');
  const level = byId<HTMLDivElement>('level');
  const levelLine = level.querySelector<HTMLSpanElement>('.level-line');
  const frames = byId<HTMLDivElement>('frames');
  const hint = byId<HTMLDivElement>('hint');
  const loading = byId<HTMLDivElement>('loading');
  const flash = byId<HTMLDivElement>('flash');
  const fallback = byId<HTMLDivElement>('fallback');
  const tapPlay = byId<HTMLButtonElement>('tap-play');
  const readyPill = byId<HTMLDivElement>('ready-pill');
  const app = byId<HTMLDivElement>('app');
  const topbar = byId<HTMLElement>('topbar');
  const controls = byId<HTMLElement>('controls');
  const toolsToggle = byId<HTMLButtonElement>('tools-toggle');
  const toolsPanel = byId<HTMLDivElement>('tools-panel');
  const toolsSummary = byId<HTMLSpanElement>('tools-summary');
  const zoomFine = byId<HTMLDivElement>('zoom-fine');
  const zoomReadout = byId<HTMLButtonElement>('zoom-readout');
  const zoomApply = byId<HTMLButtonElement>('zoom-apply');
  const zoomPresets = byId<HTMLDivElement>('zoom-presets');
  const zoomInput = byId<HTMLInputElement>('zoom-input');
  const cue = byId<HTMLDivElement>('cue');
  const cue1 = byId<HTMLParagraphElement>('cue-1');
  const cue2 = byId<HTMLParagraphElement>('cue-2');
  const cueMeta = byId<HTMLParagraphElement>('cue-meta');
  const analyzeBtn = byId<HTMLButtonElement>('analyze-btn');
  const analyzeLabel = analyzeBtn.querySelector('.action-label');
  const shutter = byId<HTMLButtonElement>('shutter-btn');
  const safetyBtn = byId<HTMLButtonElement>('safety-btn');
  const safetyText = byId<HTMLSpanElement>('safety-label');
  const voiceBtn = byId<HTMLButtonElement>('voice-btn');
  const gridBtn = byId<HTMLButtonElement>('grid-btn');
  const levelBtn = byId<HTMLButtonElement>('level-btn');
  const flipBtn = byId<HTMLButtonElement>('flip-btn');
  const albumBtn = byId<HTMLButtonElement>('album-btn');
  const settingsBtn = byId<HTMLButtonElement>('settings-btn');
  const demoBadge = byId<HTMLSpanElement>('demo-badge');
  const fileInput = byId<HTMLInputElement>('file-input');
  const captureInput = byId<HTMLInputElement>('capture-input');
  const settingsDialog = byId<HTMLDialogElement>('settings-dialog');
  const reviewDialog = byId<HTMLDialogElement>('review-dialog');
  const masterDialog = byId<HTMLDialogElement>('master-dialog');
  const lookRow = byId<HTMLDivElement>('look-row');
  const frameMask = byId<HTMLDivElement>('frame-mask');
  const ratioFour = byId<HTMLButtonElement>('ratio-four');
  const ratioFull = byId<HTMLButtonElement>('ratio-full');
  const masterStyles = byId<HTMLDivElement>('master-styles');
  const masterSend = byId<HTMLButtonElement>('master-send');
  const masterDeclutter = byId<HTMLInputElement>('master-declutter');
  const masterReframe = byId<HTMLInputElement>('master-reframe');
  const toastEl = byId<HTMLDivElement>('toast');
  const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('.mode')];

  const geminiKey = byId<HTMLInputElement>('gemini-key');
  const coachModel = byId<HTMLInputElement>('gemini-coach-model');
  const reviewModel = byId<HTMLInputElement>('gemini-review-model');
  const openaiBase = byId<HTMLInputElement>('openai-base');
  const openaiModel = byId<HTMLInputElement>('openai-model');
  const openaiKey = byId<HTMLInputElement>('openai-key');
  const testResult = byId<HTMLParagraphElement>('test-result');
  const reviewImg = byId<HTMLImageElement>('review-img');
  const reviewIos = byId<HTMLParagraphElement>('review-ios');
  const reviewLine = byId<HTMLParagraphElement>('review-line');
  const reviewHigh = byId<HTMLParagraphElement>('review-high');
  const reviewNext = byId<HTMLParagraphElement>('review-next');
  const placeBtn = byId<HTMLButtonElement>('place-btn');
  const placeLine = byId<HTMLParagraphElement>('place-line');
  const placeClues = byId<HTMLParagraphElement>('place-clues');
  /** Review-size JPEG (base64) of the photo in the review sheet; reused by「這張照片在哪」. */
  let reviewBase64: string | null = null;
  let placeRun = 0;
  const downloadLink = byId<HTMLAnchorElement>('download-link');

  let settings = loadSettings();
  let smoothBox: CropBox | null = null;
  let lastAdvice: CoachAdvice | null = null;
  let expired = false;
  let wasReady = false;
  let lastSpoken = '';
  let staleTimer = 0;
  let toastTimer = 0;
  let photoFile: File | null = null;
  let photoUrl: string | null = null;
  let stillUrl: string | null = null;
  let capturing = false;
  let safetyLocked = true;
  let busy = false;
  let hardwareZoom: HardwareZoom | null = null;
  let ultraWideId: string | null = null;
  let zoomValue = 1;
  let digitalZoom = 1;
  let zoomDragging = false;
  let applyingZoom = false;
  let frameMode: FrameMode = 'four';
  let toolsOpen = true;
  let zoomFineOpen = false;
  let originalCanvas: HTMLCanvasElement | null = null;
  let originalBlob: Blob | null = null;
  let activeLook: LookId = 'original';
  const selectedStyles = new Set<string>(DEFAULT_MASTER_STYLES);
  let sourceKind: 'none' | 'camera' | 'file' | 'sample' = 'none';
  let smoothedRoll: number | null = null;
  let levelUsable = false;
  let levelLocked = false;
  let levelHinted = false;
  let levelAccessOk = !orientationPermissionNeeded();

  const synth = browserSynth();
  const speech = synth ? createSpeechController({ synth }) : null;
  speech?.setEnabled(settings.voiceEnabled);

  const camera = attachCamera(video, {
    onLive: () => {
      sourceKind = 'camera';
      video.classList.remove('off');
      still.classList.add('off');
      fallback.hidden = true;
      tapPlay.hidden = true;
      void syncZoomFromCamera();
      resumeLevelSensor();
      renderChrome();
      renderOverlay();
    },
    onStopped: () => {
      pauseLevelSensor();
      hardwareZoom = null;
      if (zoomValue < 1) zoomValue = 1;
      const plan = planZoom(zoomValue, null, false);
      zoomValue = plan.value;
      digitalZoom = plan.digitalZoom;
      applyPreview();
      renderZoomUi();
    },
    onError: (message) => {
      video.classList.add('off');
      fallback.hidden = false;
      pauseLevelSensor();
      renderChrome();
      toast(message);
    },
    onNeedGesture: () => {
      tapPlay.hidden = false;
    },
    onHidden: () => {
      speech?.cancel();
    },
  });

  function toast(message: string): void {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3400);
  }

  function persist(): void {
    saveSettings(settings);
    renderChrome();
  }

  function cameraLive(): boolean {
    return sourceKind === 'camera' && fallback.hidden && !video.classList.contains('off');
  }

  function renderLevel(): void {
    const show = settings.showLevel && cameraLive() && levelUsable;
    if (!show) levelLocked = false;
    else if (smoothedRoll != null) levelLocked = nextHorizonLock(levelLocked, smoothedRoll);
    level.hidden = !show;
    level.classList.toggle('is-level', show && levelLocked);
    if (levelLine && smoothedRoll != null) levelLine.style.transform = horizonLineTransform(smoothedRoll);
    levelBtn.setAttribute('aria-pressed', settings.showLevel ? 'true' : 'false');
  }

  function pauseLevelSensor(): void {
    levelSensor.stop();
    levelUsable = false;
    smoothedRoll = null;
    levelLocked = false;
    renderLevel();
  }

  function resumeLevelSensor(): void {
    if (!settings.showLevel || !cameraLive() || !levelAccessOk) {
      pauseLevelSensor();
      return;
    }
    levelSensor.start();
  }

  function renderChrome(): void {
    grid.hidden = !settings.showGrid;
    gridBtn.setAttribute('aria-pressed', settings.showGrid ? 'true' : 'false');
    renderLevel();
    voiceBtn.setAttribute('aria-pressed', settings.voiceEnabled ? 'true' : 'false');
    demoBadge.hidden = settings.backend !== 'demo';
    const selected = modeButtons.find((button) => button.dataset.mode === settings.mode);
    for (const button of modeButtons) {
      button.setAttribute('aria-selected', button === selected ? 'true' : 'false');
      button.title = MODE_LABEL[(button.dataset.mode as ShootMode) || 'food'];
    }
    toolsSummary.textContent = selected?.textContent?.trim() || MODE_LABEL[settings.mode];
    app.classList.toggle('is-live', fallback.hidden);
    cue.hidden = !fallback.hidden;
    if (!cue.hidden && !lastAdvice) showIdle();
    renderTools();
    syncChromeLayout();
  }

  function renderTools(): void {
    toolsPanel.hidden = !toolsOpen;
    toolsSummary.hidden = toolsOpen;
    topbar.classList.toggle('is-compact', !toolsOpen);
    toolsToggle.setAttribute('aria-expanded', toolsOpen ? 'true' : 'false');
    toolsToggle.setAttribute('aria-label', toolsOpen ? '收合上方工具' : '展開上方工具');
  }

  function renderZoomFine(): void {
    zoomFine.hidden = !zoomFineOpen;
    const label = formatZoom(zoomValue);
    zoomReadout.setAttribute('aria-expanded', zoomFineOpen ? 'true' : 'false');
    zoomReadout.setAttribute('aria-label', `目前 ${label}，點一下${zoomFineOpen ? '收合' : '展開'}細調變焦`);
  }

  function syncChromeLayout(): void {
    const stageRect = stage.getBoundingClientRect();
    const dock = controls.getBoundingClientRect();
    const top = topbar.getBoundingClientRect();
    const dockHidden = !app.classList.contains('is-live') || dock.width < 1 || dock.height < 1;
    const topIsSide = top.height > stageRect.height * 0.65 && top.width < stageRect.width * 0.55;
    const dockIsSide = !dockHidden && dock.height > stageRect.height * 0.65 && dock.left > stageRect.left + stageRect.width * 0.4;
    const bottomClear = !dockHidden && !dockIsSide ? Math.max(0, stageRect.bottom - dock.top) : 0;
    const sideClear = dockIsSide ? Math.max(0, stageRect.right - dock.left) : 0;
    stage.style.setProperty('--dock-clearance', `${Math.ceil(bottomClear)}px`);
    stage.style.setProperty('--side-clearance', `${Math.ceil(sideClear)}px`);
    stage.style.setProperty('--left-clearance', `${Math.ceil(topIsSide ? top.width : 0)}px`);
    stage.style.setProperty('--top-clearance', `${Math.ceil(topIsSide ? 0 : Math.max(0, top.bottom - stageRect.top))}px`);
  }

  function showIdle(): void {
    cue1.textContent = MODE_IDLE[settings.mode];
    cue2.hidden = true;
    cue2.textContent = '';
    cueMeta.textContent = settings.backend === 'demo' ? '示範模式' : '';
  }

  function clearAdvice(): void {
    lastAdvice = null;
    smoothBox = null;
    expired = false;
    wasReady = false;
    lastSpoken = '';
    window.clearTimeout(staleTimer);
    frames.replaceChildren();
    frames.classList.remove('stale');
    hint.hidden = true;
    readyPill.hidden = true;
    showIdle();
  }

  function sourceOf(): { el: CanvasImageSource; w: number; h: number; mirror: boolean } | null {
    if (!video.classList.contains('off') && video.videoWidth > 0 && video.videoHeight > 0) {
      return { el: video, w: video.videoWidth, h: video.videoHeight, mirror: camera.facing === 'user' };
    }
    if (!still.classList.contains('off') && still.naturalWidth > 0 && still.naturalHeight > 0) {
      return { el: still, w: still.naturalWidth, h: still.naturalHeight, mirror: false };
    }
    return null;
  }

  function layoutGuides(): void {
    const rect = viewfinderFrameRect(stage.clientWidth, stage.clientHeight, frameMode);
    grid.style.left = `${rect.left}px`;
    grid.style.top = `${rect.top}px`;
    grid.style.width = `${rect.width}px`;
    grid.style.height = `${rect.height}px`;
    const indicator = levelIndicatorRect(rect);
    level.style.width = `${indicator.width}px`;
    level.style.left = `${indicator.left}px`;
    level.style.top = `${indicator.top + indicator.height / 2}px`;
  }

  function renderOverlay(): void {
    syncChromeLayout();
    layoutGuides();
    renderLevel();
    const source = sourceOf();
    if (!lastAdvice || !source) {
      frames.replaceChildren();
      hint.hidden = true;
      return;
    }
    const frameRect = viewfinderFrameRect(stage.clientWidth, stage.clientHeight, frameMode);
    const rect =
      frameMode === 'four'
        ? mapBoxIntoFrame(lastAdvice.cropBox, frameRect)
        : mapBox(lastAdvice.cropBox, source.w, source.h, stage.clientWidth, stage.clientHeight);
    frames.classList.toggle('stale', expired);
    const frame = document.createElement('div');
    frame.className = `frame${lastAdvice.ready ? ' is-ready' : ''}`;
    frame.style.left = `${rect.left}px`;
    frame.style.top = `${rect.top}px`;
    frame.style.width = `${rect.width}px`;
    frame.style.height = `${rect.height}px`;
    for (const name of ['tl', 'tr', 'bl', 'br']) {
      const corner = document.createElement('span');
      corner.className = `corner ${name}`;
      frame.append(corner);
    }
    const label = document.createElement('span');
    label.textContent = lastAdvice.focalAngle || (lastAdvice.ready ? '可以拍了' : '建議構圖');
    const stageRect = stage.getBoundingClientRect();
    const topRect = topbar.getBoundingClientRect();
    const topIsSide = topRect.height > stageRect.height * 0.65 && topRect.width < stageRect.width * 0.55;
    const minTop = topIsSide ? 10 : Math.max(8, topRect.bottom - stageRect.top + 6);
    const minLeft = topIsSide ? topRect.width + 8 : 10;
    let labelLeft = 0;
    let labelTop = -30;
    if (rect.left < minLeft) labelLeft = minLeft - rect.left;
    if (rect.top < minTop) labelTop = Math.max(8, minTop - rect.top);
    label.className = labelTop < 0 ? 'frame-label' : 'frame-label inside';
    label.style.left = `${labelLeft}px`;
    label.style.top = `${labelTop}px`;
    frame.append(label);
    frames.replaceChildren(frame);

    const move = inferMove(lastAdvice.instruction, lastAdvice.focalAngle);
    if (!move) hint.hidden = true;
    else {
      hint.hidden = false;
      hint.className = `hint dir-${move.direction}${expired ? ' stale' : ''}`;
      hint.textContent = `${arrow(move.direction)} ${move.badge}`;
    }
    const lines = splitCueLines(lastAdvice.instruction);
    cue1.textContent = lines[0] ?? '';
    cue2.textContent = lines[1] ?? '';
    cue2.hidden = !lines[1];
    cueMeta.textContent = `完成度 ${lastAdvice.score}`;
    readyPill.hidden = !lastAdvice.ready || expired;
  }

  function applyAdvice(advice: CoachAdvice): void {
    smoothBox = smoothCrop(expired ? null : smoothBox, advice.cropBox);
    expired = false;
    lastAdvice = { ...advice, cropBox: smoothBox };
    if (advice.ready && !wasReady) {
      try {
        navigator.vibrate?.(20);
      } catch {
        /* ignore */
      }
    }
    wasReady = advice.ready;
    renderOverlay();
    renderZoomUi();
    window.clearTimeout(staleTimer);
    staleTimer = window.setTimeout(() => {
      expired = true;
      wasReady = false;
      renderOverlay();
    }, ADVICE_STALE_MS);
    if (settings.voiceEnabled && speech) {
      const line = firstSentences(advice.instruction, 2);
      if (line && line !== lastSpoken) {
        lastSpoken = line;
        speech.speak(line);
      }
    }
  }

  function setBusy(next: boolean): void {
    busy = next;
    loading.classList.toggle('on', next);
    loading.setAttribute('aria-hidden', next ? 'false' : 'true');
    analyzeBtn.classList.toggle('is-busy', next);
    analyzeBtn.setAttribute('aria-busy', next ? 'true' : 'false');
    if (analyzeLabel) analyzeLabel.textContent = next ? '分析中…' : '幫我看';
    analyzeBtn.disabled = next;
  }

  function renderSafety(): void {
    safetyBtn.classList.toggle('is-locked', safetyLocked);
    safetyBtn.classList.toggle('is-unlocked', !safetyLocked);
    safetyBtn.setAttribute('aria-pressed', safetyLocked ? 'true' : 'false');
    safetyBtn.setAttribute('aria-label', safetyLocked ? '保險：AI 觀看，不能拍照' : '保險已解開，可以拍照');
    safetyText.textContent = safetyLabel(safetyLocked);
    analyzeBtn.hidden = !safetyLocked;
    shutter.hidden = safetyLocked;
  }

  function showStill(url: string): Promise<void> {
    camera.stop();
    if (stillUrl && stillUrl !== url) URL.revokeObjectURL(stillUrl);
    stillUrl = url;
    fallback.hidden = true;
    tapPlay.hidden = true;
    video.classList.add('off');
    still.classList.remove('off');
    sourceKind = 'file';
    clearAdvice();
    renderChrome();
    return new Promise((resolve, reject) => {
      still.onload = () => {
        renderOverlay();
        resolve();
      };
      still.onerror = () => reject(new Error('image'));
      still.src = url;
    });
  }

  async function useSample(mode: ShootMode): Promise<void> {
    const canvas = document.createElement('canvas');
    drawSampleScene(mode, canvas);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('sample'))), 'image/jpeg', 0.85);
    });
    await showStill(URL.createObjectURL(blob));
    sourceKind = 'sample';
  }

  async function onAnalyze(): Promise<void> {
    if (!sourceOf()) {
      if (settings.backend === 'demo') await useSample(settings.mode);
      else {
        toast('請先開啟相機、選照片，或改用示範模式。');
        fallback.hidden = false;
        renderChrome();
        return;
      }
    }
    const source = sourceOf();
    if (!source) return;
    const gate = vision.peekCoach(settings);
    if (!gate.ok) {
      toast(gate.message);
      return;
    }
    setBusy(true);
    try {
      const dataUrl = jpegDataUrl(
        source.el,
        source.w,
        source.h,
        COACH_LONG_EDGE,
        COACH_JPEG_QUALITY,
        source.mirror,
        digitalZoom,
        frameMode,
      );
      const advice = await vision.coach(settings, dataUrlParts(dataUrl).base64, settings.mode);
      applyAdvice(advice);
    } catch (error) {
      toast(friendlyVisionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function openReview(file: File, url: string): void {
    reviewImg.src = url;
    reviewLine.textContent = '正在看這張照片…';
    reviewHigh.textContent = '';
    reviewNext.textContent = '';
    resetPlace();
    paintLooks();
    const ios = thisDeviceIsIos();
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    reviewIos.hidden = !ios;
    downloadLink.hidden = ios;
    downloadLink.href = url;
    downloadLink.download = file.name;
    if (!reviewDialog.open) reviewDialog.showModal();
    if (!canShare && ios) reviewIos.hidden = false;
  }

  function resetPlace(): void {
    placeRun += 1;
    placeBtn.disabled = false;
    placeBtn.textContent = '📍 這張照片在哪？';
    placeLine.hidden = true;
    placeLine.textContent = '';
    placeClues.hidden = true;
    placeClues.textContent = '';
  }

  async function askPlace(): Promise<void> {
    if (!reviewBase64) {
      toast('先拍一張照片。');
      return;
    }
    const run = ++placeRun;
    const started = Date.now();
    placeBtn.disabled = true;
    placeBtn.textContent = '正在想這張在哪…';
    placeLine.hidden = false;
    placeLine.textContent = '正在看招牌、地標和建築…';
    placeClues.hidden = true;
    try {
      const place = await vision.place(settings, reviewBase64);
      if (run !== placeRun) return;
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      placeLine.textContent = `可能在：${place.place}（${PLACE_CONFIDENCE_LABEL[place.confidence]}）`;
      placeClues.textContent = place.clues.length ? `線索：${place.clues.join('、')}（${seconds} 秒）` : `（${seconds} 秒）`;
      placeClues.hidden = false;
    } catch (error) {
      if (run !== placeRun) return;
      placeLine.textContent = '這次看不出地點。';
      toast(friendlyVisionMessage(error));
    } finally {
      if (run === placeRun) {
        placeBtn.disabled = false;
        placeBtn.textContent = '📍 再看一次在哪';
      }
    }
  }

  function paintLooks(): void {
    if (!originalCanvas) return;
    lookRow.replaceChildren();
    for (const look of LOOKS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.classList.toggle('is-active', look.id === activeLook);
      const thumb = document.createElement('img');
      thumb.alt = '';
      thumb.src = renderLookCanvas(originalCanvas, look.id, 96).toDataURL('image/jpeg', 0.72);
      const label = document.createElement('span');
      label.textContent = look.label;
      button.append(thumb, label);
      button.addEventListener('click', () => {
        void selectLook(look.id);
      });
      lookRow.append(button);
    }
  }

  async function selectLook(id: LookId): Promise<void> {
    if (!originalCanvas) return;
    activeLook = id;
    const rendered = id === 'original' ? originalCanvas : renderLookCanvas(originalCanvas, id);
    const blob = await canvasToBlob(rendered, id === 'original' ? FULL_JPEG_QUALITY : 0.92);
    const name = id === 'original' ? `photo-${Date.now()}.jpg` : `photo-${LOOKS.find((look) => look.id === id)?.label ?? id}.jpg`;
    replacePhoto(blob, name);
    for (const button of lookRow.querySelectorAll('button')) {
      button.classList.toggle('is-active', button.querySelector('span')?.textContent === LOOKS.find((look) => look.id === id)?.label);
    }
  }

  function replacePhoto(blob: Blob, name: string): void {
    photoFile = new File([blob], name, { type: 'image/jpeg' });
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(blob);
    reviewImg.src = photoUrl;
    downloadLink.href = photoUrl;
    downloadLink.download = name;
  }

  function renderFrame(): void {
    frameMask.classList.toggle('is-full', frameMode === 'full');
    ratioFour.setAttribute('aria-pressed', frameMode === 'four' ? 'true' : 'false');
    ratioFull.setAttribute('aria-pressed', frameMode === 'full' ? 'true' : 'false');
    renderOverlay();
  }

  function renderMaster(): void {
    const count = selectedStyles.size;
    masterSend.disabled = count === 0;
    masterSend.textContent = masterButtonLabel(count);
    for (const button of masterStyles.querySelectorAll<HTMLButtonElement>('button')) {
      button.classList.toggle('is-on', selectedStyles.has(button.dataset.code ?? ''));
      button.setAttribute('aria-pressed', selectedStyles.has(button.dataset.code ?? '') ? 'true' : 'false');
    }
  }

  async function sendMaster(): Promise<void> {
    if (!originalBlob || selectedStyles.size === 0) return;
    const request = {
      styles: MASTER_STYLES.map((style) => style.code).filter((code) => selectedStyles.has(code)),
      ratio: frameMode === 'four' ? ('4:5' as const) : ('原比例' as const),
      declutter: masterDeclutter.checked,
      reframe: masterReframe.checked,
    };
    const prompt = masterPrompt(request);
    if (!originalBlob) return;
    const file = new File([originalBlob], masterFilename(request), { type: 'image/jpeg' });
    void navigator.clipboard
      ?.writeText(prompt)
      .then(() => toast('已複製風格指令，點選 Grok Bot 即可傳送'))
      .catch(() => undefined);
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], title: '小喬大師精修', text: prompt }).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        downloadFile(file);
        toast('已下載照片。請在 Grok Bot 附上這張照片，風格指令已複製。');
      });
      return;
    }
    downloadFile(file);
    toast('已下載照片。請在 Grok Bot 附上這張照片，風格指令已複製。');
  }

  async function onShutter(): Promise<void> {
    if (!canCapture(safetyLocked)) {
      toast('保險鎖住了，先撥到解鎖拍照。');
      return;
    }
    const source = sourceOf();
    if (!source) {
      toast('請先開啟相機或選一張照片。');
      fallback.hidden = false;
      renderChrome();
      return;
    }
    if (capturing) return;
    capturing = true;
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    try {
      originalCanvas = captureCanvas(
        source.el,
        source.w,
        source.h,
        FULL_MAX_EDGE,
        source.mirror,
        digitalZoom,
        frameMode,
      );
      activeLook = 'original';
      const blob = await canvasToBlob(originalCanvas, FULL_JPEG_QUALITY);
      originalBlob = blob;
      const reviewUrl = jpegDataUrl(
        source.el,
        source.w,
        source.h,
        REVIEW_LONG_EDGE,
        REVIEW_JPEG_QUALITY,
        source.mirror,
        digitalZoom,
        frameMode,
      );
      const base64 = dataUrlParts(reviewUrl).base64;
      reviewBase64 = base64;
      photoFile = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = URL.createObjectURL(blob);
      openReview(photoFile, photoUrl);
      const mode = settings.mode;
      try {
        const review = await vision.review(settings, base64, mode);
        reviewLine.textContent = review.oneLineReview;
        reviewHigh.textContent = review.highlight ? `亮點 ${review.highlight}` : '';
        reviewNext.textContent = review.nextTip ? `下次 ${review.nextTip}` : '';
        if (settings.voiceEnabled && speech) speech.speak(firstSentences(review.oneLineReview, 1));
      } catch (error) {
        reviewLine.textContent = '這句復盤沒寫成，照片還在，可以先儲存。';
        toast(friendlyVisionMessage(error));
      }
    } catch {
      toast('這張沒有存起來，請再按一次快門。');
    } finally {
      capturing = false;
    }
  }

  function adviceZoom(): number | null {
    if (!lastAdvice) return null;
    return suggestedZoom(`${lastAdvice.focalAngle} ${lastAdvice.instruction}`);
  }

  function applyPreview(): void {
    const scale = digitalZoom > 1.001 ? `scale(${digitalZoom})` : '';
    if (!video.classList.contains('off')) {
      const mirror = camera.facing === 'user' ? 'scaleX(-1)' : '';
      video.style.transform = [mirror, scale].filter(Boolean).join(' ');
    }
    if (!still.classList.contains('off')) still.style.transform = scale;
  }

  function renderZoomUi(): void {
    const range = sliderRange(hardwareZoom, Boolean(ultraWideId));
    zoomInput.min = String(range.min);
    zoomInput.max = String(range.max);
    zoomInput.step = String(range.step);
    zoomInput.value = String(zoomValue);
    zoomReadout.textContent = formatZoom(zoomValue);
    zoomReadout.classList.toggle('is-live', zoomDragging);
    const suggestion = adviceZoom();
    const canApply = suggestion != null && Math.abs(suggestion - zoomValue) > 0.05;
    zoomApply.hidden = !canApply;
    app.classList.toggle('has-suggestion', canApply);
    renderZoomFine();
    if (suggestion != null) zoomApply.textContent = `套用 ${formatZoom(suggestion)}`;
    if (!zoomPresets.childElementCount) {
      for (const level of ZOOM_PRESETS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.zoom = String(level);
        button.textContent = level === 2.5 || level === 0.5 ? `${level}x` : `${level}x`;
        button.addEventListener('click', () => {
          void commitZoom(level, true);
        });
        zoomPresets.append(button);
      }
    }
    const states = presetStates(hardwareZoom, Boolean(ultraWideId));
    for (const button of zoomPresets.querySelectorAll<HTMLButtonElement>('button')) {
      const level = Number(button.dataset.zoom);
      const state = states.find((item) => item.level === level);
      if (!state) continue;
      button.disabled = !state.enabled;
      button.title = state.title;
      button.setAttribute('aria-label', state.enabled ? state.title : state.title);
      button.classList.toggle('is-active', state.enabled && Math.abs(level - zoomValue) < 0.051);
      button.classList.toggle('is-suggested', suggestion != null && Math.abs(level - suggestion) < 0.051);
    }
  }

  async function syncZoomFromCamera(): Promise<void> {
    hardwareZoom = camera.zoomRange();
    if (camera.facing === 'environment' && !camera.usingOverride()) {
      ultraWideId = await camera.findUltraWide();
    }
    if (camera.usingOverride() && zoomValue < 1) {
      digitalZoom = 1;
      applyPreview();
      renderZoomUi();
      return;
    }
    const plan = planZoom(zoomValue, hardwareZoom, Boolean(ultraWideId));
    zoomValue = plan.value;
    digitalZoom = plan.digitalZoom;
    if (plan.hardwareZoom != null && !plan.useUltraWide) {
      await camera.setZoom(plan.hardwareZoom).catch(() => undefined);
    }
    applyPreview();
    renderZoomUi();
  }

  async function commitZoom(requested: number, allowDeviceSwitch: boolean): Promise<void> {
    if (applyingZoom) return;
    const plan = planZoom(requested, hardwareZoom, Boolean(ultraWideId));
    if (allowDeviceSwitch && plan.useUltraWide && ultraWideId && !camera.usingOverride()) {
      applyingZoom = true;
      zoomValue = plan.value;
      digitalZoom = 1;
      applyPreview();
      renderZoomUi();
      try {
        await camera.useDevice(ultraWideId);
      } catch {
        zoomValue = 1;
        digitalZoom = 1;
        toast('此瀏覽器鏡頭最低 1x');
        renderZoomUi();
      } finally {
        applyingZoom = false;
      }
      return;
    }
    if (allowDeviceSwitch && !plan.useUltraWide && camera.usingOverride()) {
      applyingZoom = true;
      zoomValue = Math.max(1, plan.value);
      try {
        await camera.useDevice(null);
      } finally {
        applyingZoom = false;
      }
      return;
    }
    zoomValue = plan.value;
    digitalZoom = plan.digitalZoom;
    if (plan.hardwareZoom != null) {
      try {
        await camera.setZoom(plan.hardwareZoom);
      } catch {
        if (plan.value < 1) {
          zoomValue = 1;
          digitalZoom = 1;
          toast('此瀏覽器鏡頭最低 1x');
        } else {
          digitalZoom = Math.max(1, plan.value);
        }
      }
    }
    applyPreview();
    renderZoomUi();
  }

  function readForm(): void {
    const selected = document.querySelector<HTMLInputElement>('input[name="backend"]:checked');
    settings.backend = (selected?.value as BackendId) || settings.backend;
    settings.geminiApiKey = geminiKey.value.trim();
    settings.geminiCoachModel = coachModel.value.trim() || DEFAULT_COACH_MODEL;
    settings.geminiReviewModel = reviewModel.value.trim() || DEFAULT_REVIEW_MODEL;
    settings.openaiBaseUrl = openaiBase.value.trim() || DEFAULT_OPENAI_BASE_URL;
    settings.openaiModel = openaiModel.value.trim() || DEFAULT_OPENAI_MODEL;
    settings.openaiApiKey = openaiKey.value.trim();
    coachModel.value = settings.geminiCoachModel;
    reviewModel.value = settings.geminiReviewModel;
    openaiBase.value = settings.openaiBaseUrl;
    openaiModel.value = settings.openaiModel;
    persist();
    togglePanels();
  }

  function fillForm(): void {
    for (const input of document.querySelectorAll<HTMLInputElement>('input[name="backend"]')) {
      input.checked = input.value === settings.backend;
    }
    geminiKey.value = settings.geminiApiKey;
    coachModel.value = settings.geminiCoachModel;
    reviewModel.value = settings.geminiReviewModel;
    openaiBase.value = settings.openaiBaseUrl;
    openaiModel.value = settings.openaiModel;
    openaiKey.value = settings.openaiApiKey;
    testResult.textContent = '';
    togglePanels();
  }

  function togglePanels(): void {
    byId('panel-gemini').hidden = settings.backend !== 'gemini';
    byId('panel-openai').hidden = settings.backend !== 'openai';
    byId('panel-demo').hidden = settings.backend !== 'demo';
  }

  byId<HTMLButtonElement>('start-camera').addEventListener('click', () => {
    video.classList.remove('off');
    fallback.hidden = true;
    renderChrome();
    void enableLevelFromGesture(false);
    camera.start(camera.facing).catch(() => {
      video.classList.add('off');
      fallback.hidden = false;
      renderChrome();
    });
  });

  tapPlay.addEventListener('click', () => {
    void enableLevelFromGesture(false);
    camera.replay().then(() => {
      if (!video.paused) tapPlay.hidden = true;
    }).catch(() => undefined);
  });

  flipBtn.addEventListener('click', () => {
    video.classList.remove('off');
    fallback.hidden = true;
    renderChrome();
    camera.flip().catch(() => undefined);
  });

  albumBtn.addEventListener('click', () => fileInput.click());
  byId<HTMLButtonElement>('pick-btn').addEventListener('click', () => fileInput.click());
  byId<HTMLButtonElement>('capture-btn').addEventListener('click', () => captureInput.click());

  const onFile = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    showStill(URL.createObjectURL(file));
  };
  fileInput.addEventListener('change', () => onFile(fileInput));
  captureInput.addEventListener('change', () => onFile(captureInput));

  byId<HTMLButtonElement>('sample-btn').addEventListener('click', () => {
    useSample(settings.mode).catch(() => toast('範例畫面沒有準備好。'));
  });

  byId<HTMLButtonElement>('demo-btn').addEventListener('click', () => {
    settings.backend = 'demo';
    persist();
    useSample(settings.mode)
      .then(() => onAnalyze())
      .catch(() => toast('示範模式沒有準備好。'));
  });

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      const mode = button.dataset.mode as ShootMode;
      if (!MODES.includes(mode) || mode === settings.mode) return;
      settings.mode = mode;
      persist();
      clearAdvice();
      if (sourceKind === 'sample') {
        useSample(mode).catch(() => toast('範例畫面沒有準備好。'));
      }
    });
  }

  const levelSensor = attachLevelSensor(browserLevelHost(), {
    onReading: (reading) => {
      if (!reading.usable) {
        levelUsable = false;
        smoothedRoll = null;
        renderLevel();
        return;
      }
      levelUsable = true;
      smoothedRoll = smoothAngle(smoothedRoll, reading.roll);
      renderLevel();
    },
    onUnavailable: () => {
      levelUsable = false;
      smoothedRoll = null;
      renderLevel();
    },
  });

  function hintLevelPermission(permission: OrientationPermission): void {
    if (permission === 'denied') {
      toast('沒有動作感應權限，無法顯示水平線。');
      return;
    }
    if (permission === 'prompt' || (permission !== 'granted' && permission !== 'unsupported')) {
      toast('請再點一次水平線，允許動作感應。');
    }
  }

  async function enableLevelFromGesture(announce: boolean): Promise<void> {
    if (!settings.showLevel) {
      pauseLevelSensor();
      return;
    }
    const permission = await levelSensor.requestAccess();
    if (permission === 'granted' || permission === 'unsupported') {
      levelAccessOk = true;
      resumeLevelSensor();
      return;
    }
    levelAccessOk = false;
    pauseLevelSensor();
    if (!levelHinted || announce) {
      levelHinted = true;
      hintLevelPermission(permission);
    }
  }

  gridBtn.addEventListener('click', () => {
    settings.showGrid = !settings.showGrid;
    persist();
  });

  levelBtn.addEventListener('click', () => {
    settings.showLevel = !settings.showLevel;
    persist();
    void enableLevelFromGesture(true);
  });

  voiceBtn.addEventListener('click', () => {
    if (!speech) {
      settings.voiceEnabled = false;
      persist();
      toast('這台瀏覽器沒有語音。');
      return;
    }
    settings.voiceEnabled = !settings.voiceEnabled;
    speech.setEnabled(settings.voiceEnabled);
    if (settings.voiceEnabled) speech.unlock();
    persist();
  });

  safetyBtn.addEventListener('click', () => {
    if (busy) return;
    safetyLocked = !safetyLocked;
    renderSafety();
  });
  analyzeBtn.addEventListener('click', () => {
    onAnalyze().catch(() => toast('分析失敗，請再試一次。'));
  });
  shutter.addEventListener('click', () => {
    onShutter().catch(() => toast('這張沒有存起來，請再按一次快門。'));
  });

  zoomInput.addEventListener('input', () => {
    void commitZoom(Number(zoomInput.value), true);
  });
  const zoomDrag = (active: boolean) => {
    zoomDragging = active;
    renderZoomUi();
  };
  zoomInput.addEventListener('pointerdown', () => zoomDrag(true));
  zoomInput.addEventListener('pointerup', () => zoomDrag(false));
  zoomInput.addEventListener('pointercancel', () => zoomDrag(false));
  zoomApply.addEventListener('click', () => {
    const target = adviceZoom();
    if (target == null) return;
    void commitZoom(target, true);
  });
  let pinch: { distance: number; zoom: number } | null = null;
  const pinchDistance = (touches: TouchList) => {
    const a = touches[0];
    const b = touches[1];
    if (!a || !b) return 0;
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  stage.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 2) return;
    pinch = { distance: pinchDistance(event.touches), zoom: zoomValue };
    zoomDrag(true);
  }, { passive: true });
  stage.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    const distance = pinchDistance(event.touches);
    if (pinch.distance <= 0) return;
    void commitZoom(pinch.zoom * (distance / pinch.distance), true);
  }, { passive: false });
  stage.addEventListener('touchend', (event) => {
    if (event.touches.length > 0) return;
    pinch = null;
    zoomDrag(false);
  });
  stage.addEventListener('touchcancel', () => {
    pinch = null;
    zoomDrag(false);
  });

  settingsBtn.addEventListener('click', () => {
    fillForm();
    if (!settingsDialog.open) settingsDialog.showModal();
  });
  const closeSettings = () => settingsDialog.close();
  byId<HTMLButtonElement>('close-settings').addEventListener('click', closeSettings);
  byId<HTMLButtonElement>('done-settings').addEventListener('click', closeSettings);
  settingsDialog.addEventListener('click', (event) => {
    if (event.target === settingsDialog) settingsDialog.close();
  });
  byId<HTMLFormElement>('settings-form').addEventListener('submit', (event) => event.preventDefault());
  for (const input of [geminiKey, coachModel, reviewModel, openaiBase, openaiModel, openaiKey]) {
    input.addEventListener('change', () => readForm());
  }
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="backend"]')) {
    input.addEventListener('change', () => readForm());
  }
  byId<HTMLButtonElement>('clear-gemini').addEventListener('click', () => {
    geminiKey.value = '';
    settings.geminiApiKey = '';
    persist();
  });
  byId<HTMLButtonElement>('clear-openai').addEventListener('click', () => {
    openaiKey.value = '';
    settings.openaiApiKey = '';
    persist();
  });
  byId<HTMLButtonElement>('test-btn').addEventListener('click', () => {
    readForm();
    testResult.textContent = '測試中…';
    vision.testConnection(settings).then(
      (message) => {
        testResult.textContent = message;
      },
      (error: unknown) => {
        testResult.textContent = friendlyVisionMessage(error);
      },
    );
  });

  byId<HTMLButtonElement>('save-btn').addEventListener('click', () => {
    const file = photoFile;
    if (!file) return;
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], title: 'AI 攝影教練' }).then(
        () => toast('已開啟分享'),
        (error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') {
            toast('已取消分享');
            return;
          }
          if (thisDeviceIsIos()) toast('請長按圖片，再點加入照片');
          else downloadFile(file);
        },
      );
      return;
    }
    if (thisDeviceIsIos()) {
      toast('請長按圖片，再點加入照片');
      return;
    }
    downloadFile(file);
  });

  byId<HTMLButtonElement>('close-review').addEventListener('click', () => {
    reviewDialog.close();
  });
  reviewDialog.addEventListener('close', () => {
    reviewImg.removeAttribute('src');
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    photoFile = null;
    reviewBase64 = null;
    resetPlace();
  });
  placeBtn.addEventListener('click', () => {
    void askPlace();
  });
  reviewDialog.addEventListener('click', (event) => {
    if (event.target === reviewDialog) reviewDialog.close();
  });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('input, textarea, dialog')) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (canCapture(safetyLocked)) onShutter().catch(() => undefined);
      else onAnalyze().catch(() => undefined);
    } else if (event.key === 'a' || event.key === 'A') {
      onAnalyze().catch(() => undefined);
    }
  });

  new ResizeObserver(() => renderOverlay()).observe(stage);
  video.addEventListener('resize', () => renderOverlay());
  toolsToggle.addEventListener('click', () => {
    toolsOpen = !toolsOpen;
    renderTools();
    syncChromeLayout();
  });
  zoomReadout.addEventListener('click', () => {
    zoomFineOpen = !zoomFineOpen;
    renderZoomFine();
    syncChromeLayout();
  });
  ratioFour.addEventListener('click', () => {
    if (frameMode === 'four') return;
    frameMode = 'four';
    clearAdvice();
    renderFrame();
  });
  ratioFull.addEventListener('click', () => {
    if (frameMode === 'full') return;
    frameMode = 'full';
    clearAdvice();
    renderFrame();
  });
  for (const style of MASTER_STYLES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.code = style.code;
    button.textContent = style.label;
    button.addEventListener('click', () => {
      if (selectedStyles.has(style.code)) selectedStyles.delete(style.code);
      else selectedStyles.add(style.code);
      renderMaster();
    });
    masterStyles.append(button);
  }
  masterDeclutter.addEventListener('change', () => renderMaster());
  masterReframe.addEventListener('change', () => renderMaster());
  byId<HTMLButtonElement>('master-open').addEventListener('click', () => {
    renderMaster();
    if (!masterDialog.open) masterDialog.showModal();
  });
  byId<HTMLButtonElement>('close-master').addEventListener('click', () => masterDialog.close());
  masterDialog.addEventListener('click', (event) => {
    if (event.target === masterDialog) masterDialog.close();
  });
  masterSend.addEventListener('click', () => {
    void sendMaster();
  });
  byId<HTMLButtonElement>('retake-btn').addEventListener('click', () => reviewDialog.close());
  renderFrame();
  renderMaster();
  renderSafety();
  renderZoomUi();
  renderChrome();
  window.addEventListener('pagehide', () => {
    pauseLevelSensor();
  });
  window.addEventListener('pageshow', () => {
    resumeLevelSensor();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseLevelSensor();
    else resumeLevelSensor();
  });
  bindViewport(document.documentElement, window, () => {
    renderOverlay();
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('無法輸出照片'))), 'image/jpeg', quality);
  });
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
