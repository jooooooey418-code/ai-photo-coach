export interface ViewportBox {
  width: number;
  height: number;
  offsetTop: number;
  offsetLeft: number;
}

/**
 * Size the shell from the visible viewport.
 * After a fold, 100dvh and the layout viewport can stay on the previous
 * display; visualViewport is the size that is actually on screen.
 */
export function readViewportBox(win: Window): ViewportBox {
  const vv = win.visualViewport;
  const width = vv && vv.width > 0 ? vv.width : win.innerWidth;
  const height = vv && vv.height > 0 ? vv.height : win.innerHeight;
  return {
    width: Math.max(0, Math.round(width)),
    height: Math.max(0, Math.round(height)),
    offsetTop: Math.round(vv?.offsetTop ?? 0),
    offsetLeft: Math.round(vv?.offsetLeft ?? 0),
  };
}

export function applyViewportBox(root: HTMLElement, box: ViewportBox): void {
  root.style.setProperty('--app-width', `${box.width}px`);
  root.style.setProperty('--app-height', `${box.height}px`);
  root.style.setProperty('--app-top', `${box.offsetTop}px`);
  root.style.setProperty('--app-left', `${box.offsetLeft}px`);
}

/** Recompute whenever the visible viewport changes, including a late fold. */
export function bindViewport(root: HTMLElement, win: Window, onChange: () => void): void {
  let timers: number[] = [];
  const clearTimers = () => {
    for (const id of timers) win.clearTimeout(id);
    timers = [];
  };
  const apply = () => {
    applyViewportBox(root, readViewportBox(win));
    onChange();
  };
  const later = () => {
    clearTimers();
    apply();
    win.requestAnimationFrame(apply);
    timers.push(win.setTimeout(apply, 60), win.setTimeout(apply, 240), win.setTimeout(apply, 700));
  };
  later();
  win.addEventListener('resize', later);
  win.addEventListener('orientationchange', later);
  win.visualViewport?.addEventListener('resize', later);
  win.visualViewport?.addEventListener('scroll', apply);
  win.screen?.orientation?.addEventListener?.('change', later);
  win.matchMedia?.('(orientation: portrait)')?.addEventListener?.('change', later);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') later();
  });
}
