interface SearchHit {
  url: string;
  title: string;
  excerpt: string;
  locale: string;
  section?: string;
}

interface PagefindModule {
  init?: () => Promise<void>;
  options?: (opts: Record<string, unknown>) => Promise<void>;
  search: (
    term: string,
    opts?: { filters?: Record<string, string> },
  ) => Promise<{
    results: Array<{
      data: () => Promise<{
        url: string;
        meta?: { title?: string };
        excerpt?: string;
        filters?: { locale?: string[] };
      }>;
    }>;
  }>;
}

interface JsonIndexEntry {
  url: string;
  locale: string;
  title: string;
  description: string;
  section: string;
  excerpt: string;
}

const RECENT_STORAGE_KEY = 'cskb:recent-searches';
let pagefindPromise: Promise<PagefindModule | null> | null = null;
let jsonIndexPromise: Promise<JsonIndexEntry[]> | null = null;

function isPagefindModule(val: unknown): val is PagefindModule {
  return (
    typeof val === 'object' && val !== null && 'search' in val && typeof val.search === 'function'
  );
}

async function loadPagefind(): Promise<PagefindModule | null> {
  if (!pagefindPromise) {
    pagefindPromise = (async () => {
      try {
        const pfUrl = '/pagefind/pagefind.js';
        const mod: unknown = await import(/* @vite-ignore */ pfUrl);
        if (!isPagefindModule(mod)) return null;
        await mod.options?.({ excerptLength: 24 });
        await mod.init?.();
        return mod;
      } catch {
        return null;
      }
    })();
  }
  return pagefindPromise;
}

async function loadJsonIndex(): Promise<JsonIndexEntry[]> {
  if (!jsonIndexPromise) {
    jsonIndexPromise = fetch('/index.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: { docs?: JsonIndexEntry[] } | JsonIndexEntry[]) =>
        Array.isArray(data) ? data : (data.docs ?? []),
      )
      .catch(() => []);
  }
  return jsonIndexPromise;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function highlightTerm(text: string, term: string): string {
  const safe = escapeHtml(text);
  const tokens = term
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (tokens.length === 0) return safe;
  const re = new RegExp(`(${tokens.join('|')})`, 'gi');
  return safe.replace(re, '<mark>$1</mark>');
}

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): void {
  const clean = term.trim();
  if (!clean) return;
  try {
    const prev = readRecentSearches().filter((x) => x !== clean);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify([clean, ...prev].slice(0, 6)));
  } catch {
    // ignore storage quota errors
  }
}

