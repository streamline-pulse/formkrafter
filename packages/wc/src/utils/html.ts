const KEPT = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'div', 'small', 'sub', 'sup',
  'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'hr',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'code', 'pre',
]);
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base']);
const ATTRIBUTES = new Set(['class', 'style', 'title', 'colspan', 'rowspan', 'href']);
const SAFE_HREF = /^(https?:|mailto:|tel:|#|\/)/i;
const UNSAFE_STYLE = /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/i;

function clean(node: Node, doc: Document): Node[] {
  if (node.nodeType === 3) return [doc.createTextNode(node.textContent ?? '')];
  if (node.nodeType !== 1) return [];
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (DROPPED.has(tag)) return [];
  const children = Array.from(element.childNodes).flatMap((child) => clean(child, doc));
  if (!KEPT.has(tag)) return children;
  const copy = doc.createElement(tag);
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase();
    const value = attribute.value;
    if (!ATTRIBUTES.has(name)) continue;
    if (name === 'href' && (tag !== 'a' || !SAFE_HREF.test(value.trim()))) continue;
    if (name === 'style' && UNSAFE_STYLE.test(value)) continue;
    copy.setAttribute(name, value);
  }
  if (tag === 'a' && copy.hasAttribute('href')) {
    copy.setAttribute('target', '_blank');
    copy.setAttribute('rel', 'noopener noreferrer');
  }
  children.forEach((child) => copy.appendChild(child));
  return [copy];
}

/** The markup of a text block kept to what formats text: no script, no handler, no foreign URL scheme. */
export function safeHtml(source: string): string {
  const doc = new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html');
  const holder = doc.createElement('div');
  Array.from(doc.body.childNodes)
    .flatMap((child) => clean(child, doc))
    .forEach((child) => holder.appendChild(child));
  return holder.innerHTML;
}
