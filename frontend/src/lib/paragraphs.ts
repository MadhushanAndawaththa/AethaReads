const BLOCKS = 'p, li, h1, h2, h3, h4';

/** The paragraphs of a chapter, without empty ones and those that only hold others. */
export function paragraphs(root: ParentNode, kinds = BLOCKS): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(kinds)).filter((block) => block.textContent?.trim() && !block.querySelector(kinds));
}

/**
 * The same, with every line of a paragraph as a part of its own. Poems have several, and for
 * writers who press Enter only once, a whole chapter is one paragraph.
 */
export function lines(root: ParentNode): HTMLElement[] {
  for (const block of paragraphs(root)) {
    if (!block.querySelector(':scope > br') || block.querySelector('.line')) continue;
    const start = () => Object.assign(document.createElement('span'), { className: 'line' });
    let line = start();
    for (const node of Array.from(block.childNodes)) {
      if (node.nodeName !== 'BR') { line.append(node); continue; }
      block.insertBefore(line, node);
      line = start();
    }
    block.append(line);
  }
  return paragraphs(root, `${BLOCKS}, .line`);
}

/**
 * Notes which part of the text is at the height `top` of the window. The answer brings the
 * same part back there after other text, such as a translation, has taken its place.
 */
export function holdPlace(root: HTMLElement, top: number): () => void {
  const at = paragraphs(root).findIndex((block) => block.getBoundingClientRect().bottom > top);
  const box = paragraphs(root)[at]?.getBoundingClientRect();
  if (!box || (at === 0 && box.top >= top)) return () => {}; // not in the text yet
  const share = Math.max(0, (top - box.top) / box.height);
  const gap = Math.max(0, box.top - top);
  return () => {
    const now = paragraphs(root)[at]?.getBoundingClientRect();
    if (now) window.scrollBy(0, now.top + share * now.height - gap - top);
  };
}
