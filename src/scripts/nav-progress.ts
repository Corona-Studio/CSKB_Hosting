const LOADING_LABELS: Record<string, string> = {
  zhCN: '加载中',
  zhTW: '載入中',
  ruRU: 'ЗАГРУЗКА',
  enUS: 'LOADING',
};

const MAX_TRICKLE_PROGRESS = 0.89;
const MAX_ROUTE_LENGTH = 36;
const PILL_DELAY_MS = 60;
const SLOW_DIM_DELAY_MS = 120;
const TRICKLE_INTERVAL_MS = 150;
const FINISH_HOLD_MS = 160;
const MIN_PILL_VISIBLE_MS = 200;
const FADE_OUT_MS = 220;
const SAFETY_WATCHDOG_MS = 12000;

type NavState = 'idle' | 'loading' | 'finishing' | 'fading';

interface NavDomRefs {
  container: HTMLElement;
  bar: HTMLElement;
  pill: HTMLElement | null;
  labelEl: HTMLElement | null;
  routeEl: HTMLElement | null;
  percentEl: HTMLElement | null;
  srEl: HTMLElement | null;
}

/**
 * Returns true when navigation stays on the same document (only hash changes).
 */
export function isSameDocumentHashNavigation(from: URL, to: URL): boolean {
  return from.origin === to.origin && from.pathname === to.pathname && from.search === to.search;
}

/**
 * Resolves a concise localized loading label from the target route locale prefix or fallback.
 */
export function resolveLoadingLabel(targetPathname: string, fallbackLocale = 'zhCN'): string {
  const match = targetPathname.match(/^\/(zhCN|enUS|zhTW|ruRU)(?:\/|$)/);
  const locale = match?.[1] || fallbackLocale;
  return LOADING_LABELS[locale] ?? LOADING_LABELS.enUS;
}

/**
 * Formats a target pathname for display in the floating HUD pill, truncating long paths.
 */
export function formatRouteLabel(targetPathname: string): string {
  let decoded = targetPathname;
  try {
    decoded = decodeURIComponent(targetPathname);
  } catch {
    decoded = targetPathname;
  }

  const trimmed = decoded.length > 1 ? decoded.replace(/\/+$/, '') : decoded || '/';
  if (trimmed.length <= MAX_ROUTE_LENGTH) return trimmed;

  const segments = trimmed.split('/').filter(Boolean);
  if (segments.length >= 2) {
    const head = `/${segments[0]}/`;
    const tail = segments.at(-1) ?? '';
    const candidate = `${head}…/${tail}`;
    if (candidate.length <= MAX_ROUTE_LENGTH) return candidate;
  }

  return `${trimmed.slice(0, MAX_ROUTE_LENGTH - 1)}…`;
}

/**
 * Computes the next asymptotic trickle value capped strictly below 0.90.
 */
export function advanceProgress(current: number): number {
  const base = Number.isFinite(current) ? Math.max(0, Math.min(MAX_TRICKLE_PROGRESS, current)) : 0;
  let step: number;
  if (base < 0.35) {
    step = 0.14;
  } else if (base < 0.65) {
    step = 0.08;
  } else if (base < 0.82) {
    step = 0.035;
  } else {
    step = Math.max(0.004, (MAX_TRICKLE_PROGRESS - base) * 0.15);
  }
  return Math.min(MAX_TRICKLE_PROGRESS, base + step);
}

function clearDocumentBusy(): void {
  delete document.documentElement.dataset.navigating;
  delete document.documentElement.dataset.navigatingSlow;
  const main = document.getElementById('main-content');
  main?.removeAttribute('aria-busy');
}

