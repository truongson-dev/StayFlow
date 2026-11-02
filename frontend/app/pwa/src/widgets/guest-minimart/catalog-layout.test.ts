import { describe, expect, it } from 'vitest';
import { catalogCardHeight, catalogRows } from './catalog-layout';

describe('catalog density', () => {
  it('shows six products in the available mobile shop slot', () => {
    expect(catalogRows(340, 106)).toBe(3);
    expect(catalogRows(339, 106)).toBe(2);
    expect(catalogRows(340, 108)).toBe(3);
    expect(catalogRows(339, 108)).toBe(2);
    expect(catalogRows(406, 130)).toBe(3);
    expect(catalogRows(405, 130)).toBe(2);
    expect(catalogRows(454, 146)).toBe(3);
    expect(catalogRows(600, 146)).toBe(3);
  });
  it('reduces rows instead of shrinking readable text and touch targets', () => {
    expect(catalogRows(453, 146)).toBe(2);
    expect(catalogRows(270, 146)).toBe(1);
    expect(catalogRows(0, 146)).toBe(1);
  });
  it('responds to taller cards caused by large text or long prices', () => {
    expect(catalogRows(454, 180)).toBe(2);
    expect(catalogRows(600, 190)).toBe(3);
  });
});

describe('catalog card breathing space', () => {
  it('stretches within a cap and restores compact rows after a viewport shrink', () => {
    for (const [height, expectedRows, expectedCard] of [
      [521, 3, 144],
      [344, 3, 109],
      [257, 2, 124],
      [521, 3, 144],
    ]) {
      const rows = catalogRows(height!, 108);
      expect(rows).toBe(expectedRows);
      expect(catalogCardHeight(height!, 108, rows)).toBe(expectedCard);
    }
  });
  it('never shrinks intrinsically taller accessible content to the visual cap', () => {
    expect(catalogCardHeight(400, 180, 2)).toBe(180);
  });
});
