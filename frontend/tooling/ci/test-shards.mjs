// Timing affects placement only. The selected portfolio always defines coverage.
import { resolve } from 'node:path';

export function shardCount(value, fallback = 1) {
  const count = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 16) throw new Error('Shard count must be 1..16');
  return count;
}

export function partitionTests(files, count, timings = {}) {
  shardCount(count);
  if (!files.length || new Set(files).size !== files.length) throw new Error('Empty or duplicate test selection');
  const weight = (file) => (Number.isFinite(timings[file]) && timings[file] > 0 ? timings[file] : 30);
  const groups = Array.from({ length: Math.min(count, files.length) }, () => ({ files: [], seconds: 0 }));
  for (const file of [...files].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
    const group = groups.reduce((best, next) => (next.seconds < best.seconds ? next : best));
    group.files.push(file);
    group.seconds += weight(file);
  }
  return groups;
}

export function mergeReports(reports, files) {
  const testResults = reports.flatMap((report) => report.testResults ?? []);
  const actual = testResults.map((test) => resolve(test.name)).sort();
  const expected = files.map((file) => resolve(file)).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error('Shard coverage missing, duplicate or unexpected files');
  const assertions = testResults.flatMap((test) => test.assertionResults ?? []);
  const passed = assertions.filter((test) => test.status === 'passed').length;
  const failed = assertions.filter((test) => test.status === 'failed').length;
  return {
    success: reports.every((report) => report.success) && assertions.length > 0 && passed === assertions.length,
    numTotalTests: assertions.length,
    numPassedTests: passed,
    numFailedTests: failed,
    numPendingTests: assertions.length - passed - failed,
    numTotalTestSuites: testResults.length,
    testResults,
  };
}

export async function boundedMap(items, count, execute) {
  shardCount(count);
  let next = 0;
  const results = new Array(items.length);
  await Promise.all(
    Array.from({ length: Math.min(items.length, count) }, async () => {
      while (next < items.length) {
        const index = next++;
        try {
          results[index] = await execute(items[index], index);
        } catch (error) {
          results[index] = { error: String(error) };
        }
      }
    }),
  );
  return results;
}
