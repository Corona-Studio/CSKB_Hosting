import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { describe, expect, it } from 'vitest';

import rehypeCskbEnhance from '../plugins/rehype-cskb-enhance.mjs';
import remarkCskbContainers from '../plugins/remark-cskb-containers.mjs';
import remarkCskbSyntax from '../plugins/remark-cskb-syntax.mjs';

async function renderMd(source: string) {
  const processor = await createMarkdownProcessor({
    remarkPlugins: [remarkCskbContainers, remarkCskbSyntax],
    rehypePlugins: [rehypeCskbEnhance],
    syntaxHighlight: { type: 'shiki' },
  });
  return processor.render(source);
}

describe('CSKB remark and rehype plugins', () => {
  it('transforms compact, multi-block, warn-alias, and nested details containers', async () => {
    const md = [
      '::: tip Quick Tip',
      'Compact body line.',
      ':::',
      '',
      ':::warn Alias Warning',
      'Body inside warn alias.',
      ':::',
      '',
      '::: warning Outer Warning',
      'Outer paragraph.',
      '',
      '::: details Inner Details',
      '- Nested item',
      ':::',
      '',
      ':::',
    ].join('\n');

    const { code } = await renderMd(md);
    expect(code).toContain('kb-callout-tip');
    expect(code).toContain('Quick Tip');
    expect(code).toContain('Compact body line.');
    expect(code).toContain('kb-callout-warning');
    expect(code).toContain('Alias Warning');
    expect(code).toContain('<details class="kb-details">');
    expect(code).toContain('Inner Details');
    expect(code).not.toContain(':::');
  });

  it('handles header-only containers without dropping text', async () => {
    const md = [':::tip Header-only tip message.', '', ':::'].join('\n');
    const { code } = await renderMd(md);
    expect(code).toContain('kb-callout-tip');
    expect(code).toContain('Header-only tip message.');
    expect(code).not.toContain(':::');
  });

  it('generates [[toc]] outline, @useFixer indents, and strips .html internal links', async () => {
    const md = [
      '`@useFixer`',
      '',
      '# Title',
      '',
      '[[toc]]',
      '',
      '## Section One',
      '',
      'Indented paragraph with link [Contact](/zhCN/guide/contact.html#top).`i`',
      '',
      '![img](../../public/img/test.png)',
    ].join('\n');

    const { code } = await renderMd(md);
    expect(code).not.toContain('@useFixer');
    expect(code).not.toContain('[[toc]]');
    expect(code).toContain('kb-inline-toc');
    expect(code).toContain('Section One');
    expect(code).toContain('class="kb-indent"');
    expect(code).not.toContain('>i</code>');
    expect(code).toContain('href="/zhCN/guide/contact#top"');
    expect(code).toContain('src="/img/test.png"');
  });

  it('wraps code blocks, tables, external links, and Segoe PUA glyphs', async () => {
    const md = [
      'Icon glyph: &#xe7ba;',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '[External](https://corona.studio)',
      '',
      '```json',
      '{ "ok": true }',
      '```',
    ].join('\n');

    const { code } = await renderMd(md);
    expect(code).toContain('class="kb-glyph"');
    expect(code).toContain('class="kb-table-wrap"');
    expect(code).toContain('data-external="true"');
    expect(code).toContain('target="_blank"');
    expect(code).toContain('class="kb-code-block"');
    expect(code).toContain('data-code-copy="true"');
  });

  it('hydrates CSKB:FRIEND_LINKS and CSKB:SPONSORS comment markers from docs/meta/links.json', async () => {
    const md = [
      '## Friends',
      '',
      '<!-- CSKB:FRIEND_LINKS -->',
      '',
      '## Sponsors',
      '',
      '<!-- CSKB:SPONSORS -->',
    ].join('\n');
    const { code } = await renderMd(md);
    expect(code).toContain('kb-links-grid-friends');
    expect(code).toContain('kb-links-grid-sponsors');
    expect(code).toContain('Microsoft Learn*');
    expect(code).toContain('云联小白/集云社');
  });
});
