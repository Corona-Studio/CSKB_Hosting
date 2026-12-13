import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CollectionEntry } from 'astro:content';

export type LocaleCode = 'zhCN' | 'enUS' | 'zhTW' | 'ruRU';

export interface HeroAction {
  text: string;
  link: string;
}

export interface FeatureItem {
  icon: string;
  title: string;
  details: string;
}

export interface EcosystemLink {
  title: string;
  link: string;
  tag: string;
}

export interface LocaleConfig {
  code: LocaleCode;
  bcp47: string;
  label: string;
  shortLabel: string;
  siteTitle: string;
  description: string;
  hero: {
    badge: string;
    displayTop: string;
    displayBottom: string;
    subtitle: string;
    primaryCta: HeroAction;
    secondaryCta: HeroAction;
    repoCta: HeroAction;
    quickTopics: { label: string; link: string }[];
  };
  features: FeatureItem[];
  ecosystemTitle: string;
  ecosystemLinks: EcosystemLink[];
  ui: Record<string, string>;
}

export interface LocalesMeta {
  defaultLocale: LocaleCode;
  locales: Record<LocaleCode, LocaleConfig>;
}

export interface NavItem {
  text: string;
  link?: string;
  items?: NavItem[];
}

export interface SidebarItem {
  text: string;
  link?: string;
  icon?: string;
  description?: string;
  collapsed?: boolean;
  badge?: string;
  items?: SidebarItem[];
}

export interface NavigationMeta {
  nav: NavItem[];
  sidebar: SidebarItem[];
}

export interface TeamMember {
  id: string;
  avatar: string;
  github: string;
  name: Record<LocaleCode, string>;
  role: Record<LocaleCode, string>;
}

export interface TeamMeta {
  title: Record<LocaleCode, string>;
  lead: Record<LocaleCode, string>;
  members: TeamMember[];
}

export interface FriendLinkItem {
  title: string;
  link: string;
  desc: string;
  tag?: string;
}

export interface LinksMeta {
  friendLinks: FriendLinkItem[];
  sponsors: FriendLinkItem[];
}

export interface FlatNavLink {
  text: string;
  link: string;
  section?: string;
}

export interface BreadcrumbItem {
  text: string;
  link?: string;
}

export const LOCALE_CODES: LocaleCode[] = ['zhCN', 'enUS', 'zhTW', 'ruRU'];

const META_DIR = path.resolve(process.cwd(), 'docs/meta');

function loadJsonMeta<T extends object>(filename: string, guard: (val: unknown) => val is T): T {
  const fullPath = path.join(META_DIR, filename);
  const parsed: unknown = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  if (!guard(parsed)) {
    throw new Error(`Invalid metadata schema in ${filename}`);
  }
  return parsed;
}

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function isLocalesMeta(val: unknown): val is LocalesMeta {
  return isObject(val) && 'defaultLocale' in val && isObject(val.locales);
}

function isNavigationMetaMap(val: unknown): val is Record<LocaleCode, NavigationMeta> {
  return isObject(val) && 'zhCN' in val && 'enUS' in val && 'zhTW' in val && 'ruRU' in val;
}

function isTeamMeta(val: unknown): val is TeamMeta {
  return isObject(val) && Array.isArray(val.members) && isObject(val.title);
}

function isLinksMeta(val: unknown): val is LinksMeta {
  return isObject(val) && Array.isArray(val.friendLinks) && Array.isArray(val.sponsors);
}

export const localesMeta = loadJsonMeta('locales.json', isLocalesMeta);
export const navigationMeta = loadJsonMeta('navigation.json', isNavigationMetaMap);
export const teamMeta = loadJsonMeta('team.json', isTeamMeta);
export const linksMeta = loadJsonMeta('links.json', isLinksMeta);

export function isLocaleCode(value: string | undefined): value is LocaleCode {
  return value === 'zhCN' || value === 'enUS' || value === 'zhTW' || value === 'ruRU';
}

export function getLocaleConfig(locale: LocaleCode): LocaleConfig {
  return localesMeta.locales[locale] ?? localesMeta.locales[localesMeta.defaultLocale];
}

export function getNavigation(locale: LocaleCode): NavigationMeta {
  return navigationMeta[locale] ?? navigationMeta[localesMeta.defaultLocale];
}

