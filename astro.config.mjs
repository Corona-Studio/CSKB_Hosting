import fs from 'node:fs';
import path from 'node:path';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

import docsPublicIntegration from './src/integrations/docs-public.mjs';
import rehypeCskbEnhance from './src/plugins/rehype-cskb-enhance.mjs';
import remarkCskbContainers from './src/plugins/remark-cskb-containers.mjs';
import remarkCskbSyntax from './src/plugins/remark-cskb-syntax.mjs';

const skriptGrammar = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'src/lib/skript.tmLanguage.json'), 'utf8'),
);

export default defineConfig({
  site: 'https://kb.corona.studio',
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
  },
  integrations: [
    docsPublicIntegration(),
    sitemap({
      filter: (page) => !page.endsWith('/404/'),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkCskbContainers, remarkCskbSyntax],
      rehypePlugins: [rehypeCskbEnhance],
    }),
    syntaxHighlight: {
      type: 'shiki',
    },
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      defaultColor: false,
      langs: [skriptGrammar],
      langAlias: {
        'c#': 'csharp',
        bashrc: 'bash',
        Desktop: 'ini',
        desktop: 'ini',
        txt: 'text',
        skript: 'sk',
      },
    },
  },
});
