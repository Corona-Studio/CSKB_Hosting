import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import {
  entryIdToParams,
  entryIdToUrl,
  extractDocDescription,
  extractDocTitle,
  findBreadcrumbs,
  getNavigation,
  isLocaleCode,
} from '@/lib/docs';

function cleanExcerpt(body: string | undefined): string {
  if (!body) return '';
  return body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/:::\s*\w*/g, ' ')
    .replace(/\[\[toc\]\]/gi, ' ')
    .replace(/[`#*_~>|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

export const GET: APIRoute = async () => {
  const entries = await getCollection('docs');

  const docs = entries
    .map((entry) => {
      const { locale } = entryIdToParams(entry.id);
      if (!isLocaleCode(locale)) return null;
      const url = entryIdToUrl(entry.id);
      const sidebar = getNavigation(locale).sidebar;
      const crumbs = findBreadcrumbs(sidebar, url);
      const section = crumbs && crumbs.length > 0 ? crumbs[0].text : locale;
      return {
        url,
        locale,
        title: extractDocTitle(entry),
        description: extractDocDescription(entry),
        section,
        excerpt: cleanExcerpt(entry.body),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .toSorted((a, b) => a.url.localeCompare(b.url));

  return new Response(
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        total: docs.length,
        docs,
      },
      null,
      2,
    ),
    {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    },
  );
};