function queryRefs(): NavDomRefs | null {
  const container = document.getElementById('kb-nav-progress');
  if (!(container instanceof HTMLElement)) return null;
  const bar = container.querySelector<HTMLElement>('[data-nav-bar]');
  if (!bar) return null;
  return {
    container,
    bar,
    pill: container.querySelector<HTMLElement>('[data-nav-pill]'),
    labelEl: container.querySelector<HTMLElement>('[data-nav-label]'),
    routeEl: container.querySelector<HTMLElement>('[data-nav-route]'),
    percentEl: container.querySelector<HTMLElement>('[data-nav-percent]'),
    srEl: container.querySelector<HTMLElement>('[data-nav-sr]'),
  };
}

let registered = false;

/**
 * Registers global Astro ClientRouter listeners for the page navigation indicator.
 * Safe to call multiple times across view transitions; listeners attach once.
 */
export function initNavigationProgress(): void {
  if (registered) return;
  registered = true;

  let state: NavState = 'idle';
  let activeSeq = 0;
  let progress = 0;
  let pillShownAt = 0;
  let pendingTrigger: HTMLElement | null = null;

  let trickleTimer: number | undefined;
  let pillDelayTimer: number | undefined;
  let slowDimTimer: number | undefined;
  let finishHoldTimer: number | undefined;
  let fadeOutTimer: number | undefined;
  let watchdogTimer: number | undefined;

  const clearTimers = () => {
    window.clearInterval(trickleTimer);
    window.clearTimeout(pillDelayTimer);
    window.clearTimeout(slowDimTimer);
    window.clearTimeout(finishHoldTimer);
    window.clearTimeout(fadeOutTimer);
    window.clearTimeout(watchdogTimer);
    trickleTimer = undefined;
    pillDelayTimer = undefined;
    slowDimTimer = undefined;
    finishHoldTimer = undefined;
    fadeOutTimer = undefined;
    watchdogTimer = undefined;
  };

  const clearPendingTrigger = () => {
    if (pendingTrigger) {
      pendingTrigger.removeAttribute('data-nav-pending');
      pendingTrigger = null;
    }
  };

  const applyProgressUi = (value: number, nextState: NavState) => {
    const refs = queryRefs();
    if (!refs) return;
    progress = Math.max(0, Math.min(1, value));
    state = nextState;

    const pct = Math.round(progress * 100);
    refs.container.dataset.state = nextState;
    refs.bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    if (nextState === 'idle') {
      refs.container.removeAttribute('aria-valuenow');
    } else {
      refs.container.setAttribute('aria-valuenow', String(pct));
    }
    if (refs.percentEl) {
      refs.percentEl.textContent = `${pct}%`;
    }
  };

  const resetToIdle = () => {
    clearTimers();
    clearPendingTrigger();
    clearDocumentBusy();
    pillShownAt = 0;
    const refs = queryRefs();
    if (refs?.pill) {
      refs.pill.dataset.visible = 'false';
    }
    if (refs?.srEl) {
      refs.srEl.textContent = '';
    }
    applyProgressUi(0, 'idle');
  };

  const completeNavigation = (seq: number) => {
    if (seq !== activeSeq) return;
    if (state !== 'loading') return;

    window.clearInterval(trickleTimer);
    window.clearTimeout(pillDelayTimer);
    window.clearTimeout(slowDimTimer);
    window.clearTimeout(watchdogTimer);
    trickleTimer = undefined;
    pillDelayTimer = undefined;
    slowDimTimer = undefined;
    watchdogTimer = undefined;

    clearPendingTrigger();
    clearDocumentBusy();
    applyProgressUi(1, 'finishing');

    const now = performance.now();
    const pillElapsed = pillShownAt > 0 ? now - pillShownAt : MIN_PILL_VISIBLE_MS;
    const holdDuration =
      pillShownAt > 0
        ? Math.max(FINISH_HOLD_MS, MIN_PILL_VISIBLE_MS - pillElapsed)
        : FINISH_HOLD_MS;

    finishHoldTimer = window.setTimeout(() => {
      if (seq !== activeSeq) return;
      const refs = queryRefs();
      if (refs) {
        state = 'fading';
        refs.container.dataset.state = 'fading';
        if (refs.pill) {
          refs.pill.dataset.visible = 'false';
        }
      }

      fadeOutTimer = window.setTimeout(() => {
        if (seq !== activeSeq) return;
        resetToIdle();
      }, FADE_OUT_MS);
    }, holdDuration);
  };

  document.addEventListener('astro:before-preparation', (event) => {
    const fromUrl = 'from' in event && event.from instanceof URL ? event.from : null;
    const toUrl = 'to' in event && event.to instanceof URL ? event.to : null;
    if (fromUrl && toUrl && isSameDocumentHashNavigation(fromUrl, toUrl)) {
      return;
    }

    const seq = ++activeSeq;
    clearTimers();
    clearPendingTrigger();
    pillShownAt = 0;

    const targetPathname = toUrl ? toUrl.pathname : window.location.pathname;
    const fallbackLocale = document.documentElement.dataset.kbLocale || 'zhCN';
    const label = resolveLoadingLabel(targetPathname, fallbackLocale);
    const route = formatRouteLabel(targetPathname);

    document.documentElement.dataset.navigating = 'true';
    delete document.documentElement.dataset.navigatingSlow;
    document.getElementById('main-content')?.setAttribute('aria-busy', 'true');

    const sourceEl =
      'sourceElement' in event && event.sourceElement instanceof Element
        ? event.sourceElement
        : null;
    const clickable = sourceEl?.closest<HTMLElement>('a, button') ?? null;
    if (clickable) {
      pendingTrigger = clickable;
      pendingTrigger.dataset.navPending = 'true';
    }

    const refs = queryRefs();
    if (refs) {
      if (refs.labelEl) refs.labelEl.textContent = label;
      if (refs.routeEl) refs.routeEl.textContent = route;
      if (refs.pill) refs.pill.dataset.visible = 'false';
      if (refs.srEl) refs.srEl.textContent = `${label} ${route}`;
      refs.container.setAttribute('aria-label', label);
    }

    applyProgressUi(0.18, 'loading');

    trickleTimer = window.setInterval(() => {
      if (seq !== activeSeq || state !== 'loading') return;
      applyProgressUi(advanceProgress(progress), 'loading');
    }, TRICKLE_INTERVAL_MS);

    pillDelayTimer = window.setTimeout(() => {
      if (seq !== activeSeq || state !== 'loading') return;
      const currentRefs = queryRefs();
      if (currentRefs?.pill) {
        currentRefs.pill.dataset.visible = 'true';
        pillShownAt = performance.now();
      }
    }, PILL_DELAY_MS);

    slowDimTimer = window.setTimeout(() => {
      if (seq !== activeSeq || state !== 'loading') return;
      document.documentElement.dataset.navigatingSlow = 'true';
    }, SLOW_DIM_DELAY_MS);

    watchdogTimer = window.setTimeout(() => {
      if (seq !== activeSeq) return;
      resetToIdle();
    }, SAFETY_WATCHDOG_MS);

    if ('signal' in event && event.signal instanceof AbortSignal) {
      event.signal.addEventListener(
        'abort',
        () => {
          if (seq === activeSeq) {
            resetToIdle();
          }
        },
        { once: true },
      );
    }
  });

  document.addEventListener('astro:after-preparation', () => {
    if (state === 'loading') {
      applyProgressUi(Math.max(progress, 0.8), 'loading');
    }
  });

  document.addEventListener('astro:before-swap', () => {
    clearPendingTrigger();
  });

  document.addEventListener('astro:after-swap', () => {
    if (state === 'loading') {
      applyProgressUi(Math.max(progress, 0.92), 'loading');
    }
  });

  document.addEventListener('astro:page-load', () => {
    if (state === 'loading') {
      completeNavigation(activeSeq);
    }
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      activeSeq += 1;
      resetToIdle();
    }
  });
}
