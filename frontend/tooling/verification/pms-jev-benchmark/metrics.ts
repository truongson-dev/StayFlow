import type {
  BrowserCandidate,
  BrowserNavigationPort,
  BrowserObservation,
} from '../../../packages/shared/platform/index';
import type {
  NavigationDecision,
  NavigationDecisionRequest,
  NavigationEvidence,
  NavigationLimits,
} from '../../../packages/entities/pms-automation/index';
import {
  fingerprint,
  learnableAction,
  resolveCachedAction,
  screenLocators,
  maskModelInput,
  maskModelJson,
  modelPrivacy,
  navigatePms,
  navigationPromptChars,
  type NavigationBackend,
} from '../../../packages/features/sync-pms/index';
import { scanPii, type PiiKind, type Pseudonym } from './mask.mjs';

/**
 * Offline metrics of the CURRENT Jev navigation engine. Every number comes
 * from the engine's own modules (fingerprint, locator, runner) applied to
 * captured observations; nothing here re-implements engine behaviour.
 */

export type DomElement = {
  i: number;
  p: number;
  tag: string;
  cls?: string[];
  attrs?: Record<string, string>;
  text?: string;
  hidden?: boolean;
  style?: Record<string, string>;
};
export type DomFrame = { url: string; elements: DomElement[] };
export type Capture = {
  screen: string;
  pass: 'a' | 'b';
  url: string;
  settle: { settled: boolean; settleMs: number };
  observation: BrowserObservation;
  dom: DomFrame[];
};
/**
 * An element a learned edge must keep reaching, identified by an oracle the engine does not
 * use: role, accessible name, and when needed its text, URL and the roles of its nearest ancestors.
 */
export type TargetTruth = {
  label: string;
  role: string;
  name: string;
  text?: string;
  url?: string;
  ancestorRoles?: string[];
  /** A record (room card, table row) resolves only with the record key the run is about. */
  rowKey?: string;
};
/**
 * A business fact visible on the screen: `text` is an element's own text, compared in NFC
 * (some screens render decomposed Vietnamese), or the value of its `attribute` (a read-only
 * input). `ancestorId` must be on that element or one ancestor (one room card) and only
 * locates the fact. `ancestorClass` must be there too and IS part of the fact: the PMS shows
 * that status by a class (colour), so the fact reaches a model only if the class does.
 */
export type FactTruth = {
  kind: 'hotel' | 'roomType' | 'room' | 'floor' | 'status' | 'stay';
  value: string;
  text: string;
  attribute?: string;
  ancestorClass?: string;
  ancestorId?: string;
};
export type ScreenTruth = { screen: string; summary: string; targets: TargetTruth[]; facts: FactTruth[] };

/** Leaf lines of a canonical tree, used only to explain why two fingerprints differ. */
function lines(canonical: string) {
  const result: string[] = [];
  const walk = (value: unknown, path: string) => {
    if (typeof value === 'string') result.push(`${path}=${value}`);
    else if (Array.isArray(value)) value.forEach((item) => walk(item, path));
    else if (value && typeof value === 'object') {
      const node = value as Record<string, unknown>;
      const label = typeof node.role === 'string' ? `${path}/${node.role}` : path;
      for (const [key, item] of Object.entries(node)) if (key !== 'role') walk(item, `${label}.${key}`);
    }
  };
  walk(JSON.parse(canonical), '');
  return result;
}
function difference(a: string[], b: string[]) {
  const counts = new Map<string, number>();
  for (const line of b) counts.set(line, (counts.get(line) ?? 0) + 1);
  const missing: string[] = [];
  for (const line of a) {
    const left = counts.get(line) ?? 0;
    if (left > 0) counts.set(line, left - 1);
    else missing.push(line);
  }
  return missing;
}

/**
 * Graph identity is the screen signature (`evidence.screen.id`): capture a and b of one
 * screen must share it, two screens must not. The exact page hash (`state`) only guards
 * one approved action and is expected to change between visits; it is reported, not scored.
 */
