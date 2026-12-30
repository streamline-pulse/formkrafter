import { describe, expect, test } from "bun:test";
import { inlineText, parseInlineMarkdown, parseMarkdown, safeHref, safeImageSrc } from "../lib/utils/markdown";

describe("limited Markdown", () => {
  test("bold, italic, code and links", () => {
    expect(parseInlineMarkdown("Read **the terms** and *quickly* `here` [there](https://example.org)")).toEqual([
      { kind: "text", text: "Read " },
      { kind: "strong", children: [{ kind: "text", text: "the terms" }] },
      { kind: "text", text: " and " },
      { kind: "em", children: [{ kind: "text", text: "quickly" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "here" },
      { kind: "text", text: " " },
      { kind: "link", href: "https://example.org", children: [{ kind: "text", text: "there" }] },
    ]);
  });

  test("a line is a paragraph; lists follow their markers", () => {
    const blocks = parseMarkdown("To bring:\n\n- Card\n- Photo\n1. Fill in\n2. Send");
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "list"]);
    expect(blocks[1]).toMatchObject({ ordered: false, items: [[{ text: "Card" }], [{ text: "Photo" }]] });
    expect(blocks[2]).toMatchObject({ ordered: true });
  });

  test("a lone star is a star", () => {
    expect(parseInlineMarkdown("2 * 3 * 4, * required")).toEqual([{ kind: "text", text: "2 * 3 * 4, * required" }]);
  });

  test("a refused target leaves its label, never the address", () => {
    expect(parseInlineMarkdown("a [click](javascript:alert(1)) b")).toEqual([{ kind: "text", text: "a click b" }]);
    for (const wrong of ["javascript:alert(1)", " JavaScript:x", "data:text/html,x", "vbscript:x", undefined]) expect(safeHref(wrong)).toBeUndefined();
    for (const right of ["/help", "#top", "../a", "mailto:a@b.c", "https://example.org"]) expect(safeHref(right)).toBe(right);
  });

  test("markup stays text", () => {
    expect(inlineText(parseInlineMarkdown("<b>x</b> **y**"))).toBe("<b>x</b> y");
  });

  test("image sources", () => {
    for (const right of ["https://example.org/a.png", "/a.png", "data:image/png;base64,AAAA"]) expect(safeImageSrc(right)).toBe(right);
    for (const wrong of ["javascript:x", "data:text/html;base64,AAAA", "file:///a.png", ""]) expect(safeImageSrc(wrong)).toBeUndefined();
  });
});
