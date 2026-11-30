import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boundedMap, mergeReports, partitionTests, shardCount } from './test-shards.mjs';
import { privateExtensionBuild } from '../verification/extension-private-build.mjs';

describe('timing-based placement without coverage reduction', () => {
  it('isolates extension origins without mutating the shared compiled bundle', async () => {
    const source = await mkdtemp(join(tmpdir(), 'stayflow-shard-test-'));
    const original = 'const api="http://localhost:18763";';
    await writeFile(join(source, 'background.js'), original);
    const copies = [];
    try {
      copies.push(...(await Promise.all([privateExtensionBuild(source), privateExtensionBuild(source)])));
      expect(copies[0].env.FE_EXTENSION_FIXTURE_PORT).not.toBe(copies[1].env.FE_EXTENSION_FIXTURE_PORT);
      expect(await readFile(join(source, 'background.js'), 'utf8')).toBe(original);
      for (const copy of copies) {
        expect(await readFile(join(copy.env.FE_CHECKIN_EXTENSION_PATH, 'background.js'), 'utf8')).toContain(
          `http://localhost:${copy.env.FE_EXTENSION_FIXTURE_PORT}`,
        );
      }
      await writeFile(join(source, 'background.js'), 'no fixture origin');
      await expect(privateExtensionBuild(source)).rejects.toThrow('expected fixture origin');
    } finally {
      await Promise.all(copies.map((copy) => copy.cleanup()));
      await rm(source, { recursive: true, force: true });
    }
  });
  it('balances longest files first and includes unknown files exactly once', () => {
    const groups = partitionTests(['a', 'b', 'c', 'new'], 2, { a: 90, b: 60, c: 30 });
    expect(groups.map((group) => group.seconds)).toEqual([120, 90]);
    expect(groups.flatMap((group) => group.files).sort()).toEqual(['a', 'b', 'c', 'new']);
    expect(partitionTests(['a'], 8)).toHaveLength(1);
    expect(() => partitionTests(['a', 'a'], 2)).toThrow();
    expect(() => partitionTests([], 2)).toThrow();
    expect(() => shardCount('0')).toThrow();
    expect(() => shardCount('32')).toThrow();
  });
  it('rejects missing, extra and duplicated execution; preserves failed assertions', () => {
    const report = (name, status = 'passed') => ({
      success: status === 'passed',
      testResults: [{ name, status, assertionResults: [{ status }] }],
    });
    expect(mergeReports([report('a'), report('b')], ['a', 'b']).success).toBe(true);
    expect(mergeReports([report('a', 'failed')], ['a']).numFailedTests).toBe(1);
    expect(mergeReports([report('a', 'pending')], ['a']).success).toBe(false);
    expect(() => mergeReports([report('a')], ['a', 'b'])).toThrow();
    expect(() => mergeReports([report('a'), report('a')], ['a', 'b'])).toThrow();
    expect(() => mergeReports([report('a'), report('b')], ['a'])).toThrow();
  });
  it('limits active workers and finishes siblings after errors', async () => {
    let active = 0;
    let peak = 0;
    const results = await boundedMap([0, 1, 2, 3, 4], 2, async (value) => {
      peak = Math.max(peak, ++active);
      await new Promise((done) => setTimeout(done, 2));
      active--;
      if (value === 1) throw new Error('worker stopped');
      return value;
    });
    expect(peak).toBe(2);
    expect(results).toEqual([0, { error: 'Error: worker stopped' }, 2, 3, 4]);
  });
});