/**
 * Maps a content entry ID (e.g. `zhCN/guide/index` or `zhCN/geula`)
 * to its canonical clean URL (`/zhCN/guide/` or `/zhCN/geula`).
 */
export function entryIdToUrl(id: string): string {
  const clean = id.replace(/\.md$/i, '').replace(/^\/+/, '');
  if (clean.endsWith('/index')) {
    return `/${clean.slice(0, -'index'.length)}`;
  }
  return `/${clean}`;
}

/**
 * Maps a content entry ID to its `[locale, slug]` Astro route parameters.
 */
export function entryIdToParams(id: string): { locale: string; slug: string } {
  const clean = id.replace(/\.md$/i, '').replace(/^\/+/, '');
  const slashIndex = clean.indexOf('/');
  const locale = slashIndex === -1 ? clean : clean.slice(0, slashIndex);
  let rest = slashIndex === -1 ? '' : clean.slice(slashIndex + 1);
  if (rest === 'index') {
    rest = '';
  } else if (rest.endsWith('/index')) {
    rest = rest.slice(0, -'/index'.length);
  }
  return { locale, slug: rest };
}

/**
 * Normalizes a route path for comparisons (strips trailing slash and `/index`).
 */
export function normalizeRoute(url: string): string {
  const withoutQuery = url
    .split('#')[0]
    .split('?')[0]
    .replace(/\.html$/i, '');
  let clean = withoutQuery.replace(/\/index$/i, '');
  if (clean.length > 1 && clean.endsWith('/')) {
    clean = clean.slice(0, -1);
  }
  return clean || '/';
}

export function extractDocTitle(entry: CollectionEntry<'docs'>): string {
  if (entry.data.title) return entry.data.title;
  const body = entry.body ?? '';
  const headingMatch = body.match(/^#\s+(.+)$/m);
  if (headingMatch) {
    return headingMatch[1].replace(/[`*_~]/g, '').trim();
  }
  const { slug } = entryIdToParams(entry.id);
  const lastSegment = slug.split('/').pop() || entry.id;
  return lastSegment;
}

export function extractDocDescription(entry: CollectionEntry<'docs'>, fallback = ''): string {
  if (entry.data.description) return entry.data.description;
  const body = entry.body ?? '';
  const lines = body.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (
      !line ||
      line.startsWith('#') ||
      line.startsWith(':::') ||
      line.startsWith('[[') ||
      line.startsWith('```') ||
      line.startsWith('---') ||
      line.startsWith('>') ||
      line.startsWith('!') ||
      line.startsWith('<') ||
      line.startsWith('`@use')
    ) {
      continue;
    }
    const stripped = line
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*_~]+/g, '')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (stripped.length >= 12) {
      return stripped.length > 160 ? `${stripped.slice(0, 157)}…` : stripped;
    }
  }
  return fallback;
}

export function estimateReadingStats(body: string | undefined): {
  words: number;
  minutes: number;
  isEmpty: boolean;
} {
  if (!body) return { words: 0, minutes: 1, isEmpty: true };
  const cleaned = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#+\s+.*$/gm, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/:::\s*\w*/g, ' ')
    .replace(/\[\[toc\]\]/gi, ' ')
    .trim();

  const cjkChars = (cleaned.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) || []).length;
  const nonCjkWords = cleaned
    .replace(/[\u4E00-\u9FFF\u3400-\u4DBF]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  const totalUnits = cjkChars + nonCjkWords;
  const minutes = Math.max(1, Math.ceil(cjkChars / 380 + nonCjkWords / 210));
  return {
    words: totalUnits,
    minutes,
    isEmpty: totalUnits < 6,
  };
}

export function flattenSidebar(items: SidebarItem[], sectionTitle?: string): FlatNavLink[] {
  const result: FlatNavLink[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const currentSection = sectionTitle ?? item.text;
    if (item.link) {
      const normalized = normalizeRoute(item.link);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        result.push({
          text: item.text,
          link: item.link,
          section: currentSection,
        });
      }
    }
    if (item.items && item.items.length > 0) {
      for (const child of flattenSidebar(item.items, currentSection)) {
        const normalized = normalizeRoute(child.link);
        if (!seen.has(normalized)) {
          seen.add(normalized);
          result.push(child);
        }
      }
    }
  }
  return result;
}

