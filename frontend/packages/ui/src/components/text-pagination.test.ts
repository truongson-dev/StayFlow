import { describe, expect, it } from 'vitest';
import { paginateText } from './text-pagination';

const graphemes = (value: string) =>
  Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), (item) => item.segment);

describe('plain-text pagination', () => {
  it('round-trips spaces, accents, emoji sequences, CJK and every original newline', () => {
    const source = '  Việt Nam e\u0301 👨‍👩‍👧‍👦 👍🏽 🇻🇳\n中文沒有空格\r\n\n끝\t  ';
    const pages = paginateText(source, (candidate) => graphemes(candidate).length <= 3);
    expect(pages.join('')).toBe(source);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(graphemes(page).length).toBeLessThanOrEqual(3);
      expect(page.length).toBeGreaterThan(0);
    }
    // Boundaries remain whole source graphemes, including CRLF and joined emoji.
    expect(pages.flatMap(graphemes)).toEqual(graphemes(source));
  });

  it('respects measured line capacity including consecutive blank lines and long words', () => {
    const source = 'abcdefghijk\n\n中文沒有空格\nlast';
    const fits = (candidate: string) =>
      candidate.split('\n').reduce((lines, line) => lines + Math.max(1, Math.ceil(graphemes(line).length / 4)), 0) <= 2;
    const pages = paginateText(source, fits);
    expect(pages.join('')).toBe(source);
    expect(pages.every(fits)).toBe(true);
    expect(pages).toContain('abcdefgh');
  });

  it('keeps empty and already-fitting sources as one page', () => {
    expect(paginateText('', () => true)).toEqual(['']);
    expect(paginateText('One\npage', () => true)).toEqual(['One\npage']);
  });

  it('makes progress without corrupting an indivisible glyph when the slot is too small', () => {
    expect(paginateText('👨‍👩‍👧‍👦e\u0301', () => false)).toEqual(['👨‍👩‍👧‍👦', 'e\u0301']);
  });
});
