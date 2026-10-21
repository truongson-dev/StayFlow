// pnpm's advisory response must be complete; network errors never become a clean scan.
import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
// Reviewed exceptions stop applying on their `until` date, so an unpatched advisory blocks again.
const exceptions = JSON.parse(readFileSync(new URL('cve-exceptions.json', import.meta.url), 'utf8')).filter(
  (exception) => Date.now() < Date.parse(exception.until),
);
const excepted = (advisory) =>
  exceptions.some(
    (exception) =>
      exception.package === advisory.module_name &&
      [advisory.github_advisory_id, ...(advisory.cves ?? [])].some((id) => exception.ids.includes(id)),
  );
if (!report.advisories || !report.metadata?.vulnerabilities || report.error)
  throw new Error('Incomplete pnpm audit response');
const advisories = Object.values(report.advisories);
if (Object.values(report.metadata.vulnerabilities).some((count) => count > 0) && !advisories.length)
  throw new Error('Missing advisory details');
let blocked = 0;
let skipped = 0;
for (const advisory of advisories) {
  if (!['info', 'low', 'moderate', 'high', 'critical'].includes(advisory.severity))
    throw new Error('Unknown advisory severity');
  const score = advisory.cvss?.score ?? advisory.cvss_score ?? 0;
  if (typeof score !== 'number' || !Number.isFinite(score)) throw new Error('Invalid CVSS score');
  if (!['high', 'critical'].includes(advisory.severity) && score < 7) continue;
  if (excepted(advisory)) skipped++;
  else blocked++;
}
console.info(
  `Dependency audit: ${advisories.length} advisories, ${blocked} exceed HIGH/CRITICAL or CVSS >= 7, ${skipped} excepted until reviewed.`,
);
if (blocked) process.exitCode = 1;