export function getPrevNextLinks(
  sidebar: SidebarItem[],
  currentUrl: string,
): { prev: FlatNavLink | null; next: FlatNavLink | null } {
  const flat = flattenSidebar(sidebar);
  const currentNorm = normalizeRoute(currentUrl);
  const idx = flat.findIndex((item) => normalizeRoute(item.link) === currentNorm);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? flat[idx - 1] : null,
    next: idx < flat.length - 1 ? flat[idx + 1] : null,
  };
}

export function findBreadcrumbs(items: SidebarItem[], targetUrl: string): BreadcrumbItem[] | null {
  const targetNorm = normalizeRoute(targetUrl);
  for (const item of items) {
    const matchesSelf = item.link && normalizeRoute(item.link) === targetNorm;
    if (matchesSelf) {
      return [{ text: item.text, link: item.link }];
    }
    if (item.items && item.items.length > 0) {
      const childTrail = findBreadcrumbs(item.items, targetUrl);
      if (childTrail) {
        return [{ text: item.text, link: item.link }, ...childTrail];
      }
    }
  }
  return null;
}

export function sidebarContainsActive(item: SidebarItem, currentUrl: string): boolean {
  const targetNorm = normalizeRoute(currentUrl);
  if (item.link && normalizeRoute(item.link) === targetNorm) return true;
  if (item.items) {
    return item.items.some((child) => sidebarContainsActive(child, currentUrl));
  }
  return false;
}

export function countSidebarDocs(item: SidebarItem): number {
  const links = new Set<string>();
  const walk = (node: SidebarItem) => {
    if (node.link) links.add(normalizeRoute(node.link));
    if (node.items) node.items.forEach(walk);
  };
  walk(item);
  return links.size;
}

export function getFirstSidebarLink(item: SidebarItem): string | undefined {
  if (item.link) return item.link;
  if (item.items) {
    for (const child of item.items) {
      const found = getFirstSidebarLink(child);
      if (found) return found;
    }
  }
  return undefined;
}

let cachedGitTimestamps: Map<string, string> | null = null;

/**
 * Reads the latest commit ISO timestamp for every file inside `docs/content/`
 * in a single `git log` invocation.
 */
