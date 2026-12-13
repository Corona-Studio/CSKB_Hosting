import GithubSlugger from 'github-slugger';
import { visit } from 'unist-util-visit';

const PUA_GLYPH_RE = /([\uE000-\uF8FF]+)/g;

function getTextContent(node) {
  if (!node) return '';
  if (node.type === 'text') return node.value || '';
  if (Array.isArray(node.children)) return node.children.map(getTextContent).join('');
  return '';
}

function wrapPuaGlyphs(node, parentIsCode) {
  if (!Array.isArray(node.children) || parentIsCode) return;
  const nextChildren = [];

  for (const child of node.children) {
    if (child.type === 'text' && PUA_GLYPH_RE.test(child.value)) {
      PUA_GLYPH_RE.lastIndex = 0;
      const parts = child.value.split(PUA_GLYPH_RE);
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (!part) continue;
        if (i % 2 === 1) {
          nextChildren.push({
            type: 'element',
            tagName: 'span',
            properties: { className: ['kb-glyph'], 'aria-hidden': 'true' },
            children: [{ type: 'text', value: part }],
          });
        } else {
          nextChildren.push({ type: 'text', value: part });
        }
      }
    } else {
      const isCode =
        child.type === 'element' && (child.tagName === 'pre' || child.tagName === 'code');
      if (child.type === 'element') {
        wrapPuaGlyphs(child, isCode);
      }
      nextChildren.push(child);
    }
  }

  node.children = nextChildren;
}

/**
 * Rehype plugin enhancing documentation HTML for Marathon UI:
 * - Deterministic GitHub-style heading IDs + clickable copy-anchor links
 * - Wrapped scrollable data tables
 * - Framed code blocks with language badge and copy button
 * - External link security attributes
 * - Image lazy-loading and lightbox trigger hooks
 * - Segoe Fluent private-use glyph isolation (`.kb-glyph`)
 */
export default function rehypeCskbEnhance() {
  return (tree) => {
    const slugger = new GithubSlugger();

    // 1. Isolate PUA Segoe Fluent glyphs
    wrapPuaGlyphs(tree, false);

    // 3. Headings: ensure ID and append anchor link on h2-h4
    visit(tree, 'element', (node) => {
      if (!/^h[1-6]$/.test(node.tagName)) return;
      const text = getTextContent(node).trim();
      if (!text) return;
      node.properties = node.properties || {};
      if (!node.properties.id) {
        node.properties.id = slugger.slug(text);
      } else {
        slugger.occurrences[String(node.properties.id)] =
          (slugger.occurrences[String(node.properties.id)] || 0) + 1;
      }

      if (/^h[2-4]$/.test(node.tagName)) {
        const hasAnchor = node.children?.some(
          (c) =>
            c.type === 'element' &&
            Array.isArray(c.properties?.className) &&
            c.properties.className.includes('kb-heading-anchor'),
        );
        if (!hasAnchor) {
          node.children = node.children || [];
          node.children.push({
            type: 'element',
            tagName: 'a',
            properties: {
              className: ['kb-heading-anchor'],
              href: `#${node.properties.id}`,
              'aria-label': `Copy link to ${text}`,
              'data-copy-anchor': 'true',
            },
            children: [{ type: 'text', value: '#' }],
          });
        }
      }
    });

    // 4. Tables: wrap in .kb-table-wrap
    visit(tree, 'element', (node, index, parent) => {
      if (!parent || typeof index !== 'number' || node.tagName !== 'table') return;
      if (
        parent.type === 'element' &&
        Array.isArray(parent.properties?.className) &&
        parent.properties.className.includes('kb-table-wrap')
      ) {
        return;
      }
      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['kb-table-wrap'] },
        children: [node],
      };
    });

    // 5. Code blocks: wrap <pre class="astro-code"> with Marathon header + copy button
    visit(tree, 'element', (node, index, parent) => {
      if (!parent || typeof index !== 'number' || node.tagName !== 'pre') return;
      if (
        parent.type === 'element' &&
        Array.isArray(parent.properties?.className) &&
        parent.properties.className.includes('kb-code-block')
      ) {
        return;
      }

      const rawLang = node.properties?.dataLanguage || node.properties?.['data-language'] || 'text';
      const lang = String(rawLang).toUpperCase();

      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: ['kb-code-block'],
          'data-lang': String(rawLang).toLowerCase(),
        },
        children: [
          {
            type: 'element',
            tagName: 'div',
            properties: { className: ['kb-code-header'] },
            children: [
              {
                type: 'element',
                tagName: 'span',
                properties: { className: ['kb-code-lang'] },
                children: [{ type: 'text', value: lang }],
              },
              {
                type: 'element',
                tagName: 'button',
                properties: {
                  type: 'button',
                  className: ['kb-code-copy'],
                  'data-code-copy': 'true',
                  'aria-label': 'Copy code',
                },
                children: [{ type: 'text', value: 'COPY' }],
              },
            ],
          },
          node,
        ],
      };
    });

    // 6. External links & images
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName === 'a') {
        const href = String(node.properties?.href || '');
        const classes = Array.isArray(node.properties?.className) ? node.properties.className : [];
        if (/^https?:\/\//i.test(href)) {
          node.properties = node.properties || {};
          node.properties.target = '_blank';
          node.properties.rel = 'noopener noreferrer';
          if (!classes.includes('kb-link-card')) {
            node.properties['data-external'] = 'true';
          }
        }
      } else if (node.tagName === 'img') {
        node.properties = node.properties || {};
        node.properties.loading = node.properties.loading || 'lazy';
        node.properties.decoding = 'async';
        if (parent?.tagName !== 'a') {
          node.properties['data-lightbox-img'] = 'true';
        }
      }
    });
  };
}
