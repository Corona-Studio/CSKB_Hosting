import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DOCS_DIR = path.resolve(process.cwd(), 'docs');
const CONTENT_DIR = path.join(DOCS_DIR, 'content');
const META_DIR = path.join(DOCS_DIR, 'meta');
const PUBLIC_DIR = path.join(DOCS_DIR, 'public');

function walkMarkdown(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdown(full));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results.toSorted();
}

describe('docs submodule integrity', () => {
  const mdFiles = walkMarkdown(CONTENT_DIR);
  const navMeta = JSON.parse(fs.readFileSync(path.join(META_DIR, 'navigation.json'), 'utf8'));

  it('contains markdown files across all 4 locales without duplicate route collisions', () => {
    expect(mdFiles.length).toBeGreaterThan(200);
    const seenRoutes = new Map<string, string>();
    for (const file of mdFiles) {
      const rel = path.relative(CONTENT_DIR, file).replace(/\.md$/i, '');
      const route = rel.endsWith('/index') ? rel.slice(0, -'/index'.length) : rel;
      expect(seenRoutes.has(route), `Duplicate route: ${route}`).toBe(false);
      seenRoutes.set(route, rel);
    }
  });

  it('resolves every sidebar link across all locales to an existing markdown file', () => {
    const checkItems = (items: any[]) => {
      for (const item of items) {
        if (typeof item.link === 'string' && item.link.startsWith('/')) {
          const clean = item.link.replace(/^\/+/, '').replace(/\/+$/, '');
          const asFile = path.join(CONTENT_DIR, `${clean}.md`);
          const asIndex = path.join(CONTENT_DIR, clean, 'index.md');
          expect(
            fs.existsSync(asFile) || fs.existsSync(asIndex),
            `Broken sidebar link: ${item.link}`,
          ).toBe(true);
        }
        if (Array.isArray(item.items)) {
          checkItems(item.items);
        }
      }
    };

    for (const locale of ['zhCN', 'enUS', 'zhTW', 'ruRU']) {
      expect(navMeta[locale]).toBeDefined();
      checkItems(navMeta[locale].sidebar);
    }
  });

  it('has zero Vue syntax, zero relative public/img paths, and zero .html internal links', () => {
    for (const file of mdFiles) {
      const rel = path.relative(CONTENT_DIR, file);
      const raw = fs.readFileSync(file, 'utf8');
      expect(raw, `${rel} still contains Vue script`).not.toMatch(/<script\s+setup/i);
      expect(raw, `${rel} still contains VPTeam`).not.toContain('VPTeam');
      expect(raw, `${rel} still contains RelatedLink`).not.toContain('<RelatedLink');
      expect(raw, `${rel} still contains relative public/img`).not.toContain('public/img/');
      expect(raw, `${rel} still contains .html doc link`).not.toMatch(
        /\]\(\/(?:zhCN|enUS|zhTW|ruRU)\/[^)#\s]+\.html/,
      );
    }
  });

  it('has all referenced /img/* assets present in docs/public', () => {
    const imgRefRe = /!\[[^\]]*\]\(([^)]+)\)|<img[^>]+src=["']([^"']+)["']/g;
    for (const file of mdFiles) {
      const rel = path.relative(CONTENT_DIR, file);
      const raw = fs.readFileSync(file, 'utf8');
      for (const match of raw.matchAll(imgRefRe)) {
        const src = (match[1] || match[2] || '').trim().split(/\s+/)[0];
        if (!src.startsWith('/img/')) continue;
        const assetPath = path.join(PUBLIC_DIR, src.replace(/^\/+/, ''));
        expect(fs.existsSync(assetPath), `Missing image ${src} referenced in ${rel}`).toBe(true);
      }
    }
  });
});