export function getGitLastUpdatedMap(): Map<string, string> {
  if (cachedGitTimestamps) return cachedGitTimestamps;
  const map = new Map<string, string>();
  const docsDir = path.resolve(process.cwd(), 'docs');

  try {
    const raw = execSync('git log --format=__CSKB_COMMIT__%cI --name-only', {
      cwd: docsDir,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let currentDate = '';
    for (const line of raw.split(/\r?\n/)) {
      if (line.startsWith('__CSKB_COMMIT__')) {
        currentDate = line.slice('__CSKB_COMMIT__'.length).trim();
      } else if (currentDate && line) {
        const normalized = line.replace(/^content\//, '');
        if (/^(zhCN|enUS|zhTW|ruRU)\/.*\.md$/i.test(normalized)) {
          const id = normalized.replace(/\.md$/i, '');
          if (!map.has(id)) {
            map.set(id, currentDate);
          }
        }
      }
    }
  } catch {
    // Graceful fallback when git history is unavailable (e.g. shallow tarball build)
  }

  cachedGitTimestamps = map;
  return map;
}

export function getDocLastUpdated(entryId: string): string | null {
  const map = getGitLastUpdatedMap();
  const iso = map.get(entryId);
  if (!iso) {
    const fullPath = path.resolve(process.cwd(), 'docs/content', `${entryId}.md`);
    try {
      const stat = fs.statSync(fullPath);
      return stat.mtime.toISOString();
    } catch {
      return null;
    }
  }
  return iso;
}

export function formatIsoDate(iso: string | null, bcp47: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(bcp47, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export interface LocaleSwitchTarget {
  code: LocaleCode;
  label: string;
  shortLabel: string;
  href: string;
  hasTranslation: boolean;
}

/**
 * Resolves the best target URL for each supported locale from the current page.
 */
export function resolveLocaleSwitches(
  currentUrl: string,
  availableEntries: CollectionEntry<'docs'>[],
): LocaleSwitchTarget[] {
  const norm = normalizeRoute(currentUrl);
  const routeSet = new Map<string, string>();
  for (const entry of availableEntries) {
    const url = entryIdToUrl(entry.id);
    routeSet.set(normalizeRoute(url), url);
  }

  // Extract locale prefix & relative slug
  const match = norm.match(/^\/(zhCN|enUS|zhTW|ruRU)(\/.*)?$/);
  const relativePath = match ? match[2] || '' : '';

  return LOCALE_CODES.map((code) => {
    const cfg = getLocaleConfig(code);
    if (!relativePath) {
      return {
        code,
        label: cfg.label,
        shortLabel: cfg.shortLabel,
        href: `/${code}/`,
        hasTranslation: true,
      };
    }

    // Special mapping between zhCN `/guide/team` and `/{locale}/team`
    let candidateRel = relativePath;
    if (relativePath === '/guide/team' && code !== 'zhCN') {
      candidateRel = '/team';
    } else if (relativePath === '/team' && code === 'zhCN') {
      candidateRel = '/guide/team';
    }

    const candidateNorm = normalizeRoute(`/${code}${candidateRel}`);
    const matchedUrl = routeSet.get(candidateNorm);

    return {
      code,
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      href: matchedUrl ?? `/${code}/`,
      hasTranslation: Boolean(matchedUrl),
    };
  });
}

export interface RecentDocSummary {
  title: string;
  description: string;
  url: string;
  section: string;
  updatedIso: string;
  updatedLabel: string;
  readingMinutes: number;
}

export function getRecentLocaleDocs(
  entries: CollectionEntry<'docs'>[],
  locale: LocaleCode,
  limit = 6,
): RecentDocSummary[] {
  const cfg = getLocaleConfig(locale);
  const sidebar = getNavigation(locale).sidebar;

  return entries
    .filter((entry) => {
      if (!entry.id.startsWith(`${locale}/`)) return false;
      if (entry.data.status === 'wip') return false;
      if (entry.data.layout === 'team' || entry.data.layout === 'links') return false;
      return !estimateReadingStats(entry.body).isEmpty;
    })
    .map((entry) => {
      const url = entryIdToUrl(entry.id);
      const crumbs = findBreadcrumbs(sidebar, url);
      const section = crumbs && crumbs.length > 0 ? crumbs[0].text : locale;
      const updatedIso = getDocLastUpdated(entry.id) ?? '';
      const updatedLabel = formatIsoDate(updatedIso, cfg.bcp47) ?? '';
      const stats = estimateReadingStats(entry.body);
      return {
        title: extractDocTitle(entry),
        description: extractDocDescription(entry),
        url,
        section,
        updatedIso,
        updatedLabel,
        readingMinutes: stats.minutes,
      };
    })
    .toSorted((a, b) => b.updatedIso.localeCompare(a.updatedIso))
    .slice(0, limit);
}

export interface ExplorerLinkItem {
  text: string;
  link: string;
  badge?: string;
}

export interface ExplorerSubGroup {
  title: string;
  link?: string;
  items: ExplorerLinkItem[];
}

export function buildExplorerGroups(track: SidebarItem): ExplorerSubGroup[] {
  if (!track.items || track.items.length === 0) {
    return track.link
      ? [
          {
            title: track.text,
            link: track.link,
            items: [{ text: track.text, link: track.link, badge: track.badge }],
          },
        ]
      : [];
  }

  const groups: ExplorerSubGroup[] = [];
  const rootItems: ExplorerLinkItem[] = [];

  const collectLeaves = (items: SidebarItem[]): ExplorerLinkItem[] => {
    const out: ExplorerLinkItem[] = [];
    for (const child of items) {
      if (child.link) {
        out.push({ text: child.text, link: child.link, badge: child.badge });
      }
      if (child.items && child.items.length > 0) {
        out.push(...collectLeaves(child.items));
      }
    }
    return out;
  };

  for (const child of track.items) {
    if (child.items && child.items.length > 0) {
      const leaves: ExplorerLinkItem[] = [];
      if (child.link) {
        leaves.push({ text: child.text, link: child.link, badge: child.badge });
      }
      leaves.push(...collectLeaves(child.items));
      groups.push({
        title: child.text,
        link: child.link,
        items: leaves,
      });
    } else if (child.link) {
      rootItems.push({ text: child.text, link: child.link, badge: child.badge });
    }
  }

  if (rootItems.length > 0) {
    groups.unshift({
      title: track.text,
      link: track.link,
      items: rootItems,
    });
  }

  return groups;
}
