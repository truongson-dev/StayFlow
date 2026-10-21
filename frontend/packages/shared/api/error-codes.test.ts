import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES, apiErrorCode, isApiErrorCode } from './error-codes';
import { ApiRequestError } from './http-client';

const backendRoot = fileURLToPath(new URL('../../../../backend/src/main/kotlin', import.meta.url));

function kotlinSources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? kotlinSources(join(directory, entry.name))
      : entry.name.endsWith('.kt')
        ? [readFileSync(join(directory, entry.name), 'utf8')]
        : [],
  );
}

/**
 * Codes the backend can emit: quoted literals such as `conflict("…", "TASK_READ_ONLY")`, plus
 * templates such as `"TASK_PROCESS_${kind.name}"` expanded with every Kotlin enum constant.
 */
function backendCodes(): ReadonlySet<string> {
  const sources = kotlinSources(backendRoot);
  const codes = new Set<string>();
  const prefixes = new Set<string>();
  const enumConstants = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(/"([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)"/g)) codes.add(match[1]!);
    for (const match of source.matchAll(/"([A-Z][A-Z0-9_]*_)\$\{\w+(?:\.\w+)*\.name\}"/g)) prefixes.add(match[1]!);
    for (const match of source.matchAll(/enum class \w+[^{]*\{([^}]*)\}/g))
      for (const constant of match[1]!.matchAll(/^\s*([A-Z][A-Z0-9_]*)\b/gm)) enumConstants.add(constant[1]!);
  }
  for (const prefix of prefixes) for (const constant of enumConstants) codes.add(prefix + constant);
  return codes;
}

describe('API error code catalog', () => {
  it('lists each code once', () => {
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length);
  });

  // This scans the Kotlin source tree, including filesystem I/O on shared CI runners.
  it('lists only codes the Kotlin backend emits', () => {
    const emitted = backendCodes();
    expect(emitted.size).toBeGreaterThan(0);
    expect(API_ERROR_CODES.filter((code) => !emitted.has(code))).toEqual([]);
  }, 30_000);

  it('narrows wire codes to catalogued codes', () => {
    expect(isApiErrorCode('TASK_READ_ONLY')).toBe(true);
    expect(isApiErrorCode('BOOKING_CANCEL_PAYMENT_EXISTS')).toBe(false);
    expect(isApiErrorCode(undefined)).toBe(false);
  });

  it('reads the catalogued code of a failed request only', () => {
    const http = (code?: string) => new ApiRequestError({ kind: 'http', message: 'Failed', status: 409, code });
    expect(apiErrorCode(http('TASK_READ_ONLY'))).toBe('TASK_READ_ONLY');
    expect(apiErrorCode(http('BOOKING_CANCEL_PAYMENT_EXISTS'))).toBeUndefined();
    expect(apiErrorCode(http())).toBeUndefined();
    expect(apiErrorCode(new ApiRequestError({ kind: 'network', message: 'Offline' }))).toBeUndefined();
    expect(apiErrorCode(new Error('TASK_READ_ONLY'))).toBeUndefined();
  });
});
