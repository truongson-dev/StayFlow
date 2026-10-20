import { describe, expect, it } from 'vitest';
import { createMasker, scanPii } from './mask.mjs';

const key = 'unit-test-key-0123456789';

describe('PMS fixture masker', () => {
  it('masks names, secrets, phones, identity numbers and emails deterministically', () => {
    const masker = createMasker({ key, secrets: ['demoshop1'], names: ['Nguyễn Văn An'] });
    const page = {
      url: 'https://hotel.example.vn/demoshop1/p/rooms',
      text: 'Khách Nguyễn Văn An · 0912 345 678 · CCCD 001203004005 · an@example.com',
      nested: [{ name: 'NGUYỄN VĂN AN', title: '+84912345678' }],
    };
    const masked = masker.mask(page);
    const serialized = JSON.stringify(masked);
    expect(masker.leaksOriginal(serialized)).toBe(false);
    for (const original of [
      'demoshop1',
      'Nguyễn Văn An',
      'NGUYỄN VĂN AN',
      '0912 345 678',
      '001203004005',
      'an@example.com',
    ])
      expect(serialized).not.toContain(original);
    expect(masked.url).toMatch(/^https:\/\/hotel\.example\.vn\/masked-[a-z]{6}\/p\/rooms$/u);
    // Shape is kept so a later engine phase can still be measured on recognizing it.
    expect(masked.text).toMatch(
      /Khách Khách [A-Z]{4} · 0\d{3} \d{3} \d{3} · CCCD \d{12} · user-[a-z]{6}@example\.invalid/u,
    );
    expect(masked.nested[0].name).toMatch(/^KHÁCH [A-Z]{4}$/u);
    expect(masked.nested[0].title).toMatch(/^\+84\d{9}$/u);
    // Same key, same value: identical pseudonym, independent of the call.
    expect(createMasker({ key, secrets: ['demoshop1'], names: ['Nguyễn Văn An'] }).mask(page)).toEqual(masked);
    expect(createMasker({ key: `${key}-other`, names: ['Nguyễn Văn An'] }).mask(page.text)).not.toBe(masked.text);
  });

  it('matches NFD spellings of a known name and leaves ordinary data alone', () => {
    const masker = createMasker({ key, names: ['Trần Thị Bình'] });
    const nfd = 'Phòng 101 – Trần Thị Bình'.normalize('NFD');
    const masked = masker.mask(nfd);
    expect(masked).not.toContain('Trần Thị Bình'.normalize('NFD'));
    expect(masked.normalize('NFC')).toMatch(/^Phòng 101 – Khách [A-Z]{4}$/u);
    const ordinary = 'Giá 1.500.000 · 03/11/2026 14:00 · HD000046 · Phòng P.302 · Hotline 1900 6522';
    expect(masker.mask(ordinary)).toBe(ordinary);
  });

  it('keeps a stay length after a phone and leaves generated element ids alone', () => {
    const masker = createMasker({ key });
    // Room card text and Kendo ids as KiotViet renders them.
    const card = masker.mask('EXE802 0900000444 1 ngày / 1 ngày 12 giờ');
    expect(card).toMatch(/^EXE802 0\d{9} 1 ngày \/ 1 ngày 12 giờ$/u);
    expect(card).not.toContain('0900000444');
    const ids = 'k-03240167-5772-2491-933d-a1c6c42c6184 k-b8e8b700-906b-439e-862c-269103483200';
    expect(masker.mask(ids)).toBe(ids);
    expect(masker.pseudonyms()).toEqual([{ value: card.split(' ')[1], kind: 'phone' }]);
  });

  it('keeps a digit secret digit-shaped so the engine can still find it', () => {
    const masker = createMasker({ key, secrets: ['912345678', 'demoshop1'] });
    const masked = masker.mask('912345678 · demoshop1');
    expect(masked).toMatch(/^\d{9} · masked-[a-z]{6}$/u);
    expect(masked).not.toContain('912345678');
    expect(masker.pseudonyms().map((item) => item.kind)).toEqual(['secret', 'secret']);
  });

  it('is idempotent on its own pseudonyms', () => {
    const masker = createMasker({ key, names: ['Lê Văn Cường'] });
    const once = masker.mask('Lê Văn Cường 0987654321');
    expect(masker.mask(once)).toBe(once);
  });

  it('counts registered pseudonyms by kind and reports unregistered PII shapes', () => {
    const masker = createMasker({ key, names: ['Phạm Minh Đức'] });
    const masked = masker.mask('Phạm Minh Đức gọi 0901234567 và Phạm Minh Đức');
    const scan = scanPii(`${masked} 0377777777 x@y.vn`, masker.pseudonyms());
    expect(scan.found).toEqual({ name: 2, phone: 1 });
    expect(scan.unregistered).toEqual({ phone: 1, email: 1 });
    expect(scanPii(masked, masker.pseudonyms()).unregistered).toEqual({});
  });

  it('rejects a weak key', () => {
    expect(() => createMasker({ key: 'short' })).toThrow('Masking key');
  });
});
