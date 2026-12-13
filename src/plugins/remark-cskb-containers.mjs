const CONTAINER_TYPES = new Set(['tip', 'info', 'warning', 'warn', 'danger', 'details']);

const TYPE_LABELS = {
  tip: 'TIP',
  info: 'INFO',
  warning: 'WARNING',
  danger: 'DANGER',
  details: 'DETAILS',
};

const OPEN_RE = /^:::\s*(tip|info|warning|warn|danger|details)(?=$|\s)(.*)$/i;
const CLOSE_RE = /^:::\s*$/;
const EMBEDDED_OPEN_LINE_RE = /^[ \t]*:::\s*(?:tip|info|warning|warn|danger|details)(?=$|\s)/i;

function splitParagraphOnEmbeddedContainerOpen(paragraph) {
  if (!paragraph || paragraph.type !== 'paragraph' || !Array.isArray(paragraph.children)) {
    return [paragraph];
  }

  const groups = [[]];
  for (const child of paragraph.children) {
    if (child.type !== 'text' || !child.value.includes(':::')) {
      groups[groups.length - 1].push(child);
      continue;
    }

    const lines = child.value.split(/\r?\n/);
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li];
      const isEmbeddedOpen = li > 0 && EMBEDDED_OPEN_LINE_RE.test(line);

      if (isEmbeddedOpen) {
        groups.push([{ type: 'text', value: line.trimStart() }]);
      } else {
        const current = groups[groups.length - 1];
        const prev = current[current.length - 1];
        const prefix = li > 0 ? '\n' : '';
        if (prev && prev.type === 'text') {
          prev.value += prefix + line;
        } else if (line.length > 0 || li > 0) {
          current.push({ type: 'text', value: line });
        }
      }
    }
  }

  return groups
    .map((children) => {
      if (children.length === 1 && children[0].type === 'text') {
        children[0].value = children[0].value.replace(/\s+$/, '');
      }
      return children.length > 0 &&
        !(children.length === 1 && children[0].type === 'text' && !children[0].value)
        ? { ...paragraph, children }
        : null;
    })
    .filter(Boolean);
}

function normalizeType(raw) {
  const lower = raw.toLowerCase();
  return lower === 'warn' ? 'warning' : lower;
}

function getInlineText(node) {
  if (!node) return '';
  if (typeof node.value === 'string') return node.value;
  if (Array.isArray(node.children)) return node.children.map(getInlineText).join('');
  return '';
}

function splitFirstLineOfParagraph(paragraph) {
  if (
    !paragraph ||
    paragraph.type !== 'paragraph' ||
    !Array.isArray(paragraph.children) ||
    paragraph.children.length === 0
  ) {
    return null;
  }
  const first = paragraph.children[0];
  if (!first || first.type !== 'text') return null;

  const nlIdx = first.value.search(/\r?\n/);
  const firstLine = nlIdx === -1 ? first.value : first.value.slice(0, nlIdx);
  const match = firstLine.trimStart().match(OPEN_RE);
  if (!match) return null;

  const type = normalizeType(match[1]);
  const title = match[2].trim();

  let restChildren = [];
  if (nlIdx !== -1) {
    const afterFirstLine = first.value.slice(nlIdx).replace(/^\r?\n/, '');
    if (afterFirstLine.length > 0) {
      restChildren.push({ type: 'text', value: afterFirstLine });
    }
    restChildren.push(...paragraph.children.slice(1));
  } else if (paragraph.children.length > 1) {
    // Remaining inline nodes on lines after an initial break
    const afterNodes = paragraph.children.slice(1);
    if (afterNodes[0]?.type === 'break') {
      restChildren.push(...afterNodes.slice(1));
    } else {
      restChildren.push(...afterNodes);
    }
  }

  return { type, title, restChildren };
}

function stripTrailingCloseFromNode(node) {
  if (!node) return { closed: false, node };

  if (node.type === 'paragraph') {
    if (!Array.isArray(node.children) || node.children.length === 0) {
      return { closed: false, node };
    }
    const lastIdx = node.children.length - 1;
    const last = node.children[lastIdx];
    if (!last || last.type !== 'text') return { closed: false, node };

    const lines = last.value.split(/\r?\n/);
    const lastLine = lines[lines.length - 1].trim();
    if (lastLine !== ':::') return { closed: false, node };

    lines.pop();
    const nextText = lines.join('\n').replace(/\s+$/, '');
    const nextChildren = node.children.slice(0, lastIdx);
    if (nextText.length > 0) {
      nextChildren.push({ type: 'text', value: nextText });
    }
    return {
      closed: true,
      node: nextChildren.length > 0 ? { ...node, children: nextChildren } : null,
    };
  }

  // Handle CommonMark lazy continuation where `:::` immediately follows a list item without a blank line
  if (node.type === 'list' && Array.isArray(node.children) && node.children.length > 0) {
    const lastItemIdx = node.children.length - 1;
    const lastItem = node.children[lastItemIdx];
    if (lastItem && Array.isArray(lastItem.children) && lastItem.children.length > 0) {
      const lastChildIdx = lastItem.children.length - 1;
      const inner = stripTrailingCloseFromNode(lastItem.children[lastChildIdx]);
      if (inner.closed) {
        const nextItemChildren = lastItem.children.slice(0, lastChildIdx);
        if (inner.node) nextItemChildren.push(inner.node);
        const nextItems = node.children.slice(0, lastItemIdx);
        if (nextItemChildren.length > 0) {
          nextItems.push({ ...lastItem, children: nextItemChildren });
        }
        return {
          closed: true,
          node: nextItems.length > 0 ? { ...node, children: nextItems } : null,
        };
      }
    }
  }

  return { closed: false, node };
}

