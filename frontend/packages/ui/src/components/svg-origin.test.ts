import { describe, expect, it } from 'vitest';
import * as assets from '../assets/index';
import { originViewBox } from './svg-origin';

describe('originViewBox', () => {
  it('moves a Penpot document offset into a translate group', () => {
    const xml =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1443 6619 12 12" fill="none"><circle cx="1449" cy="6625" r="5"/></svg>';
    expect(originViewBox(xml)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none"><g transform="translate(-1443 -6619)"><circle cx="1449" cy="6625" r="5"/></g></svg>',
    );
  });

  it('keeps artwork that already starts at the origin, or has no view box, unchanged', () => {
    const origin = '<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>';
    const bare = '<svg width="4" height="4"><path d="M0 0"/></svg>';
    expect(originViewBox(origin)).toBe(origin);
    expect(originViewBox(bare)).toBe(bare);
  });

  it('handles negative and fractional offsets, comma separators and trailing whitespace', () => {
    expect(originViewBox("<svg viewBox='-2.5,1793.5 42 42'><g/></svg>\n  ")).toBe(
      '<svg viewBox=\'0 0 42 42\'><g transform="translate(2.5 -1793.5)"><g/></g></svg>\n  ',
    );
  });

  it('leaves every shared SVG asset well formed and anchored at the origin', () => {
    const sources = Object.values<unknown>(assets).filter(
      (value): value is { xml: string } => typeof value === 'object' && value !== null && 'xml' in value,
    );
    expect(sources.length).toBeGreaterThan(50);
    for (const { xml } of sources) {
      const result = originViewBox(xml);
      const root = /<svg[^>]*>/.exec(result)?.[0] ?? '';
      expect(root).not.toMatch(/viewBox=["'](?!0 0 )/);
      // The artwork itself is untouched: only the root's view box and one wrapping group change.
      const body = xml.slice(xml.indexOf('>', xml.indexOf('<svg')) + 1, xml.lastIndexOf('</svg>'));
      expect(result).toContain(body);
    }
  });
});