export async function screenIdentity(pairs: Array<{ screen: string; a: BrowserObservation; b: BrowserObservation }>) {
  const screens = await Promise.all(
    pairs.map(async ({ screen, a, b }) => {
      const [left, right] = await Promise.all([fingerprint(a), fingerprint(b)]);
      const removed = difference(left.screen.skeleton, right.screen.skeleton);
      const added = difference(right.screen.skeleton, left.screen.skeleton);
      const canonical = [lines(left.canonical), lines(right.canonical)] as const;
      return {
        screen,
        stable: left.screen.id === right.screen.id,
        id: left.screen.id,
        route: left.screen.route,
        skeleton: left.screen.skeleton.length,
        exactStable: left.state === right.state,
        canonicalChars: left.canonical.length,
        changedLines: difference(...canonical).length + difference(canonical[1], canonical[0]).length,
        examples: [
          ...(left.screen.route === right.screen.route ? [] : [`route ${left.screen.route} -> ${right.screen.route}`]),
          ...removed.slice(0, 3).map((line) => `- ${line}`),
          ...added.slice(0, 3).map((line) => `+ ${line}`),
        ],
      };
    }),
  );
  const collisions: Array<[string, string]> = [];
  for (const [index, left] of screens.entries())
    for (const right of screens.slice(index + 1))
      if (left.id === right.id) collisions.push([left.screen, right.screen]);
  return {
    screens,
    stable: screens.filter((item) => item.stable).length,
    total: screens.length,
    distinctPairs: (screens.length * (screens.length - 1)) / 2 - collisions.length,
    pairs: (screens.length * (screens.length - 1)) / 2,
    collisions,
  };
}

export type TargetOutcome = 'EXACT' | 'MISS' | 'AMBIGUOUS' | 'WRONG' | 'NOT_LEARNABLE' | 'ABSENT';
export const matchesTarget = (truth: TargetTruth) => (candidate: BrowserCandidate) =>
  candidate.role === truth.role &&
  candidate.name === truth.name &&
  (truth.text === undefined || candidate.text === truth.text) &&
  (truth.url === undefined || candidate.url === truth.url) &&
  (truth.ancestorRoles === undefined ||
    truth.ancestorRoles.join('>') ===
      candidate.ancestors
        .slice(-truth.ancestorRoles.length)
        .map((ancestor) => ancestor.role)
        .join('>'));

/** The descriptor the engine learns for `candidate` on `from`, or undefined when it would not
 * find that same candidate again on `from` itself (the runner never stores such an edge). */
function learn(candidate: BrowserCandidate, from: NavigationEvidence, locators: (item: BrowserCandidate) => string) {
  const action = {
    kind: 'CLICK' as const,
    frameId: candidate.frameId,
    ref: candidate.ref,
    locator: locators(candidate),
  };
  return learnableAction(action, from) ? action : undefined;
}

const isRecord = (action: { locator: string }) =>
  (JSON.parse(action.locator) as { strategies: string[][] }).strategies.some((strategy) => strategy[0] === 'record');

/**
 * Replays what a learned edge does on a later day: the descriptor the engine learns on
 * capture A (`screenLocators`) is resolved by the engine's own `resolveCachedAction` on B.
 * MISS: nothing resolved while the target is there once; AMBIGUOUS: nothing resolved and
 * the target itself is not unique on B; WRONG: another element resolved.
 */
export function targetSurvival(target: TargetTruth, from: NavigationEvidence, to: NavigationEvidence): TargetOutcome {
  const source = from.candidates.filter(matchesTarget(target));
  if (source.length !== 1) return 'ABSENT';
  const action = learn(source[0]!, from, screenLocators(from.candidates));
  if (!action) return 'NOT_LEARNABLE';
  const resolved = resolveCachedAction(action, to, target.rowKey);
  if (!resolved) return to.candidates.filter(matchesTarget(target)).length > 1 ? 'AMBIGUOUS' : 'MISS';
  const hit = to.candidates.find((item) => item.frameId === resolved.frameId && item.ref === resolved.ref);
  return hit && matchesTarget(target)(hit) ? 'EXACT' : 'WRONG';
}

/** Share of every clickable candidate whose learned descriptor would still resolve on the other capture.
 * Records (room cards, table rows) resolve only with a record key, so they are counted apart. */
export function candidateSurvival(from: NavigationEvidence, to: NavigationEvidence) {
  const locators = screenLocators(from.candidates);
  let learnable = 0;
  let survived = 0;
  let records = 0;
  for (const candidate of from.candidates) {
    const action = learn(candidate, from, locators);
    if (!action) continue;
    if (isRecord(action)) {
      records++;
      continue;
    }
    learnable++;
    if (resolveCachedAction(action, to)) survived++;
  }
  return { candidates: from.candidates.length, learnable, survived, records };
}

