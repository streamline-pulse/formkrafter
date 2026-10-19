import { describe, expect, test } from "bun:test";
import { inlineText, parseInlineMarkdown, parseMarkdown, safeHref, safeImageSrc } from "../lib/utils/markdown.js";

describe("markdown limite", () => {
  test("une ligne par paragraphe, comme l'ancien contenu", () => {
    expect(parseMarkdown("Ligne 1\n\nLigne 2")).toEqual([
      { kind: "paragraph", children: [{ kind: "text", text: "Ligne 1" }] },
      { kind: "paragraph", children: [{ kind: "text", text: "Ligne 2" }] },
    ]);
  });

  test("gras, italique, code et liens", () => {
    expect(parseInlineMarkdown("Lire **les conditions** et *vite* `ici` [là](https://ex.org)")).toEqual([
      { kind: "text", text: "Lire " },
      { kind: "strong", children: [{ kind: "text", text: "les conditions" }] },
      { kind: "text", text: " et " },
      { kind: "em", children: [{ kind: "text", text: "vite" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "ici" },
      { kind: "text", text: " " },
      { kind: "link", href: "https://ex.org", external: true, children: [{ kind: "text", text: "là" }] },
    ]);
  });

  test("listes a puces et numerotees", () => {
    const blocks = parseMarkdown("Pieces :\n- CNI\n- Photo\n1. Remplir\n2. Envoyer");
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "list"]);
    expect(blocks[1]).toMatchObject({ ordered: false, items: [[{ text: "CNI" }], [{ text: "Photo" }]] });
    expect(blocks[2]).toMatchObject({ ordered: true });
  });

  test("un lien dangereux garde son libelle, jamais l'URL", () => {
    expect(parseInlineMarkdown("[clic](javascript:alert(1))")).toEqual([{ kind: "text", text: "clic" }]);
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,x")).toBeUndefined();
    expect(safeHref("/aide")).toBe("/aide");
    expect(safeHref("mailto:a@b.c")).toBe("mailto:a@b.c");
  });

  test("le HTML reste du texte", () => {
    expect(inlineText(parseInlineMarkdown("<b>x</b> **y**"))).toBe("<b>x</b> y");
  });

  test("sources d'image", () => {
    expect(safeImageSrc("https://ex.org/a.png")).toBe("https://ex.org/a.png");
    expect(safeImageSrc("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(safeImageSrc("javascript:x")).toBeUndefined();
    expect(safeImageSrc("data:text/html;base64,AAAA")).toBeUndefined();
  });
});
