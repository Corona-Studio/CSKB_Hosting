import { describe, expect, it } from 'vitest';
import {
  advanceProgress,
  formatRouteLabel,
  isSameDocumentHashNavigation,
  resolveLoadingLabel,
} from '../scripts/nav-progress';

describe('navigation progress helpers', () => {
  it('treats hash-only navigation on the same URL as same-document', () => {
    const base = new URL('https://kb.corona.studio/zhCN/guide/#intro');
    const nextHash = new URL('https://kb.corona.studio/zhCN/guide/#details');
    const nextPath = new URL('https://kb.corona.studio/zhCN/lxguide/startup/');
    const nextQuery = new URL('https://kb.corona.studio/zhCN/guide/?v=2');

    expect(isSameDocumentHashNavigation(base, nextHash)).toBe(true);
    expect(isSameDocumentHashNavigation(base, nextPath)).toBe(false);
    expect(isSameDocumentHashNavigation(base, nextQuery)).toBe(false);
  });

  it('resolves localized loading labels from target path or fallback locale', () => {
    expect(resolveLoadingLabel('/zhCN/guide/')).toBe('加载中');
    expect(resolveLoadingLabel('/zhTW/CMFS/')).toBe('載入中');
    expect(resolveLoadingLabel('/ruRU/projbobcat/')).toBe('ЗАГРУЗКА');
    expect(resolveLoadingLabel('/enUS/skin/')).toBe('LOADING');
    expect(resolveLoadingLabel('/', 'zhCN')).toBe('加载中');
    expect(resolveLoadingLabel('/sitemap', 'enUS')).toBe('LOADING');
  });

  it('formats and truncates route labels cleanly', () => {
    expect(formatRouteLabel('/')).toBe('/');
    expect(formatRouteLabel('/zhCN/guide/')).toBe('/zhCN/guide');
    expect(formatRouteLabel('/zhCN/lxguide/%E5%90%AF%E5%8A%A8/')).toBe('/zhCN/lxguide/启动');

    const longPath =
      '/enUS/projbobcat/resourceCompleter/resourceInfoResolver/gameLoggingInfoResolver/';
    const formatted = formatRouteLabel(longPath);
    expect(formatted.length).toBeLessThanOrEqual(36);
    expect(formatted).toContain('…');
    expect(formatted.endsWith('gameLoggingInfoResolver')).toBe(true);
  });

  it('advances progress non-decreasingly and stays strictly below 0.90 during trickle', () => {
    let val = 0.18;
    for (let i = 0; i < 40; i += 1) {
      const next = advanceProgress(val);
      if (val < 0.89) {
        expect(next).toBeGreaterThan(val);
      } else {
        expect(next).toBe(0.89);
      }
      expect(next).toBeLessThan(0.9);
      val = next;
    }
    expect(val).toBe(0.89);
  });
});
