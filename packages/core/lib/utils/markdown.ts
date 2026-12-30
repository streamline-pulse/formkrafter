/**
 * The small part of Markdown static texts take (content, alert, consent): **bold**, *italic*,
 * `code`, [links](https://…), bullet and numbered lists. It gives a tree, never HTML: each
 * renderer builds its own nodes from it, so a text cannot bring markup or scripts. Any other
 * line is a paragraph.
 */

export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong"; children: InlineNode[] }
  | { kind: "em"; children: InlineNode[] }
  | { kind: "link"; href: string; children: InlineNode[] };

export type MarkdownBlock =
  | { kind: "paragraph"; children: InlineNode[] }
  | { kind: "list"; ordered: boolean; items: InlineNode[][] };

/** The target when it is safe in an href: http(s), mailto, tel or a path of the same site; else undefined. */
export function safeHref(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const href = raw.trim();
  return /^(https?:\/\/|mailto:|tel:|\/|#|\.\.?\/)/i.test(href) ? href : undefined;
}

/** The source when it is safe in an <img>: http(s), a path of the same site or a data:image URL; else undefined. */
export function safeImageSrc(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const src = raw.trim();
  return /^(https?:\/\/|\/|\.\.?\/|data:image\/(png|jpe?g|gif|webp|svg\+xml|avif)[;,])/i.test(src) ? src : undefined;
}

// A link target may hold one level of parentheses, as Wikipedia's do.
const INLINE = /(`[^`]+`)|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/;

export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const add = (node: InlineNode) => {
    const last = nodes[nodes.length - 1];
    if (node.kind === "text" && last?.kind === "text") last.text += node.text;
    else if (node.kind !== "text" || node.text) nodes.push(node);
  };

  let rest = text;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      add({ kind: "text", text: rest });
      break;
    }
    add({ kind: "text", text: rest.slice(0, match.index) });
    const [whole, code, strong, em, label, target] = match;
    if (code) add({ kind: "code", text: code.slice(1, -1) });
    else if (strong) add({ kind: "strong", children: parseInlineMarkdown(strong) });
    else if (em) add({ kind: "em", children: parseInlineMarkdown(em) });
    else {
      const href = safeHref(target);
      const children = parseInlineMarkdown(label);
      if (href) add({ kind: "link", href, children });
      // A refused target leaves its label, never the address.
      else children.forEach(add);
    }
    rest = rest.slice(match.index + whole.length);
  }
  return nodes;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseMarkdown(text: unknown): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const bullet = BULLET.exec(line);
    const item = bullet ?? NUMBERED.exec(line);
    if (!item) {
      blocks.push({ kind: "paragraph", children: parseInlineMarkdown(line) });
      continue;
    }
    const ordered = !bullet;
    const last = blocks[blocks.length - 1];
    const children = parseInlineMarkdown(item[1]);
    if (last?.kind === "list" && last.ordered === ordered) last.items.push(children);
    else blocks.push({ kind: "list", ordered, items: [children] });
  }
  return blocks;
}

/** The text without its markup, for a summary or an accessible name. */
export function inlineText(nodes: InlineNode[]): string {
  return nodes.map((node) => ("text" in node ? node.text : inlineText(node.children))).join("");
}
