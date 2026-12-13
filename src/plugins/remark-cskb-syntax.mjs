import fs from 'node:fs';
import path from 'node:path';
import GithubSlugger from 'github-slugger';
import { visit } from 'unist-util-visit';

const FIXER_TOKENS = new Set(['@useFixer', '@useEx', '@useExtension']);

function loadLinksMeta() {
  const metaPath = path.resolve(process.cwd(), 'docs/meta/links.json');
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return { friendLinks: [], sponsors: [] };
  }
}

function buildLinkCardMdast(item, isSponsor) {
  const isExternal = item.link.startsWith('http');
  const children = [
    {
      type: 'cskbLinkMeta',
      data: { hName: 'div', hProperties: { className: ['kb-link-card-meta'] } },
      children: [
        {
          type: 'cskbLinkTag',
          data: { hName: 'span', hProperties: { className: ['m-kicker'] } },
          children: [{ type: 'text', value: item.tag || (isSponsor ? 'SPONSOR' : 'LINK') }],
        },
        {
          type: 'cskbLinkArrow',
          data: {
            hName: 'span',
            hProperties: { className: ['kb-link-arrow'], 'aria-hidden': 'true' },
          },
          children: [{ type: 'text', value: '↗' }],
        },
      ],
    },
    {
      type: 'cskbLinkTitle',
      data: { hName: 'span', hProperties: { className: ['kb-link-card-title'] } },
      children: [{ type: 'text', value: item.title }],
    },
  ];

  if (item.desc) {
    children.push({
      type: 'cskbLinkDesc',
      data: { hName: 'span', hProperties: { className: ['kb-link-card-desc'] } },
      children: [{ type: 'text', value: item.desc }],
    });
  }

  return {
    type: 'cskbLinkCard',
    data: {
      hName: 'a',
      hProperties: {
        className: ['kb-link-card', isSponsor ? 'is-sponsor' : 'is-friend'],
        href: item.link,
        title: item.desc || item.title,
        target: isExternal ? '_blank' : undefined,
        rel: isExternal ? 'noopener noreferrer' : undefined,
      },
    },
    children,
  };
}

function buildLinksGridMdast(items, isSponsor) {
  return {
    type: 'cskbLinksGrid',
    data: {
      hName: 'div',
      hProperties: {
        className: [
          'kb-links-grid',
          isSponsor ? 'kb-links-grid-sponsors' : 'kb-links-grid-friends',
        ],
      },
    },
    children: items.map((item) => buildLinkCardMdast(item, isSponsor)),
  };
}

function extractNodeText(node) {
  if (!node) return '';
  if (typeof node.value === 'string') return node.value;
  if (Array.isArray(node.children)) return node.children.map(extractNodeText).join('');
  return '';
}

function buildInlineTocTree(headings) {
  const items = headings.filter((h) => h.depth >= 2 && h.depth <= 3);
  if (items.length === 0) return null;

  return {
    type: 'cskbInlineToc',
    data: {
      hName: 'nav',
      hProperties: {
        className: ['kb-inline-toc'],
        'aria-label': 'Table of contents',
      },
    },
    children: [
      {
        type: 'cskbInlineTocHeader',
        data: {
          hName: 'div',
          hProperties: {
            className: ['kb-inline-toc-title'],
          },
        },
        children: [{ type: 'text', value: 'INDEX / CONTENTS' }],
      },
      {
        type: 'cskbInlineTocList',
        data: {
          hName: 'ul',
          hProperties: {
            className: ['kb-inline-toc-list'],
          },
        },
        children: items.map((item) => ({
          type: 'cskbInlineTocItem',
          data: {
            hName: 'li',
            hProperties: {
              className: ['kb-inline-toc-item', item.depth === 3 ? 'is-sub' : 'is-top'],
            },
          },
          children: [
            {
              type: 'link',
              url: `#${item.slug}`,
              children: [{ type: 'text', value: item.text }],
            },
          ],
        })),
      },
    ],
  };
}

