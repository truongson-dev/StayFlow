import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NavigationLimits } from '../../../packages/entities/pms-automation/index';
import {
  fingerprint,
  FINGERPRINT_VERSION,
  maskModelInput,
  modelPrivacy,
} from '../../../packages/features/sync-pms/index';
import type { Pseudonym } from './mask.mjs';
import {
  factHolds,
  factInModelView,
  piiExposure,
  promptBudget,
  screenIdentity,
  targeting,
  type Capture,
  type ScreenTruth,
} from './metrics';

export type ScreenFixture = { truth: ScreenTruth; a: Capture; b: Capture };

/** Goal used for the prompt-size run: the daily sync read the redesign targets. */
export const BENCHMARK_GOAL =
  'Open the screen that lists every room with its room type, floor and current status, then read it';

const readJson = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

export function loadFixtures(directory: string) {
  const screens: ScreenFixture[] = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((screen) => ({
      truth: readJson<ScreenTruth>(join(directory, screen, 'truth.json')),
      a: readJson<Capture>(join(directory, screen, 'a.json')),
      b: readJson<Capture>(join(directory, screen, 'b.json')),
    }));
  return { screens, pseudonyms: readJson<Pseudonym[]>(join(directory, 'pii.json')) };
}

/** Server defaults are read from the backend configuration, the one place that defines them. */
export function serverLimits(): NavigationLimits {
  const source = readFileSync(
    new URL(
      '../../../../backend/src/main/kotlin/com/diid/stayflow/pmsautomation/infrastructure/config/PmsAutomationConfiguration.kt',
      import.meta.url,
    ),
    'utf8',
  );
  const value = (key: string) => {
    const match = new RegExp(`stayflow\\.pmsautomation\\.${key}:(\\d+)\\}`, 'u').exec(source);
    if (!match) throw new Error(`Default for stayflow.pmsautomation.${key} not found`);
    return Number(match[1]);
  };
  return {
    maxSteps: value('max-steps'),
    maxModelCalls: value('max-model-calls'),
    maxDurationMs: value('max-duration-ms'),
    maxObservations: value('max-observations'),
    maxContextChars: value('max-context-chars'),
    recordSteps: value('record-steps'),
    maxRunSteps: value('max-run-steps'),
  };
}

export async function runBenchmark(directory: string) {
  const { screens, pseudonyms } = loadFixtures(directory);
  const limits = serverLimits();
  const identity = await screenIdentity(
    screens.map(({ truth, a, b }) => ({ screen: truth.screen, a: a.observation, b: b.observation })),
  );
  const targets = await targeting(screens.map(({ truth, a, b }) => ({ truth, a: a.observation, b: b.observation })));
  const prompt = [];
  const facts = [];
  const modelInputs: string[] = [];
  for (const { truth, a, b } of screens) {
    const record = await promptBudget(a.observation, BENCHMARK_GOAL, limits);
    modelInputs.push(...record.modelInputs);
    const { modelInputs: screenInputs, ...numbers } = record;
    prompt.push({ screen: truth.screen, ...numbers, pii: piiExposure(screenInputs, pseudonyms).found });
    // The model view is the canonical as the server masks it for a model.
    const evidence = await fingerprint(a.observation);
    const canonical = maskModelInput(evidence.canonical, modelPrivacy(evidence));
    facts.push({
      screen: truth.screen,
      facts: truth.facts.length,
      holdInBoth: truth.facts.filter((fact) => factHolds(fact, a.dom) && factHolds(fact, b.dom)).length,
      inModelView: truth.facts.filter((fact) => factInModelView(fact, canonical)).length,
      missingFromModelView: truth.facts
        .filter((fact) => !factInModelView(fact, canonical))
        .map((fact) => `${fact.kind}:${fact.value}`),
    });
  }
  return {
    engine: FINGERPRINT_VERSION,
    limits,
    identity,
    targeting: targets,
    prompt,
    pii: piiExposure(modelInputs, pseudonyms).found,
    facts,
  };
}

export type BenchmarkReport = Awaited<ReturnType<typeof runBenchmark>>;

export function formatReport(report: BenchmarkReport) {
  const lines = [
    `Jev baseline (${report.engine}); limits maxContextChars=${report.limits.maxContextChars} maxModelCalls=${report.limits.maxModelCalls}`,
    `Screen identity: ${report.identity.stable}/${report.identity.total} stable across captures; ` +
      `${report.identity.distinctPairs}/${report.identity.pairs} screen pairs distinct`,
    `Targets (learned locator -> right element, both directions): ${JSON.stringify(report.targeting.outcomes)}`,
    `All candidates: ${report.targeting.all.survived}/${report.targeting.all.learnable} learnable locators survive ` +
      `(${report.targeting.all.candidates} candidates, ${report.targeting.all.records} records kept by structure)`,
    `PII pseudonyms reaching model inputs: ${JSON.stringify(report.pii)}`,
    '',
    'screen          stable changed describe  goalCtx explore(ch/choices) prompt denied stop',
  ];
  for (const item of report.prompt) {
    const identity = report.identity.screens.find((entry) => entry.screen === item.screen)!;
    const fact = report.facts.find((entry) => entry.screen === item.screen)!;
    lines.push(
      [
        item.screen.padEnd(15),
        String(identity.stable).padEnd(6),
        String(identity.changedLines).padStart(7),
        String(item.describeChars).padStart(9),
        String(item.firstGoalContextChars ?? '-').padStart(8),
        `${item.firstExplore?.choiceChars ?? '-'}/${item.firstExplore?.choices ?? '-'}`.padStart(19),
        String(item.maxPromptChars).padStart(6),
        String(item.deniedBeforeStop).padStart(6),
        ` ${item.code ?? item.outcome}`,
        ` facts ${fact.holdInBoth}/${fact.facts} in DOM, ${fact.inModelView} in model view`,
      ].join(' '),
    );
  }
  return lines.join('\n');
}