function buildContainerNode(type, title, bodyChildren) {
  let effectiveTitle = title;
  let effectiveBody = bodyChildren;

  // Handle single-line header-only containers like `:::tip Text.\n:::`
  if (effectiveBody.length === 0 && effectiveTitle) {
    effectiveBody = [{ type: 'paragraph', children: [{ type: 'text', value: effectiveTitle }] }];
    effectiveTitle = '';
  }

  if (type === 'details') {
    const summaryText = effectiveTitle || TYPE_LABELS.details;
    return {
      type: 'cskbDetails',
      data: {
        hName: 'details',
        hProperties: {
          className: ['kb-details'],
        },
      },
      children: [
        {
          type: 'cskbDetailsSummary',
          data: {
            hName: 'summary',
            hProperties: {
              className: ['kb-details-summary'],
            },
          },
          children: [{ type: 'text', value: summaryText }],
        },
        {
          type: 'cskbDetailsBody',
          data: {
            hName: 'div',
            hProperties: {
              className: ['kb-details-body'],
            },
          },
          children: effectiveBody,
        },
      ],
    };
  }

  const label = TYPE_LABELS[type] ?? type.toUpperCase();
  const headerChildren = [
    {
      type: 'cskbCalloutBadge',
      data: {
        hName: 'span',
        hProperties: {
          className: ['kb-callout-badge'],
        },
      },
      children: [{ type: 'text', value: label }],
    },
  ];

  if (effectiveTitle) {
    headerChildren.push({
      type: 'cskbCalloutTitleText',
      data: {
        hName: 'span',
        hProperties: {
          className: ['kb-callout-title-text'],
        },
      },
      children: [{ type: 'text', value: effectiveTitle }],
    });
  }

  const containerChildren = [
    {
      type: 'cskbCalloutTitle',
      data: {
        hName: 'div',
        hProperties: {
          className: ['kb-callout-title'],
        },
      },
      children: headerChildren,
    },
  ];

  if (effectiveBody.length > 0) {
    containerChildren.push({
      type: 'cskbCalloutBody',
      data: {
        hName: 'div',
        hProperties: {
          className: ['kb-callout-body'],
        },
      },
      children: effectiveBody,
    });
  }

  return {
    type: 'cskbCallout',
    data: {
      hName: 'aside',
      hProperties: {
        className: ['kb-callout', `kb-callout-${type}`],
        'data-callout': type,
        role: 'note',
      },
    },
    children: containerChildren,
  };
}

function isStandaloneClose(node) {
  if (!node || node.type !== 'paragraph') return false;
  return CLOSE_RE.test(getInlineText(node).trim());
}

function transformBlockList(rawNodes) {
  const nodes = [];
  for (const raw of rawNodes) {
    if (raw.type === 'paragraph') {
      nodes.push(...splitParagraphOnEmbeddedContainerOpen(raw));
    } else {
      nodes.push(raw);
    }
  }

  const result = [];
  let i = 0;

  while (i < nodes.length) {
    const node = nodes[i];
    const openInfo = splitFirstLineOfParagraph(node);

    if (!openInfo || !CONTAINER_TYPES.has(openInfo.type)) {
      if (Array.isArray(node.children) && node.type !== 'paragraph' && node.type !== 'heading') {
        node.children = transformBlockList(node.children);
      }
      result.push(node);
      i += 1;
      continue;
    }

    const bodyRaw = [];
    let closed = false;

    if (openInfo.restChildren.length > 0) {
      const firstPara = { type: 'paragraph', children: openInfo.restChildren };
      const stripped = stripTrailingCloseFromNode(firstPara);
      if (stripped.node) {
        bodyRaw.push(stripped.node);
      }
      if (stripped.closed) {
        closed = true;
      }
    }

    i += 1;
    let depth = closed ? 0 : 1;

    while (i < nodes.length && depth > 0) {
      const curr = nodes[i];
      if (isStandaloneClose(curr)) {
        depth -= 1;
        i += 1;
        if (depth === 0) break;
        bodyRaw.push(curr);
        continue;
      }

      const nestedOpen = splitFirstLineOfParagraph(curr);
      if (nestedOpen && CONTAINER_TYPES.has(nestedOpen.type)) {
        if (nestedOpen.restChildren.length > 0) {
          const checkNested = stripTrailingCloseFromNode({
            type: 'paragraph',
            children: nestedOpen.restChildren,
          });
          if (!checkNested.closed) {
            depth += 1;
          }
        } else {
          depth += 1;
        }
        bodyRaw.push(curr);
        i += 1;
        continue;
      }

      if (depth === 1) {
        const stripped = stripTrailingCloseFromNode(curr);
        if (stripped.closed) {
          if (stripped.node) bodyRaw.push(stripped.node);
          depth = 0;
          i += 1;
          break;
        }
      } else {
        const stripped = stripTrailingCloseFromNode(curr);
        if (stripped.closed) {
          depth -= 1;
        }
      }

      bodyRaw.push(curr);
      i += 1;
    }

    const processedBody = transformBlockList(bodyRaw);
    result.push(buildContainerNode(openInfo.type, openInfo.title, processedBody));
  }

  return result;
}

/**
 * Remark plugin transforming VitePress `::: tip|info|warning|danger|details` containers
 * (including compact single-paragraph, indented list-nested, and nested details blocks)
 * into Marathon callout/details MDAST nodes.
 */
export default function remarkCskbContainers() {
  return (tree) => {
    if (Array.isArray(tree.children)) {
      tree.children = transformBlockList(tree.children);
    }
  };
}
