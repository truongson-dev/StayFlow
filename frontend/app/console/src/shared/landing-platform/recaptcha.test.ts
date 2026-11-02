import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecaptchaApi } from './recaptcha';

interface FakeScript {
  src: string;
  async: boolean;
  onerror: (() => void) | null;
  remove: () => void;
}

describe('reCAPTCHA script loader', () => {
  let appended: FakeScript[];
  let win: Record<string, unknown>;

  beforeEach(() => {
    vi.resetModules();
    appended = [];
    win = {};
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {
      createElement: () => ({ src: '', async: false, onerror: null, remove: vi.fn() }) satisfies FakeScript,
      head: { appendChild: (script: FakeScript) => appended.push(script) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('adds one explicit-render script and resolves every caller when Google calls back', async () => {
    const { loadRecaptcha, RECAPTCHA_SCRIPT } = await import('./recaptcha');
    const first = loadRecaptcha('vi');
    const second = loadRecaptcha('en');
    expect(appended).toHaveLength(1);
    expect(appended[0]?.src).toBe(`${RECAPTCHA_SCRIPT}?render=explicit&onload=__stayflowRecaptchaReady&hl=vi`);
    const api: RecaptchaApi = { render: () => 0, reset: () => undefined };
    win.grecaptcha = api;
    (win.__stayflowRecaptchaReady as () => void)();
    await expect(first).resolves.toBe(api);
    await expect(second).resolves.toBe(api);
  });

  it('forgets a failed load so a later form retries', async () => {
    const { loadRecaptcha } = await import('./recaptcha');
    const failed = loadRecaptcha('ko');
    appended[0]?.onerror?.();
    await expect(failed).rejects.toThrow('could not be loaded');
    expect(appended[0]?.remove).toHaveBeenCalled();
    void loadRecaptcha('ko').catch(() => undefined);
    expect(appended).toHaveLength(2);
  });
});

describe('reCAPTCHA size', () => {
  it('uses the compact checkbox when the normal frame does not fit the form column', async () => {
    const { recaptchaSize } = await import('./recaptcha');
    expect(recaptchaSize(304)).toBe('normal');
    expect(recaptchaSize(560)).toBe('normal');
    expect(recaptchaSize(303)).toBe('compact');
    expect(recaptchaSize(216)).toBe('compact');
  });
});