export async function targeting(screens: Array<{ truth: ScreenTruth; a: BrowserObservation; b: BrowserObservation }>) {
  const outcomes: Record<TargetOutcome, number> = {
    EXACT: 0,
    MISS: 0,
    AMBIGUOUS: 0,
    WRONG: 0,
    NOT_LEARNABLE: 0,
    ABSENT: 0,
  };
  const details: Array<{ screen: string; label: string; ab: TargetOutcome; ba: TargetOutcome }> = [];
  const all = { candidates: 0, learnable: 0, survived: 0, records: 0 };
  for (const { truth, a, b } of screens) {
    const [left, right] = await Promise.all([fingerprint(a), fingerprint(b)]);
    for (const target of truth.targets) {
      const ab = targetSurvival(target, left, right);
      const ba = targetSurvival(target, right, left);
      outcomes[ab]++;
      outcomes[ba]++;
      details.push({ screen: truth.screen, label: target.label, ab, ba });
    }
    for (const [from, to] of [
      [left, right],
      [right, left],
    ] as const) {
      const result = candidateSurvival(from, to);
      all.candidates += result.candidates;
      all.learnable += result.learnable;
      all.survived += result.survived;
      all.records += result.records;
    }
  }
  return { outcomes, details, all };
}

/** What the engine would send toward a model for one screen, and how long it can keep exploring there. */
export type PromptRecord = {
  describeChars: number;
  describeOverServerLimit: boolean;
  firstGoalContextChars?: number;
  firstExplore?: { contextChars: number; choices: number; choiceChars: number; candidates: number };
  maxContextChars: number;
  /** The largest decision as the server counts it against the context limit (NavigationQuestion.promptChars). */
  maxPromptChars: number;
  deniedBeforeStop: number;
  modelCalls: number;
  outcome: string;
  code?: string;
  modelInputs: string[];
};

/** The server rejects evidence whose canonical exceeds this (NavigationModels.kt `NavigationEvidence`). */
export const SERVER_CANONICAL_LIMIT = 200_000;

/** What the server sends the description model: the canonical tree masked by the shared privacy rules. */
export function describeModelInput(evidence: NavigationEvidence) {
  return maskModelInput(evidence.canonical, modelPrivacy(evidence));
}

/**
 * What the server sends a decision model beside the goal (NavigationModelsHttp.kt): context and choices as the
 * runner masked them, and the action element the server masks by the same rules.
 */
export function decisionModelInputs(request: NavigationDecisionRequest) {
  const element =
    request.action &&
    request.source.candidates.find(
      (item) => item.frameId === request.action!.frameId && item.ref === request.action!.ref,
    );
  const privacy = modelPrivacy(request.source, request.target);
  return [
    request.context,
    ...request.choices.map((choice) => choice.description),
    ...(element
      ? [
          JSON.stringify(
            maskModelJson(
              {
                role: element.role,
                name: element.name,
                text: element.text ?? '',
                url: element.url ?? '',
                ancestors: element.ancestors,
              },
              privacy,
            ),
          ),
        ]
      : []),
  ];
}

/**
 * Runs the real `navigatePms` against one static screen. The fake backend
 * never says the goal is reached, picks the first offered control and denies
 * it at Guard, so the run keeps exploring this screen until the engine itself
 * stops. Nothing is clicked. `modelInputs` are exactly the strings the server
 * forwards to a model: the canonical tree for a description, and goal,
 * context, choices and action element for a decision (NavigationModelsHttp.kt).
 */
