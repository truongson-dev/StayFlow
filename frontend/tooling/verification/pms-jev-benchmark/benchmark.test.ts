import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { scanPii } from './mask.mjs';
import { factHolds, matchesTarget } from './metrics';
import { formatReport, loadFixtures, runBenchmark, serverLimits, type BenchmarkReport } from './benchmark';

const fixtures = fileURLToPath(new URL('./fixtures/kiotviet', import.meta.url));
const baselinePath = fileURLToPath(new URL('./baseline.json', import.meta.url));
const { screens, pseudonyms } = loadFixtures(fixtures);

describe('KiotViet fixtures', () => {
  it('reads the server limits from the backend configuration', () => {
    expect(serverLimits()).toMatchObject({ maxContextChars: expect.any(Number), maxModelCalls: expect.any(Number) });
  });

  it('contain no PII-shaped value that is not a registered pseudonym', () => {
    const serialized = screens.map((screen) => JSON.stringify(screen)).join('\n');
    expect(scanPii(serialized, pseudonyms).unregistered).toEqual({});
  });

  it.each(screens.map((screen) => [screen.truth.screen, screen] as const))(
    '%s ground truth is checkable in both captures',
    (_name, { truth, a, b }) => {
      expect([a.screen, b.screen]).toEqual([truth.screen, truth.screen]);
      for (const fact of truth.facts)
        expect({ fact, a: factHolds(fact, a.dom), b: factHolds(fact, b.dom) }).toEqual({ fact, a: true, b: true });
      for (const target of truth.targets)
        for (const capture of [a, b])
          expect({
            target: target.label,
            pass: capture.pass,
            count: capture.observation.frames.flatMap((frame) => frame.candidates).filter(matchesTarget(target)).length,
          }).toEqual({ target: target.label, pass: capture.pass, count: 1 });
    },
  );
});

describe('Jev engine baseline', () => {
  it('matches the committed baseline', { timeout: 120_000 }, async () => {
    const report = await runBenchmark(fixtures);
    console.log(formatReport(report));
    if (process.env.PMS_JEV_UPDATE_BASELINE === '1')
      writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    expect(report).toEqual(JSON.parse(readFileSync(baselinePath, 'utf8')) as BenchmarkReport);
  });
});
