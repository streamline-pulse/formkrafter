/**
 * A deliberately small Markdown subset for static form text (content, alert,
 * consent): **bold**, *italic*, `code`, [links](https://…), and bullet or
 * numbered lists. It returns a tree, never HTML: each renderer builds its own
 * nodes from it, so author text cannot inject markup or scripts.
 *
 * Every other line is a paragraph of its own, which keeps specs written for
 * the former plain-text content brick rendering as before.
 */

export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong"; children: InlineNode[] }
  | { kind: "em"; children: InlineNode[] }
  | { kind: "link"; href: string; external: boolean; children: InlineNode[] };

export type MarkdownBlock =
  | { kind: "paragraph"; children: InlineNode[] }
  | { kind: "list"; ordered: boolean; items: InlineNode[][] };

/**
 * A link target safe to put in an href: http(s), mailto, tel, or a path on
 * the same site. `javascript:`, `data:` and anything else give `undefined`.
 */
export function safeHref(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const href = raw.trim();
  return /^(https?:\/\/|mailto:|tel:|\/|#|\.\.?\/)/i.test(href) ? href : undefined;
}

/** An image source safe for <img>: http(s), a same-site path, or a data:image URL. */
export function safeImageSrc(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const src = raw.trim();
  return /^(https?:\/\/|\/|\.\.?\/|data:image\/(png|jpe?g|gif|webp|svg\+xml|avif);)/i.test(src) ? src : undefined;
}

// A link target may hold one level of parentheses (Wikipedia-style URLs).
const INLINE = /(`[^`]+`)|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/;

export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = nodes[nodes.length - 1];
    if (last?.kind === "text") last.text += value;
    else nodes.push({ kind: "text", text: value });
  };

  let rest = text;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      pushText(rest);
      break;
    }
    pushText(rest.slice(0, match.index));
    const [whole, code, strong, em, label, target] = match;
    if (code) nodes.push({ kind: "code", text: code.slice(1, -1) });
    else if (strong) nodes.push({ kind: "strong", children: parseInlineMarkdown(strong) });
    else if (em) nodes.push({ kind: "em", children: parseInlineMarkdown(em) });
    else {
      const href = safeHref(target);
      if (href) nodes.push({ kind: "link", href, external: /^https?:\/\//i.test(href), children: parseInlineMarkdown(label) });
      // An unsafe target keeps its label as plain text, never the URL.
      else {
        for (const child of parseInlineMarkdown(label)) {
          if (child.kind === "text") pushText(child.text);
          else nodes.push(child);
        }
      }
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
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (!item) {
      blocks.push({ kind: "paragraph", children: parseInlineMarkdown(line) });
      continue;
    }
    const ordered = !!numbered;
    const last = blocks[blocks.length - 1];
    const children = parseInlineMarkdown(item[1]);
    if (last?.kind === "list" && last.ordered === ordered) last.items.push(children);
    else blocks.push({ kind: "list", ordered, items: [children] });
  }
  return blocks;
}

/** The text of a node tree with the markup dropped, for summaries and labels. */
export function inlineText(nodes: InlineNode[]): string {
  return nodes.map((node) => ("text" in node ? node.text : inlineText(node.children))).join("");
}
