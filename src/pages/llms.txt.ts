import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import {
  entryIdToUrl,
  extractDocDescription,
  extractDocTitle,
  getLocaleConfig,
  LOCALE_CODES,
} from '@/lib/docs';

const SITE_URL = 'https://kb.corona.studio';

export const GET: APIRoute = async () => {
  const entries = await getCollection('docs');
  const lines: string[] = [
    '# Corona Studio Knowledge Base (CSKB)',
    '',
    '> Technical documentation, LauncherX guides, ProjBobcat docs, CMFS server guides, and Minecraft specifications.',
    '',
    '## Machine-Readable Endpoints',
    '',
    `- [Full Corpus Markdown](${SITE_URL}/llms-full.txt)`,
    `- [JSON Index](${SITE_URL}/index.json)`,
    `- [XML Sitemap](${SITE_URL}/sitemap-index.xml)`,
    '',
  ];

  for (const code of LOCALE_CODES) {
    const cfg = getLocaleConfig(code);
    const docs = entries
      .filter((e) => e.id.startsWith(`${code}/`))
      .toSorted((a, b) => entryIdToUrl(a.id).localeCompare(entryIdToUrl(b.id)));

    lines.push(`## ${cfg.label} (${code})`);
    lines.push('');
    for (const doc of docs) {
      const url = `${SITE_URL}${entryIdToUrl(doc.id)}`;
      const title = extractDocTitle(doc);
      const desc = extractDocDescription(doc);
      lines.push(desc ? `- [${title}](${url}): ${desc}` : `- [${title}](${url})`);
    }
    lines.push('');
  }

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
