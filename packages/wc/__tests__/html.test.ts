import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { safeHtml } from '../src/utils/html';

beforeAll(() => {
  const window = new Window();
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = window.DOMParser;
});

describe('safeHtml', () => {
  test('keeps what formats text', () => {
    const html = safeHtml('<p><span class="text-big" style="color:red;"><strong>Lu</strong> et <em>approuvé</em></span></p><ul><li>un</li></ul>');
    expect(html).toBe('<p><span class="text-big" style="color:red;"><strong>Lu</strong> et <em>approuvé</em></span></p><ul><li>un</li></ul>');
  });

  test('drops scripts, handlers and foreign schemes', () => {
    const html = safeHtml('<p onclick="x()">a<script>alert(1)</script><img src=x onerror="y()"></p><a href="javascript:z()">b</a><a href="https://ex.org">c</a><span style="background:url(http://e)">d</span>');
    expect(html).not.toContain('script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('url(');
    expect(html).toContain('<a>b</a>');
    expect(html).toContain('<a href="https://ex.org" target="_blank" rel="noopener noreferrer">c</a>');
    expect(html).toContain('<span>d</span>');
  });

  test('unwraps unknown tags and keeps their text', () => {
    expect(safeHtml('<font color="red">Rouge</font>')).toBe('Rouge');
  });
});