export async function promptBudget(observation: BrowserObservation, goal: string, limits: NavigationLimits) {
  const record: PromptRecord = {
    describeChars: 0,
    describeOverServerLimit: false,
    maxContextChars: 0,
    maxPromptChars: 0,
    deniedBeforeStop: 0,
    modelCalls: 0,
    outcome: '',
    modelInputs: [goal],
  };
  const clone = () => JSON.parse(JSON.stringify(observation)) as BrowserObservation;
  const browser: BrowserNavigationPort = {
    observe: async () => clone(),
    settle: async () => undefined,
    execute: async () => {
      throw new Error('Benchmark backend never approves an action');
    },
    open: async () => {
      throw new Error('A benchmark screen is one static capture');
    },
    scroll: async () => {
      throw new Error('A benchmark screen is one static capture');
    },
  };
  let decisions = 0;
  const answer = (request: NavigationDecisionRequest): string => {
    if (request.kind === 'EXPLORE' || request.kind === 'RECOVER' || request.kind === 'FRONTIER')
      return request.choices[0]?.id ?? 'NONE';
    if (request.kind === 'GUARD') {
      record.deniedBeforeStop++;
      return 'NO';
    }
    return request.kind === 'JUDGE' ? 'FAIL' : 'NO';
  };
  const backend: NavigationBackend = {
    graph: async () => ({ nodes: [], edges: [] }),
    describe: async (evidence) => {
      record.describeChars = evidence.canonical.length;
      record.describeOverServerLimit = evidence.canonical.length > SERVER_CANONICAL_LIMIT;
      record.modelInputs.push(describeModelInput(evidence));
      // A description is at most 400 characters by the server's prompt.
      return {
        screen: evidence.screen.id,
        route: evidence.screen.route,
        skeleton: evidence.screen.skeleton,
        description: 'x'.repeat(400),
        charged: true,
      };
    },
    decide: async (request): Promise<NavigationDecision> => {
      record.maxContextChars = Math.max(record.maxContextChars, request.context.length);
      if (request.kind === 'GOAL' && record.firstGoalContextChars === undefined)
        record.firstGoalContextChars = request.context.length;
      if (request.kind === 'EXPLORE' && !record.firstExplore)
        record.firstExplore = {
          contextChars: request.context.length,
          choices: request.choices.length,
          choiceChars: JSON.stringify(request.choices).length,
          candidates: request.source.candidates.length,
        };
      const element =
        request.action &&
        request.source.candidates.find(
          (item) => item.frameId === request.action!.frameId && item.ref === request.action!.ref,
        );
      record.maxPromptChars = Math.max(
        record.maxPromptChars,
        navigationPromptChars({ context: request.context, goal, expect: [], choices: request.choices, element }),
      );
      record.modelInputs.push(...decisionModelInputs(request));
      return {
        id: `decision-${++decisions}`,
        requestId: request.requestId,
        source: request.source.state,
        kind: request.kind,
        answer: answer(request),
        probability: 1,
        charged: true,
      };
    },
    learn: async () => {
      throw new Error('Benchmark backend never learns');
    },
    finish: async () => undefined,
  };
  const result = await navigatePms({
    run: { id: 'benchmark', goal, expect: [], limits },
    browser,
    backend,
    signal: new AbortController().signal,
  });
  record.modelCalls = result.modelCalls;
  record.outcome = result.outcome;
  record.code = result.code;
  return record;
}

/** PII the engine forwards toward a model: registered pseudonyms found, by kind. */
export function piiExposure(modelInputs: string[], pseudonyms: Pseudonym[]) {
  const unique = [...new Set(modelInputs)].join('\n');
  return scanPii(unique, pseudonyms) as {
    found: Partial<Record<PiiKind, number>>;
    unregistered: Partial<Record<PiiKind, number>>;
  };
}

/**
 * Whether a fact a sync must read reaches what the engine shows a model (its masked ARIA
 * canonical): its text, and for a class-borne status the class as well.
 */
export function factInModelView(fact: FactTruth, canonical: string) {
  const view = canonical.normalize('NFC');
  return (
    view.includes(fact.text.normalize('NFC')) && (fact.ancestorClass === undefined || view.includes(fact.ancestorClass))
  );
}

/** Checks one ground-truth fact against a DOM record: an element whose own text equals `text`, in scope. */
export function factHolds(fact: FactTruth, dom: DomFrame[]) {
  return dom.some(({ elements }) =>
    elements.some((element) => {
      const shown = fact.attribute ? element.attrs?.[fact.attribute] : element.text;
      if (shown?.normalize('NFC') !== fact.text.normalize('NFC')) return false;
      let classFound = !fact.ancestorClass;
      let idFound = !fact.ancestorId;
      for (let node: DomElement | undefined = element; node; node = elements[node.p]) {
        if (fact.ancestorClass && node.cls?.includes(fact.ancestorClass)) classFound = true;
        if (fact.ancestorId && node.attrs?.id === fact.ancestorId) idFound = true;
      }
      return classFound && idFound;
    }),
  );
}
