import { afterEach, describe, expect, it, vi } from 'vitest';
import { printDocument } from './printing';

const sheet = (...rules: string[]) => ({ cssRules: rules.map((cssText) => ({ cssText })) });
const crossOrigin = {
  get cssRules() {
    throw new DOMException('blocked', 'SecurityError');
  },
};

function printWindow({ decode = async () => undefined }: { decode?: () => Promise<void> } = {}) {
  const css = { textContent: '' };
  const target = {
    opener: {},
    closed: false,
    close: vi.fn(),
    focus: vi.fn(),
    print: vi.fn(),
    addEventListener: vi.fn(),
    document: {
      title: '',
      documentElement: { lang: '' },
      fonts: { ready: Promise.resolve() },
      images: [{ decode }],
      head: { append: vi.fn() },
      body: { append: vi.fn() },
      createElement: () => css,
      importNode: (node: unknown) => node,
    },
  };
  return { css, target };
}

function open(target: unknown) {
  vi.stubGlobal('window', {
    open: vi.fn(() => target),
    document: { documentElement: { lang: 'vi' } },
  });
}

const paper = {
  getBoundingClientRect: () => ({ width: 397, height: 560 }),
  ownerDocument: { styleSheets: [sheet('.card { color: red; }'), crossOrigin, sheet('.qr { width: 10px; }')] },
} as unknown as HTMLElement;

afterEach(() => vi.unstubAllGlobals());

describe('printing a document', () => {
  it('keeps the plain snapshot for a statement that brings its own styles', async () => {
    const { css, target } = printWindow();
    open(target);
    await expect(printDocument(paper, 'Hóa đơn')).resolves.toBe(true);
    expect(css.textContent).toBe('body { margin: 0; padding: 0; background: white; }');
    expect(target.print).toHaveBeenCalledOnce();
  });

  it('carries the page styles to a paper and fits it on its sheet, skipping what it may not read', async () => {
    const { css, target } = printWindow();
    open(target);
    await expect(printDocument(paper, 'In mã QR', { width: 105, height: 148 })).resolves.toBe(true);
    expect(css.textContent).toContain('.card { color: red; }');
    expect(css.textContent).toContain('.qr { width: 10px; }');
    expect(css.textContent).toContain('@page { size: 105mm 148mm; margin: 0; }');
    expect(css.textContent).toMatch(/zoom: 0\.9\d+/);
    expect(target.document.title).toBe('In mã QR');
  });

  it('does not let a font that never arrives hold the paper back', async () => {
    vi.useFakeTimers();
    try {
      const { target } = printWindow();
      target.document.fonts.ready = new Promise<void>(() => undefined);
      open(target);
      const printing = printDocument(paper, 'In mã QR', { width: 105, height: 148 });
      await vi.advanceTimersByTimeAsync(3000);
      await expect(printing).resolves.toBe(true);
      expect(target.print).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for the QR image before opening the print dialog', async () => {
    let drawn = () => undefined as void;
    const { target } = printWindow({ decode: () => new Promise<void>((done) => (drawn = done)) });
    open(target);
    const printing = printDocument(paper, 'In mã QR', { width: 105, height: 148 });
    await Promise.resolve();
    await Promise.resolve();
    expect(target.print).not.toHaveBeenCalled();
    drawn();
    await expect(printing).resolves.toBe(true);
    expect(target.print).toHaveBeenCalledOnce();
  });

  it('reports a blocked window or a failed image, and leaves no blank window behind', async () => {
    open(null);
    await expect(printDocument(paper, 'In mã QR')).resolves.toBe(false);
    const { target } = printWindow({ decode: () => Promise.reject(new Error('broken')) });
    open(target);
    await expect(printDocument(paper, 'In mã QR', { width: 105, height: 148 })).resolves.toBe(false);
    expect(target.close).toHaveBeenCalledOnce();
    expect(target.print).not.toHaveBeenCalled();
  });

  it('prints nothing without an element', async () => {
    await expect(printDocument(null, 'In mã QR')).resolves.toBe(false);
  });
});
