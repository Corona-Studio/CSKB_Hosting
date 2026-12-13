import { mountArchiveGrid } from './archive-grid-bg';
import { initNavigationProgress } from './nav-progress';
import { initSearchModal } from './search';

type ThemePreference = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'theme';
let pageAbortController: AbortController | null = null;
let toastTimer: number | undefined;

function getSystemTheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getThemePreference(): ThemePreference {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function applyThemeFromPreference(pref: ThemePreference): void {
  const resolved = pref === 'system' ? getSystemTheme() : pref;
  if (resolved === 'dark') {
    document.documentElement.setAttribute('theme-mode', 'dark');
  } else {
    document.documentElement.removeAttribute('theme-mode');
  }
  document.documentElement.style.colorScheme = resolved;
  syncThemeUi(pref);
}

function syncThemeUi(pref: ThemePreference): void {
  document.querySelectorAll<HTMLElement>('[data-theme-icon]').forEach((icon) => {
    icon.toggleAttribute('hidden', icon.dataset.themeIcon !== pref);
  });
  document.querySelectorAll<HTMLElement>('[data-set-theme]').forEach((btn) => {
    const active = btn.dataset.setTheme === pref;
    btn.setAttribute('aria-checked', String(active));
    btn.dataset.active = String(active);
  });
}

async function setThemeWithTransition(
  pref: ThemePreference,
  origin?: { x: number; y: number },
): Promise<void> {
  localStorage.setItem(THEME_STORAGE_KEY, pref);
  const resolvedNext = pref === 'system' ? getSystemTheme() : pref;
  const wasDark = document.documentElement.getAttribute('theme-mode') === 'dark';
  const willDark = resolvedNext === 'dark';

  const canTransition =
    origin &&
    wasDark !== willDark &&
    typeof document.startViewTransition === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

  if (!canTransition) {
    applyThemeFromPreference(pref);
    return;
  }

  const { x, y } = origin;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`];

  const transition = document.startViewTransition(() => {
    applyThemeFromPreference(pref);
  });

  document.documentElement.dataset.themeTransitioning = 'true';
  try {
    await transition.ready;

    document.documentElement.animate(
      { clipPath: willDark ? clipPath.toReversed() : clipPath },
      {
        duration: 300,
        easing: 'ease-in',
        pseudoElement: `::view-transition-${willDark ? 'old' : 'new'}(root)`,
      },
    );

    await transition.finished;
  } finally {
    delete document.documentElement.dataset.themeTransitioning;
  }
}

function showToast(message: string): void {
  const toast = document.getElementById('kb-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.dataset.visible = 'true';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.dataset.visible = 'false';
  }, 2000);
}

function initDropdowns(signal: AbortSignal): void {
  const dropdowns = Array.from(document.querySelectorAll<HTMLElement>('[data-dropdown]'));

  const closeAll = (except?: HTMLElement) => {
    for (const dd of dropdowns) {
      if (dd === except) continue;
      dd.dataset.open = 'false';
      const trigger = dd.querySelector<HTMLElement>('[data-dropdown-trigger]');
      const menu = dd.querySelector<HTMLElement>('[data-dropdown-menu]');
      trigger?.setAttribute('aria-expanded', 'false');
      menu?.setAttribute('hidden', '');
    }
  };

  for (const dd of dropdowns) {
    const trigger = dd.querySelector<HTMLElement>('[data-dropdown-trigger]');
    const menu = dd.querySelector<HTMLElement>('[data-dropdown-menu]');
    if (!trigger || !menu) continue;

    trigger.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
        const willOpen = dd.dataset.open !== 'true';
        closeAll(willOpen ? dd : undefined);
        dd.dataset.open = String(willOpen);
        trigger.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) menu.removeAttribute('hidden');
        else menu.setAttribute('hidden', '');
      },
      { signal },
    );

    menu.addEventListener(
      'click',
      (e) => {
        const target = e.target instanceof HTMLElement ? e.target : null;
        if (target?.closest('a, button')) {
          closeAll();
        }
      },
      { signal },
    );
  }

  document.addEventListener('click', () => closeAll(), { signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') closeAll();
    },
    { signal },
  );
}

function initThemeControls(signal: AbortSignal): void {
  applyThemeFromPreference(getThemePreference());

  document.querySelectorAll<HTMLElement>('[data-set-theme]').forEach((btn) => {
    btn.addEventListener(
      'click',
      (e) => {
        const val = btn.dataset.setTheme;
        if (val !== 'light' && val !== 'dark' && val !== 'system') return;
        void setThemeWithTransition(val, e.clientX ? { x: e.clientX, y: e.clientY } : undefined);
      },
      { signal },
    );
  });

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener(
    'change',
    () => {
      if (getThemePreference() === 'system') applyThemeFromPreference('system');
    },
    { signal },
  );
}

function initSidebarControls(signal: AbortSignal): void {
  const drawer = document.getElementById('kb-sidebar-drawer');
  const openBtn = document.querySelector<HTMLElement>('[data-open-sidebar]');
  const closeBtns = document.querySelectorAll<HTMLElement>('[data-close-sidebar]');

  const setDrawer = (open: boolean) => {
    if (!drawer) return;
    drawer.dataset.open = String(open);
    if (open) {
      drawer.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
    } else {
      drawer.setAttribute('hidden', '');
      document.body.style.overflow = '';
    }
  };

  openBtn?.addEventListener('click', () => setDrawer(true), { signal });
  closeBtns.forEach((btn) => btn.addEventListener('click', () => setDrawer(false), { signal }));

  // Live sidebar filter across both desktop and mobile sidebar instances
  document.querySelectorAll<HTMLInputElement>('[data-sidebar-filter]').forEach((input) => {
    const scope = input.closest('[data-sidebar-root]');
    if (!scope) return;
    const links = Array.from(scope.querySelectorAll<HTMLElement>('[data-sidebar-item]'));
    const groups = Array.from(
      scope.querySelectorAll<HTMLDetailsElement>('details[data-sidebar-group]'),
    );

    input.addEventListener(
      'input',
      () => {
        const q = input.value.trim().toLowerCase();
        if (!q) {
          links.forEach((el) => el.removeAttribute('hidden'));
          groups.forEach((g) => {
            g.removeAttribute('hidden');
            if (g.dataset.defaultOpen !== undefined) {
              g.open = g.dataset.defaultOpen === 'true';
            }
          });
          return;
        }

        groups.forEach((g) => {
          g.open = true;
        });

        links.forEach((el) => {
          const label = (el.dataset.sidebarLabel || el.textContent || '').toLowerCase();
          if (label.includes(q)) el.removeAttribute('hidden');
          else el.setAttribute('hidden', '');
        });

        // Hide empty collapsible groups bottom-up
        groups.toReversed().forEach((g) => {
          const selfLabel = (g.dataset.sidebarLabel || '').toLowerCase();
          const hasVisibleChild = Boolean(g.querySelector('[data-sidebar-item]:not([hidden])'));
          if (hasVisibleChild || selfLabel.includes(q)) {
            g.removeAttribute('hidden');
          } else {
            g.setAttribute('hidden', '');
          }
        });
      },
      { signal },
    );
  });

  // Scroll active link into view on desktop sidebar load
  const activeLink = document.querySelector<HTMLElement>(
    '.kb-desktop-sidebar [aria-current="page"]',
  );
  if (activeLink) {
    activeLink.scrollIntoView({ block: 'nearest' });
  }
}

function initTocAndProgress(signal: AbortSignal): void {
  const progressBar = document.getElementById('kb-reading-progress');
  const article = document.getElementById('kb-article-body');

  if (progressBar && article) {
    const updateProgress = () => {
      const rect = article.getBoundingClientRect();
      const total = Math.max(1, article.offsetHeight - window.innerHeight * 0.65);
      const passed = Math.max(0, -rect.top + 96);
      const ratio = Math.min(1, passed / total);
      progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true, signal });
    window.addEventListener('resize', updateProgress, { passive: true, signal });
  }

  const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-toc-link]'));
  if (tocLinks.length === 0) return;

  const headingIds = tocLinks
    .map((l) => decodeURIComponent(l.getAttribute('href')?.slice(1) || ''))
    .filter(Boolean);
  const headings = headingIds
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => el !== null);

  if (headings.length === 0) return;

  const setActive = (id: string) => {
    for (const link of tocLinks) {
      const targetId = decodeURIComponent(link.getAttribute('href')?.slice(1) || '');
      link.dataset.active = targetId === id ? 'true' : 'false';
    }
  };

  setActive(headings[0].id);

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .toSorted((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length > 0) {
        setActive(visible[0].target.id);
      }
    },
    { rootMargin: '-88px 0px -68% 0px', threshold: [0, 1] },
  );

  headings.forEach((h) => observer.observe(h));
  signal.addEventListener('abort', () => observer.disconnect());
}

function initCopyAndLightbox(signal: AbortSignal): void {
  const copiedLabel = document.documentElement.dataset.kbCopied || 'COPIED';
  const copyLabel = document.documentElement.dataset.kbCopy || 'COPY';
  const linkCopiedMsg = document.documentElement.dataset.kbLinkCopied || 'LINK COPIED';

  document.querySelectorAll<HTMLButtonElement>('[data-code-copy]').forEach((btn) => {
    btn.addEventListener(
      'click',
      async () => {
        const block = btn.closest('.kb-code-block');
        const code = block?.querySelector('pre')?.textContent || '';
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code);
          btn.textContent = copiedLabel.toUpperCase();
          btn.dataset.copied = 'true';
          window.setTimeout(() => {
            btn.textContent = copyLabel.toUpperCase();
            delete btn.dataset.copied;
          }, 1800);
        } catch {
          // ignore clipboard denial
        }
      },
      { signal },
    );
  });

  document.querySelectorAll<HTMLAnchorElement>('[data-copy-anchor]').forEach((anchor) => {
    anchor.addEventListener(
      'click',
      async () => {
        const hash = anchor.getAttribute('href') || '';
        const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
        try {
          await navigator.clipboard.writeText(fullUrl);
          showToast(linkCopiedMsg);
        } catch {
          // ignore
        }
      },
      { signal },
    );
  });

  document.querySelectorAll<HTMLElement>('[data-copy-page-link]').forEach((btn) => {
    btn.addEventListener(
      'click',
      async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          showToast(linkCopiedMsg);
        } catch {
          // ignore
        }
      },
      { signal },
    );
  });

  document.querySelectorAll<HTMLElement>('[data-back-to-top]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      { signal },
    );
  });

  // Image lightbox
  const lightbox = document.getElementById('kb-lightbox');
  const rawLightboxImg = document.getElementById('kb-lightbox-img');
  const lightboxImg = rawLightboxImg instanceof HTMLImageElement ? rawLightboxImg : null;
  const lightboxCaption = document.getElementById('kb-lightbox-caption');

  if (lightbox && lightboxImg) {
    const closeLightbox = () => {
      lightbox.dataset.open = 'false';
      lightbox.setAttribute('hidden', '');
      document.body.style.overflow = '';
    };

    document.querySelectorAll<HTMLImageElement>('[data-lightbox-img]').forEach((img) => {
      img.addEventListener(
        'click',
        () => {
          lightboxImg.src = img.currentSrc || img.src;
          lightboxImg.alt = img.alt || '';
          if (lightboxCaption) {
            lightboxCaption.textContent = img.alt || 'PREVIEW';
          }
          lightbox.dataset.open = 'true';
          lightbox.removeAttribute('hidden');
          document.body.style.overflow = 'hidden';
        },
        { signal },
      );
    });

    lightbox.querySelectorAll<HTMLElement>('[data-close-lightbox]').forEach((el) => {
      el.addEventListener('click', closeLightbox, { signal });
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && lightbox.dataset.open === 'true') closeLightbox();
      },
      { signal },
    );
  }
}

function initKnowledgeExplorer(signal: AbortSignal): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-explorer-tab]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-explorer-panel]'));
  const filterInput = document.querySelector<HTMLInputElement>('[data-explorer-filter]');
  if (tabs.length === 0 || panels.length === 0) return;

  const applyFilter = () => {
    const query = filterInput ? filterInput.value.trim().toLowerCase() : '';
    const activePanel = panels.find((p) => !p.hasAttribute('hidden'));
    if (!activePanel) return;

    const groups = Array.from(activePanel.querySelectorAll<HTMLElement>('[data-explorer-group]'));
    for (const group of groups) {
      const groupLabel = (group.dataset.groupLabel || '').toLowerCase();
      const items = Array.from(group.querySelectorAll<HTMLElement>('[data-explorer-item]'));
      if (!query) {
        group.removeAttribute('hidden');
        items.forEach((it) => it.removeAttribute('hidden'));
        continue;
      }

      const groupMatches = groupLabel.includes(query);
      let visibleCount = 0;
      for (const item of items) {
        const label = (item.dataset.itemLabel || item.textContent || '').toLowerCase();
        if (groupMatches || label.includes(query)) {
          item.removeAttribute('hidden');
          visibleCount += 1;
        } else {
          item.setAttribute('hidden', '');
        }
      }
      group.toggleAttribute('hidden', visibleCount === 0);
    }
  };

  tabs.forEach((tab) => {
    tab.addEventListener(
      'click',
      () => {
        const target = tab.dataset.explorerTab;
        tabs.forEach((t) =>
          t.setAttribute('aria-selected', String(t.dataset.explorerTab === target)),
        );
        panels.forEach((p) => p.toggleAttribute('hidden', p.dataset.explorerPanel !== target));
        applyFilter();
      },
      { signal },
    );
  });

  filterInput?.addEventListener('input', applyFilter, { signal });
}

function initScrollReveals(signal: AbortSignal): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-scroll-reveal]'));
  if (elements.length === 0) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        const el = entry.target;
        observer.unobserve(el);
        const delay = Math.min(Number(el.dataset.revealDelay || 0), 4) * 55;
        el.animate(
          [
            { opacity: 0.15, transform: 'translateY(16px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: 420,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          },
        );
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -32px 0px' },
  );

  for (const el of elements) {
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) continue;
    observer.observe(el);
  }

  signal.addEventListener('abort', () => observer.disconnect());
}

function initArchiveGridBackground(signal: AbortSignal): void {
  const host = document.querySelector<HTMLElement>('[data-archive-grid-host]');
  if (!host) return;
  const dispose = mountArchiveGrid(host);
  signal.addEventListener('abort', dispose);
}

function bootPage(): void {
  pageAbortController?.abort();
  pageAbortController = new AbortController();
  const { signal } = pageAbortController;

  initThemeControls(signal);
  initDropdowns(signal);
  initSearchModal(signal);
  initSidebarControls(signal);
  initTocAndProgress(signal);
  initCopyAndLightbox(signal);
  initKnowledgeExplorer(signal);
  initScrollReveals(signal);
  initArchiveGridBackground(signal);
}

let interactionsRegistered = false;

let bootedCurrentPage = false;

function handlePageLoad(): void {
  if (bootedCurrentPage) return;
  bootedCurrentPage = true;
  bootPage();
}

export function initInteractions(): void {
  if (interactionsRegistered) return;
  interactionsRegistered = true;
  initNavigationProgress();
  document.addEventListener('astro:page-load', handlePageLoad);
  document.addEventListener('astro:before-swap', () => {
    bootedCurrentPage = false;
    pageAbortController?.abort();
    pageAbortController = null;
  });
  document.addEventListener('astro:after-swap', () => {
    applyThemeFromPreference(getThemePreference());
  });
}
