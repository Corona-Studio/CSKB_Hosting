import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { entryIdToUrl, extractDocTitle } from '@/lib/docs';

const SITE_URL = 'https://kb.corona.studio';

export const GET: APIRoute = async () => {
  const entries = (await getCollection('docs')).toSorted((a, b) =>
    entryIdToUrl(a.id).localeCompare(entryIdToUrl(b.id)),
  );

  const chunks: string[] = [
    '# Corona Studio Knowledge Base (CSKB) — Full Corpus',
    '',
    `Source: ${SITE_URL}`,
    `Total documents: ${entries.length}`,
    '',
  ];

  for (const doc of entries) {
    const title = extractDocTitle(doc);
    const url = `${SITE_URL}${entryIdToUrl(doc.id)}`;
    chunks.push('---');
    chunks.push(`URL: ${url}`);
    chunks.push(`Title: ${title}`);
    chunks.push('');
    chunks.push((doc.body ?? '').trim());
    chunks.push('');
  }

  return new Response(chunks.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