export function initSearchModal(signal: AbortSignal): void {
  const modal = document.getElementById('kb-search-modal');
  const rawInput = document.getElementById('kb-search-input');
  const input = rawInput instanceof HTMLInputElement ? rawInput : null;
  const resultsHost = document.getElementById('kb-search-results');
  const scopeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-search-scope]'),
  );
  const currentLocale = document.documentElement.dataset.kbLocale || 'zhCN';

  if (!modal || !input || !resultsHost) return;

  let scope: 'current' | 'all' = 'current';
  let activeIndex = -1;
  let debounceTimer: number | undefined;
  let lastTrigger: HTMLElement | null = null;
  let searchSeq = 0;

  const setScope = (next: 'current' | 'all') => {
    scope = next;
    for (const btn of scopeButtons) {
      const pressed = btn.dataset.searchScope === next;
      btn.setAttribute('aria-pressed', String(pressed));
    }
    void runQuery(input.value);
  };

  const renderRecent = () => {
    const recent = readRecentSearches();
    const recentLabel = modal.dataset.recentLabel || 'Recent';
    if (recent.length === 0) {
      resultsHost.innerHTML = `<div class="kb-search-empty">${escapeHtml(modal.dataset.emptyHint || '')}</div>`;
      return;
    }
    resultsHost.innerHTML = `
      <div class="kb-search-recent">
        <p class="m-kicker mb-3">${escapeHtml(recentLabel)}</p>
        <div class="flex flex-wrap gap-2">
          ${recent
            .map(
              (term) =>
                `<button type="button" class="kb-recent-chip" data-recent-query="${escapeHtml(term)}">${escapeHtml(term)}</button>`,
            )
            .join('')}
        </div>
      </div>
    `;
  };

  const renderHits = (hits: SearchHit[], devFallback: boolean) => {
    activeIndex = hits.length > 0 ? 0 : -1;
    if (hits.length === 0) {
      resultsHost.innerHTML = `<div class="kb-search-empty">${escapeHtml(modal.dataset.noResults || 'No results')}</div>`;
      return;
    }
    const modeNote = devFallback
      ? `<div class="kb-search-mode-note m-kicker">${escapeHtml(modal.dataset.devFallback || 'INDEX FALLBACK')}</div>`
      : '';

    resultsHost.innerHTML =
      modeNote +
      hits
        .map(
          (hit, idx) => `
          <a href="${escapeHtml(hit.url)}"
             class="kb-search-hit"
             data-search-hit="${idx}"
             data-active="${idx === 0 ? 'true' : 'false'}">
            <div class="kb-search-hit-meta">
              <span class="kb-search-hit-locale">${escapeHtml(hit.locale)}</span>
              ${hit.section ? `<span class="m-kicker">${escapeHtml(hit.section)}</span>` : ''}
            </div>
            <div class="kb-search-hit-title">${escapeHtml(hit.title)}</div>
            <div class="kb-search-hit-excerpt">${hit.excerpt}</div>
          </a>`,
        )
        .join('');
  };

  const updateActiveHit = (nextIdx: number) => {
    const items = Array.from(resultsHost.querySelectorAll<HTMLAnchorElement>('[data-search-hit]'));
    if (items.length === 0) return;
    activeIndex = (nextIdx + items.length) % items.length;
    items.forEach((el, i) => {
      el.dataset.active = i === activeIndex ? 'true' : 'false';
      if (i === activeIndex) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  const runQuery = async (rawQuery: string) => {
    const query = rawQuery.trim();
    const mySeq = ++searchSeq;
    if (!query) {
      renderRecent();
      return;
    }

    const pf = await loadPagefind();
    if (mySeq !== searchSeq) return;

    if (pf) {
      const searchOpts = scope === 'current' ? { filters: { locale: currentLocale } } : undefined;
      const res = await pf.search(query, searchOpts);
      if (mySeq !== searchSeq) return;
      const top = res.results.slice(0, 14);
      const dataList = await Promise.all(top.map((r) => r.data()));
      if (mySeq !== searchSeq) return;

      const hits: SearchHit[] = dataList.map((d) => {
        const cleanUrl = d.url.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
        const locMatch = cleanUrl.match(/^\/(zhCN|enUS|zhTW|ruRU)\//);
        return {
          url: cleanUrl,
          title: d.meta?.title || cleanUrl,
          excerpt: d.excerpt || '',
          locale: d.filters?.locale?.[0] || (locMatch ? locMatch[1] : currentLocale),
        };
      });
      renderHits(hits, false);
      return;
    }

    // Fallback over /index.json (dev server or when Pagefind bundle is absent)
    const entries = await loadJsonIndex();
    if (mySeq !== searchSeq) return;
    const qLower = query.toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);

    const scored = entries
      .filter((entry) => scope === 'all' || entry.locale === currentLocale)
      .map((entry) => {
        const hay =
          `${entry.title} ${entry.section} ${entry.description} ${entry.excerpt}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return null;
        let score = 0;
        if (entry.title.toLowerCase().includes(qLower)) score += 10;
        if (entry.section.toLowerCase().includes(qLower)) score += 4;
        if (entry.description.toLowerCase().includes(qLower)) score += 2;
        return { entry, score };
      })
      .filter((x): x is { entry: JsonIndexEntry; score: number } => x !== null)
      .toSorted((a, b) => b.score - a.score)
      .slice(0, 14);

    renderHits(
      scored.map(({ entry }) => ({
        url: entry.url,
        title: entry.title,
        section: entry.section,
        locale: entry.locale,
        excerpt: highlightTerm(entry.description || entry.excerpt, query),
      })),
      true,
    );
  };

  const openModal = (initialQuery = '') => {
    lastTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modal.dataset.open = 'true';
    modal.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    if (initialQuery) {
      input.value = initialQuery;
    }
    input.focus();
    input.select();
    void runQuery(input.value);
  };

  const closeModal = () => {
    modal.dataset.open = 'false';
    modal.setAttribute('hidden', '');
    document.body.style.overflow = '';
    lastTrigger?.focus();
    lastTrigger = null;
  };

  // Trigger buttons
  document.querySelectorAll<HTMLElement>('[data-open-search]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const prefill = btn.dataset.searchPrefill || '';
        openModal(prefill);
      },
      { signal },
    );
  });

  // Hero quick-search input triggers modal immediately on focus/input
  document.querySelectorAll<HTMLInputElement>('[data-hero-search-input]').forEach((heroInput) => {
    heroInput.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key.length === 1) {
          e.preventDefault();
          const seed = e.key.length === 1 ? heroInput.value + e.key : heroInput.value;
          openModal(seed);
        }
      },
      { signal },
    );
  });

  modal.querySelectorAll<HTMLElement>('[data-close-search]').forEach((el) => {
    el.addEventListener('click', closeModal, { signal });
  });

  scopeButtons.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const next = btn.dataset.searchScope === 'all' ? 'all' : 'current';
        setScope(next);
      },
      { signal },
    );
  });

  input.addEventListener(
    'input',
    () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void runQuery(input.value);
      }, 110);
    },
    { signal },
  );

  input.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateActiveHit(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateActiveHit(activeIndex - 1);
      } else if (e.key === 'Enter') {
        const activeEl = resultsHost.querySelector<HTMLAnchorElement>(
          '[data-search-hit][data-active="true"]',
        );
        if (activeEl) {
          e.preventDefault();
          saveRecentSearch(input.value);
          closeModal();
          activeEl.click();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    },
    { signal },
  );

  resultsHost.addEventListener(
    'click',
    (e) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const chip = target?.closest<HTMLElement>('[data-recent-query]');
      if (chip) {
        const q = chip.dataset.recentQuery || '';
        input.value = q;
        input.focus();
        void runQuery(q);
        return;
      }
      const hit = target?.closest<HTMLAnchorElement>('[data-search-hit]');
      if (hit) {
        saveRecentSearch(input.value);
        closeModal();
      }
    },
    { signal },
  );

  // Global keyboard shortcuts (Cmd/Ctrl+K or /)
  window.addEventListener(
    'keydown',
    (e) => {
      const isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      const target = e.target instanceof HTMLElement ? e.target : null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isModK) {
        e.preventDefault();
        if (modal.dataset.open === 'true') closeModal();
        else openModal();
      } else if (e.key === '/' && !inEditable && modal.dataset.open !== 'true') {
        e.preventDefault();
        openModal();
      } else if (e.key === 'Escape' && modal.dataset.open === 'true') {
        e.preventDefault();
        closeModal();
      }
    },
    { signal },
  );

  signal.addEventListener('abort', () => {
    window.clearTimeout(debounceTimer);
    document.body.style.overflow = '';
  });
}