/**
 * Remark plugin for CSKB markdown extensions:
 * - Removes `@useFixer` / `@useEx` / `@useExtension` directives and converts trailing
 *   inline-code indent markers into `.kb-indent` paragraphs.
 * - Replaces `[[toc]]` markers with a structured inline contents outline.
 * - Normalizes any legacy relative `public/img/` image URLs and `.html` internal links.
 */
export default function remarkCskbSyntax() {
  const linksMeta = loadLinksMeta();

  return (tree) => {
    let useFixer = false;
    const slugger = new GithubSlugger();
    const headings = [];

    // Replace declarative CSKB HTML comment placeholders (`<!-- CSKB:FRIEND_LINKS -->` / `<!-- CSKB:SPONSORS -->`)
    visit(tree, 'html', (node, index, parent) => {
      if (!parent || typeof index !== 'number') return;
      const val = (node.value || '').trim();
      if (val === '<!-- CSKB:FRIEND_LINKS -->') {
        parent.children[index] = buildLinksGridMdast(linksMeta.friendLinks || [], false);
      } else if (val === '<!-- CSKB:SPONSORS -->') {
        parent.children[index] = buildLinksGridMdast(linksMeta.sponsors || [], true);
      }
    });

    visit(tree, 'heading', (node) => {
      const text = extractNodeText(node).trim();
      if (!text) return;
      const slug = slugger.slug(text);
      headings.push({ depth: node.depth, text, slug });
    });

    // Normalize VitePress line-highlight fence syntax like `c#{3}` or `yaml{5-7}`
    visit(tree, 'code', (node) => {
      if (typeof node.lang !== 'string') return;
      const match = node.lang.match(/^([^{}\s]+)(\{[^}]+\})$/);
      if (match) {
        node.lang = match[1];
        node.meta = node.meta ? `${match[2]} ${node.meta}` : match[2];
      }
    });

    // Normalize relative image paths and .html internal links
    visit(tree, 'image', (node) => {
      if (typeof node.url === 'string') {
        node.url = node.url.replace(/^(?:\.\/)?(?:\.\.\/)+public\/img\//, '/img/');
      }
    });

    visit(tree, 'link', (node) => {
      if (typeof node.url === 'string') {
        node.url = node.url.replace(/^(\/(?:zhCN|enUS|zhTW|ruRU)\/[^#\s]+)\.html(#.*)?$/, '$1$2');
      }
    });

    // Detect @useFixer and replace [[toc]] in top-level or nested children
    const removals = [];
    const replacements = [];

    visit(tree, 'paragraph', (node, index, parent) => {
      if (!parent || typeof index !== 'number') return;
      const raw = extractNodeText(node).trim();

      if (
        node.children.length === 1 &&
        (node.children[0].type === 'inlineCode' || node.children[0].type === 'text') &&
        FIXER_TOKENS.has(raw)
      ) {
        useFixer = true;
        removals.push({ parent, index });
        return;
      }

      if (/^\[\[toc\]\]$/i.test(raw)) {
        const tocNode = buildInlineTocTree(headings);
        if (tocNode) {
          replacements.push({ parent, index, tocNode });
        } else {
          removals.push({ parent, index });
        }
      }
    });

    for (const { parent, index, tocNode } of replacements) {
      parent.children[index] = tocNode;
    }
    for (const { parent, index } of removals.toReversed()) {
      parent.children.splice(index, 1);
    }

    if (useFixer) {
      visit(tree, 'paragraph', (node) => {
        if (!Array.isArray(node.children) || node.children.length === 0) return;
        const last = node.children[node.children.length - 1];
        if (last && last.type === 'inlineCode') {
          node.children.pop();
          node.data = node.data || {};
          const existing = Array.isArray(node.data.hProperties?.className)
            ? node.data.hProperties.className
            : [];
          node.data.hProperties = {
            ...node.data.hProperties,
            className: [...existing, 'kb-indent'],
          };
        }
      });
    }
  };
}
