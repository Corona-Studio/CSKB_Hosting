import type { APIRoute } from 'astro';

const SITE_URL = 'https://kb.corona.studio';

export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      '',
      `Sitemap: ${SITE_URL}/sitemap-index.xml`,
      `# LLMs Index: ${SITE_URL}/llms.txt`,
      '',
    ].join('\n'),
    {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    },
  );
