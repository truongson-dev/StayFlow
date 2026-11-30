import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function validateReport(path, expectedFiles) {
  const report = JSON.parse(readFileSync(path, 'utf8'));
  const results = report.testResults ?? [];
  const assertions = results.flatMap((file) => file.assertionResults ?? []);
  if (!report.success || !assertions.length || assertions.some((test) => test.status !== 'passed'))
    throw new Error('Required tests must be nonempty, with zero failures, skips or todos');
  if (results.some((file) => file.status !== 'passed' || !file.assertionResults?.length))
    throw new Error('Every selected test file must execute passing assertions');
  if (expectedFiles) {
    const actual = results.map((file) => resolve(file.name)).sort();
    const expected = expectedFiles.map((file) => resolve(file)).sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      throw new Error('Executed test files do not match the selected portfolio');
  }
  console.info(`Verified ${assertions.length} required tests in ${results.length} files; none skipped.`);
  return assertions.length;
}
