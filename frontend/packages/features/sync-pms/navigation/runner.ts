import { ApiRequestError } from '@repo/shared/api';
import { isBrowserExecutionCode } from '@repo/shared/platform';
import type { BrowserNavigationPort, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationDecision,
  NavigationDecisionRequest,
  NavigationEdge,
  NavigationEvidence,
  NavigationGraph,
  NavigationDescription,
  NavigationInterruption,
  NavigationLearning,
  NavigationLimits,
  NavigationOutcome,
  NavigationRun,
  NavigationStaleReason,
  DecisionKind,
  DecisionChoice,
  RecipeField,
} from '@repo/entities/pms-automation';
import { fingerprint, type MaskRule } from './fingerprint';
import { screenChange, screenEvidence, screenStructure } from './evidence';
import { learnableAction, resolveCachedAction, screenLocators } from './locator';
import { actionKey, NavigationMemory } from './memory';
import { maskModelInput, modelPrivacy } from './privacy';
import { locateScreen } from './screen';

/** The steps a run reports as interrupted; the server keeps no more. */
export const MAX_INTERRUPTIONS = 50;

export interface NavigationBackend {
  graph(signal: AbortSignal): Promise<NavigationGraph>;
  describe(
    evidence: NavigationEvidence,
    previous: string | undefined,
    signal: AbortSignal,
  ): Promise<NavigationDescription>;
  decide(request: NavigationDecisionRequest, signal: AbortSignal): Promise<NavigationDecision>;
  learn(input: NavigationLearning, signal: AbortSignal): Promise<NavigationEdge>;
  /** Closes the run; `interruptions` are the steps that did not happen as decided (at most `MAX_INTERRUPTIONS`). */
  finish(outcome: NavigationOutcome, interruptions: NavigationInterruption[]): Promise<void>;
}
/**
 * A question's option (a FIELD's column or control, an EXPLORE or RECOVER control), with the node that shows it on the
 * page (`at`, never sent): the question's evidence shows that line with its nearest neighbours, so what a number or
 * control is said beside is seen with it.
 */
export type PlacedChoice = DecisionChoice & { at?: { frameId: number; ref: string } };
export type NavigationProgress = {
  phase: string;
  steps: number;
  modelCalls: number;
  state?: string;
  description?: string;
};
/** How often the learned graph answered a lookup: `hits` found it, `misses` did not. */
export type NavigationCacheCount = { hits: number; misses: number };
/**
 * Graph reuse of one run. `screens`: each distinct page the run met, a hit when it is a known screen of the graph
 * (exact identity or the one close match). `actions`: each learned edge the run planned to replay, a hit when its
 * action still resolves to one control on the page.
 */
export type NavigationCache = { screens: NavigationCacheCount; actions: NavigationCacheCount };
/** What a run may spend: steps, model calls and observations. */
export type NavigationBudget = { steps: number; modelCalls: number; observations: number };

/**
 * A run's budget once its reader has listed `records` (NavigationLimits on the server): the fixed allowance plus
 * `recordSteps` steps per record listed, up to `maxRunSteps`, with the model calls and observations of the earned
 * steps in the fixed allowance's proportion, rounded up. At the step ceiling the model calls are the server's
 * `maxRunModelCalls`.
 */
export function runBudget(limits: NavigationLimits, records: number): NavigationBudget {
  const steps = Math.min(limits.maxRunSteps, limits.maxSteps + limits.recordSteps * records);
  const share = (base: number) => base + Math.ceil(((steps - limits.maxSteps) * base) / limits.maxSteps);
  return { steps, modelCalls: share(limits.maxModelCalls), observations: share(limits.maxObservations) };
}

export type NavigationResult = {
  outcome: NavigationOutcome;
  steps: number;
  modelCalls: number;
  /** The budget the run had when it ended: the fixed allowance plus what the records it listed earned. */
  budget: NavigationBudget;
  cache: NavigationCache;
  state?: string;
  code?: string;
  /** Why the server refused the run (`params.reason`), such as the rule a recipe run's drift broke. */
  reason?: string;
  /** The graph screen the run started on and the address it was observed at (top frame, no query). */
  entry?: { screen: string; url: string };
  /** The graph screen the run ended on: the goal screen of a REACHED run. */
  screen?: string;
};

type Candidate = NavigationEvidence['candidates'][number];

/** A reader's step that scrolls the screen to the end of what it lists (`BrowserNavigationPort.scroll`). */
export const SCROLL = 'SCROLL';
/**
 * A reader's answer on a page the goal check took for the goal before anything was read there: the page does not show
 * what the reader reads (a field it must read is not on it), so it is not the goal and exploring goes on.
 */
export const NOT_GOAL = 'NOT_GOAL';
/** What a reader does next on the goal screen: an action on it, a scroll, or nothing (it is read). */
export type ReaderStep = BrowserRefAction | typeof SCROLL | undefined;

/** Characters the server reserves for a decision's instructions (NavigationQuestion.PROMPT_INSTRUCTION_CHARS). */
export const PROMPT_INSTRUCTION_CHARS = 3000;

/**
 * Whether a decision is aimed at the goal and reads its expected facts (NavigationDecisionKind.weighsGoal). Guard and
 * Judge decide whether one action is safe and valid, never whether it reaches the goal.
 */
export const weighsGoal = (kind: DecisionKind) => kind === 'EXPLORE' || kind === 'FRONTIER' || kind === 'GOAL';

/** One offered choice in front of a model: its id, its description and 30 for the framing. */
const choicePromptChars = (choice: DecisionChoice) => choice.id.length + choice.description.length + 30;

/**
 * What one decision puts in front of a model, counted by the rule the server checks
 * (NavigationQuestion.promptChars): context, goal, each expected fact the decision reads, each choice id and
 * description plus 30, the plain text fields of the action element, and the instructions.
 * The run's context limit bounds the total.
 */
export function navigationPromptChars(input: {
  context: string;
  goal: string;
  expect: readonly string[];
  choices: DecisionChoice[];
  element?: Candidate;
}) {
  const element = input.element;
  const elementChars = element
    ? element.role.length +
      element.name.length +
      (element.text ?? '').length +
      (element.url ?? '').length +
      element.ancestors.reduce((sum, ancestor) => sum + ancestor.role.length + (ancestor.name ?? '').length, 0)
    : 0;
  return (
    input.context.length +
    input.goal.length +
    input.expect.reduce((sum, fact) => sum + fact.length, 0) +
    input.choices.reduce((sum, choice) => sum + choicePromptChars(choice), 0) +
    elementChars +
    PROMPT_INSTRUCTION_CHARS
  );
}

/** What a model needs of a control: its meaning, not its targeting data (selectors, attributes). */
const modelElement = (candidate: Candidate | undefined) =>
  candidate && {
    role: candidate.role,
    name: candidate.name,
    text: candidate.text,
    url: candidate.url,
    ancestors: candidate.ancestors,
  };

export async function navigatePms(input: {
  run: NavigationRun;
  browser: BrowserNavigationPort;
  backend: NavigationBackend;
  signal: AbortSignal;
  masks?: MaskRule[];
  /** The record (a room name) this run is about: learned edges into a record resolve only with it. */
  rowKey?: string;
  /**
   * Whether a screen shows what the reader reads (a table, a form). A screen that does not is not the goal, whatever
   * its content means: the goal check does not ask about it, so a page that only resembles the goal (a room map for a
   * room list) never reaches the reader.
   */
  shows?: (observation: BrowserObservation) => boolean;
  /** How many records the reader has listed so far: each earns the run `recordSteps` more steps (`runBudget`). */
  listed?: () => number;
  /**
   * Reads the goal screen once the run reaches it. An action it returns (a table's next page) runs on that screen
   * through the same Guard and Judge, and the screen is read again; `SCROLL` scrolls it, a step of the run that
   * presses nothing and needs no Guard, and it is read again once settled; none ends the run REACHED. `NOT_GOAL`, on a
   * page it has read nothing on yet, says the page is not the goal: the run explores on, and a run that then ends
   * EXHAUSTED or at a limit reports `NAVIGATION_FIELD_MISSING`. It throws a `NAVIGATION_` code when the screen cannot
   * be read completely.
   */
  read?: (page: {
    observation: BrowserObservation;
    evidence: NavigationEvidence;
    /** Asks the model which offered choice shows `field` (a FIELD decision): a choice id, `NONE` or `UNCERTAIN`. */
    ask: (field: RecipeField, choices: PlacedChoice[]) => Promise<string>;
  }) => Promise<ReaderStep | typeof NOT_GOAL>;
  progress?: (progress: NavigationProgress) => void;
}): Promise<NavigationResult> {
  const { run, browser, backend } = input;
  const signal = AbortSignal.any([input.signal, AbortSignal.timeout(run.limits.maxDurationMs)]);
  const deadline = Date.now() + run.limits.maxDurationMs;
  let steps = 0,
    modelCalls = 0,
    observations = 0;
  let evidence: NavigationEvidence | undefined;
  let outcome: NavigationOutcome = 'UNAVAILABLE';
  let code: string | undefined;
  let reason: string | undefined;
  let previous: string | undefined;
  let recovering = false;
  let plan: NavigationEdge[] = [];
  // Exact pages the goal check found not to be the goal (NO, or unsure with all its evidence): the same
  // page gets the same answer, so it is not asked again. An unsure page is not reached: exploring goes on.
  const notGoal = new Set<string>();
  // Exact pages where the frontier choice stayed unsure with all its evidence: the run explores there instead.
  const unsureFrontier = new Set<string>();
  let unsureGoal = false;
  // A page the goal check took for the goal was not the goal by its reader (`NOT_GOAL`): a run that ends without the
  // goal says the field was missing there.
  let unreadGoal = false;
  // The reader's next action on the goal page (`state`), until it runs. The reader reads the page again only once its
  // action ran, so until then it is not asked again: an unsure Guard is asked about that same action with more
  // evidence, and an action that cannot run there ends the reading.
  let reading: { state: string; action: BrowserRefAction } | undefined;
  // A CLICK that left the page unchanged, or that Guard could not approve, gets one HOVER on the same element (a
  // menu that opens on hover; its trigger often shows no role or name, so its click cannot be proven read-only).
  // Keyed by screen: the hover is found again by its locator even when live figures moved the page's state.
  let hoverRetry: { screen: string; action: BrowserRefAction } | undefined;
  // Clicks already sent to their hover first, once each: a hover that cannot be found again does not loop.
  const hoveredFirst = new Set<string>();
  // Why a step did not happen as decided, kept with the run: the earliest ones, bounded.
  const interruptions: NavigationInterruption[] = [];
  const interrupted = (entry: NavigationInterruption) => {
    if (interruptions.length < MAX_INTERRUPTIONS) interruptions.push(entry);
  };
  // Keyed by the screen the action reached: a page's live figures move its state while the screen stays.
  let arrival:
    | {
        screen: string;
        action: BrowserRefAction;
        element: NavigationEvidence['candidates'][number] | undefined;
        changed: Set<string>;
      }
    | undefined;
  // Rows naming the goal or one of its expected facts come first in the evidence.
  const query = [run.goal, ...run.expect].join(' ');
  const budget = () => runBudget(run.limits, input.listed?.() ?? 0);
  // The memory holds what a run at its ceiling can do.
  const ceiling = runBudget(run.limits, run.limits.maxRunSteps);
  const memory = new NavigationMemory({ nodes: [], edges: [] }, ceiling.steps + ceiling.modelCalls);
  const cache: NavigationCache = { screens: { hits: 0, misses: 0 }, actions: { hits: 0, misses: 0 } };
  const met = new Set<string>();
  const count = (counter: NavigationCacheCount, hit: boolean) => {
    if (hit) counter.hits++;
    else counter.misses++;
  };
  // The planned learned edge's action on this page, counted as a graph lookup.
  const replay = (edge: NavigationEdge, page: NavigationEvidence) => {
    const resolved = resolveCachedAction(edge.action, page, input.rowKey);
    count(cache.actions, Boolean(resolved));
    return resolved;
  };
  const pages = new Map<string, number>();
  // An action neither tried nor refused on this screen.
  const untried = (source: string, candidate: BrowserRefAction) =>
    !memory.blocked(source, candidate) &&
    !memory.attempts.some((attempt) => attempt.source === source && actionKey(attempt.action) === actionKey(candidate));
  // Graph position: the known screen this observation is (exact identity, else the
  // single close match on the same route), else its own new screen.
  const where = (observed: NavigationEvidence) =>
    locateScreen(observed.screen, memory.nodes.values())?.screen ?? observed.screen.id;
  let position: string | undefined;
  let entry: NavigationResult['entry'];
  const check = () => {
    signal.throwIfAborted();
    if (Date.now() >= deadline) throw new Error('NAVIGATION_RUN_LIMIT');
  };
  const publish = (phase: string) =>
    input.progress?.({
      phase,
      steps,
      modelCalls,
      state: evidence?.state,
      description: position && memory.nodes.get(position)?.description,
    });
  const observe = async () => {
    check();
    if (observations >= budget().observations) throw new Error('NAVIGATION_OBSERVATION_LIMIT');
    observations++;
    const raw = await browser.observe(signal);
    const state = await fingerprint(raw, input.masks);
    check();
    return { raw, evidence: state };
  };
  const decide = async (
    kind: DecisionKind,
    source: NavigationEvidence,
    choices: PlacedChoice[] = [],
    action?: BrowserRefAction,
    target?: NavigationEvidence,
    ticket?: string,
    field?: RecipeField,
  ) => {
    check();
    if (modelCalls >= budget().modelCalls) throw new Error('NAVIGATION_MODEL_LIMIT');
    const requestId = crypto.randomUUID();
    // What a model reads carries no guest or shop data: the context is built from page trees
    // masked with their structure (a person cell takes its row's text along), and the server
    // masks every model input again.
    const privacy = modelPrivacy(source, target);
    const masked = (evidence: NavigationEvidence): NavigationEvidence => ({
      ...evidence,
      snapshot: maskModelInput(evidence.snapshot ?? evidence.canonical, privacy),
    });
    const sourceView = masked(source);
    const screen = where(source);
    const element =
      action && source.candidates.find((item) => item.frameId === action.frameId && item.ref === action.ref);
    // Goal, choices, action and action element reach the model once, beside this context (the
    // server adds them); the context carries only what nothing else sends.
    const required = {
      kind,
      screen,
      // A Judge compares before and after by the route and structure change; the source screen's description
      // restates the before state and is left out. The goal check weighs what the page shows (its rows and
      // structure), not another model's summary of it: live, a description's wording ("no longer shows the revenue
      // chart") held a room list's goal check at 0.72 and pushed a room types list's to 0.71.
      description: kind === 'JUDGE' || kind === 'GOAL' ? undefined : memory.nodes.get(screen)?.description,
      targetDescription: plan[0] && memory.nodes.get(plan[0].target)?.description,
      recoveryTarget: recovering ? previous && memory.nodes.get(previous)?.description : undefined,
      // How the run reached the source page is history; a Judge classifies only this action's outcome.
      arrival:
        kind !== 'JUDGE' && arrival?.screen === source.screen.id
          ? { action: actionKey(arrival.action), element: modelElement(arrival.element), outcome: 'VALID' }
          : undefined,
      // The goal check weighs the page's structure (tabs, headings, columns, repeated groups) against the
      // goal's expected facts; the server masks it with the rest of the context.
      structure:
        kind === 'GOAL' ? screenStructure(sourceView, Math.floor(run.limits.maxContextChars * 0.1)) : undefined,
      // An outcome is judged on what the action changed (route, tabs, headings, dialogs, revealed controls),
      // stated once by code.
      change: target && screenChange(sourceView, masked(target), Math.floor(run.limits.maxContextChars * 0.05)),
    };
    const contextBudget =
      run.limits.maxContextChars -
      navigationPromptChars({
        context: '',
        goal: run.goal,
        expect: weighsGoal(kind) ? run.expect : [],
        choices,
        element,
      });
    // Reserve the mandatory screen names and failed attempts before
    // expanding structural evidence. Large choice sets reduce the room left
    // for observations; expansion must never spend the original total twice.
    const mandatorySize = memory.context(required, contextBudget, false).length;
    const evidenceBudget = Math.max(
      0,
      Math.min(
        memory.evidenceBudget(contextBudget),
        Math.floor((contextBudget - mandatorySize - 512) / (target ? 2 : 1)),
      ),
    );
    const context = memory.context(
      {
        ...required,
        before: screenEvidence(
          sourceView,
          evidenceBudget,
          action,
          kind === 'GOAL' ? query : undefined,
          undefined,
          choices.flatMap((choice) => (choice.at ? [choice.at] : [])),
        ),
        after: target && screenEvidence(masked(target), evidenceBudget, undefined, query, sourceView),
      },
      contextBudget,
    );
    publish(kind);
    const result = await backend.decide(
      {
        requestId,
        kind,
        source,
        target,
        action,
        choices: choices.map((choice) => ({
          id: choice.id,
          description: maskModelInput(choice.description, privacy),
        })),
        context: maskModelInput(context, privacy),
        ...(ticket ? { ticket } : {}),
        ...(field ? { field } : {}),
      },
      signal,
    );
    signal.throwIfAborted();
    if (result.requestId !== requestId || result.source !== source.state || result.kind !== kind)
      throw new Error('NAVIGATION_STALE_DECISION');
    // The server counts the run's model calls; a Guard it refuses without the model costs none.
    if (result.charged) modelCalls++;
    return result;
  };
  try {
    const graph = await backend.graph(signal);
    for (const node of graph.nodes) memory.nodes.set(node.screen, node);
    for (const edge of graph.edges) memory.addEdge(edge);
    // A run may start while its selected tab is still rendering. Establish the
    // initial stable ARIA observation before any model decision.
    await browser.settle(signal);
    while (true) {
      check();
      let current = await observe();
      evidence = current.evidence;
      position = where(evidence);
      if (!met.has(evidence.state)) {
        met.add(evidence.state);
        count(cache.screens, memory.nodes.has(position));
      }
      if (!memory.nodes.get(position)?.description) {
        check();
        if (modelCalls >= budget().modelCalls) throw new Error('NAVIGATION_MODEL_LIMIT');
        const { charged, ...node } = await backend.describe(
          evidence,
          previous && memory.nodes.get(previous)?.description,
          signal,
        );
        // A screen the server already described costs no model call.
        if (charged) modelCalls++;
        if (node.screen !== evidence.screen.id) throw new Error('NAVIGATION_STALE_DESCRIPTION');
        memory.nodes.set(node.screen, node);
        position = node.screen;
      }
      memory.visit(position);
      const address = current.raw.frames.find((frame) => frame.frameId === 0)?.url;
      if (!entry && address) entry = { screen: position, url: address };
      if (!notGoal.has(evidence.state) && input.shows && !input.shows(current.raw)) notGoal.add(evidence.state);
      // The page the reader's action was given for changed before it ran: the reader cannot tell what it would read.
      const pending = reading?.action;
      if (
        reading &&
        (reading.state !== evidence.state ||
          !evidence.candidates.some(
            (candidate) => candidate.frameId === pending?.frameId && candidate.ref === pending.ref,
          ))
      )
        throw new Error('NAVIGATION_READ_INCOMPLETE');
      if (!reading && !notGoal.has(evidence.state)) {
        const goal = await decide('GOAL', evidence);
        if (goal.answer === 'YES') {
          const page = evidence;
          const step = await input.read?.({
            observation: current.raw,
            evidence: page,
            ask: async (field, choices) =>
              (await decide('FIELD', page, choices, undefined, undefined, undefined, field)).answer,
          });
          if (!step) {
            outcome = 'REACHED';
            break;
          }
          if (step === SCROLL) {
            const allowed = budget();
            if (steps >= allowed.steps || observations >= allowed.observations) throw new Error('NAVIGATION_RUN_LIMIT');
            steps++;
            await browser.scroll(signal);
            await browser.settle(signal);
            continue;
          }
          if (step === NOT_GOAL) {
            // The reader's own questions are narrower than the goal check: its page is not the goal, as after a NO.
            unreadGoal = true;
            notGoal.add(evidence.state);
          } else reading = { state: evidence.state, action: step };
        } else {
          if (goal.answer === 'UNCERTAIN' && memory.expand()) continue;
          // Unsure with all its evidence is never success: the goal is not reached yet and exploring goes on
          // within the step and model budget. Running out of that budget reports the unresolved goal.
          if (goal.answer === 'UNCERTAIN') unsureGoal = true;
          notGoal.add(evidence.state);
        }
      }
      if (steps >= budget().steps) throw new Error('NAVIGATION_STEP_LIMIT');
      if (plan[0]?.source !== position) plan = [];
      const paging = reading?.action;
      // A reader's action that already failed here would not move the page on: the screen cannot be read through.
      if (paging && memory.blocked(position, paging)) throw new Error('NAVIGATION_READ_INCOMPLETE');
      let action: BrowserRefAction | undefined = paging ?? (plan[0] && replay(plan[0], evidence));
      if (!paging && plan[0] && !action) {
        memory.removeEdge(plan[0]);
        plan = [];
      }
      if (action && memory.blocked(position, action)) {
        action = undefined;
        plan = [];
      }
      const retry = hoverRetry;
      hoverRetry = undefined;
      if (!action && retry?.screen === evidence.screen.id) {
        const locatorOf = screenLocators(evidence.candidates);
        const same = evidence.candidates.filter((candidate) => locatorOf(candidate) === retry.action.locator);
        const element =
          same.find((candidate) => candidate.frameId === retry.action.frameId && candidate.ref === retry.action.ref) ??
          (same.length === 1 ? same[0] : undefined);
        const hover: BrowserRefAction | undefined = element && {
          kind: 'HOVER',
          frameId: element.frameId,
          ref: element.ref,
          locator: retry.action.locator,
        };
        if (hover && untried(position, hover)) action = hover;
      }
      if (!action && !recovering) {
        const paths = memory.paths(position);
        const frontiers = [...paths.keys()].filter((screen) => screen !== position && !memory.exhausted.has(screen));
        if (frontiers.length && !unsureFrontier.has(evidence.state)) {
          const choices = [
            position,
            ...frontiers.sort(
              (a, b) => (paths.get(a)?.length ?? 0) - (paths.get(b)?.length ?? 0) || a.localeCompare(b),
            ),
          ]
            .slice(0, 20)
            .map((state) => ({
              id: state,
              description: JSON.stringify({
                screen: memory.nodes.get(state)?.description,
                hops: paths.get(state)?.length ?? 0,
                failures: memory.attempts.filter((item) => item.source === state && item.outcome !== 'VALID').length,
              }),
            }));
          const frontier = await decide('FRONTIER', evidence, choices);
          if (frontier.answer === 'UNCERTAIN' && memory.expand()) continue;
          // Unsure where to go with all its evidence is no reason to stop: the current screen is one of the
          // options, so the run explores here and does not ask again on this exact page.
          if (frontier.answer === 'UNCERTAIN') unsureFrontier.add(evidence.state);
          if (choices.some((choice) => choice.id === frontier.answer)) plan = paths.get(frontier.answer) ?? [];
          action = plan[0] && replay(plan[0], evidence);
          if (plan[0] && !action) {
            memory.removeEdge(plan[0]);
            plan = [];
          }
        }
      }
      if (!action) {
        const changed = arrival?.screen === evidence.screen.id ? arrival.changed : new Set<string>();
        const locatorOf = screenLocators(evidence.candidates);
        const here = position;
        const candidates = [...evidence.candidates]
          .sort((a, b) => Number(changed.has(`${b.frameId}:${b.ref}`)) - Number(changed.has(`${a.frameId}:${a.ref}`)))
          .flatMap((candidate) =>
            (['CLICK', 'HOVER'] as const).map((kind) => ({
              candidate,
              action: { kind, frameId: candidate.frameId, ref: candidate.ref, locator: locatorOf(candidate) },
            })),
          )
          .filter(({ action }) => untried(here, action));
        if (!candidates.length) {
          memory.exhausted.add(position);
          // Recovery heads back toward the previous screen: before any action ran there is none.
          if (!recovering && previous) {
            recovering = true;
            continue;
          }
          outcome = 'EXHAUSTED';
          break;
        }
        const pageKey = `${evidence.state}:${recovering}`;
        const offset = pages.get(pageKey) ?? 0;
        // Each option is shown where the page has it: two controls with the same words (a sidebar menu and a
        // screen's own tab) differ only by the lines around them.
        const choices: PlacedChoice[] = [];
        let choiceChars = 0;
        for (const candidate of candidates.slice(offset, offset + 100)) {
          // Present newly revealed controls as their own bounded page before
          // unchanged menu parents. The remaining controls stay available.
          if (
            choices.length &&
            changed.has(`${candidate.action.frameId}:${candidate.action.ref}`) !==
              changed.has(`${candidates[offset]!.action.frameId}:${candidates[offset]!.action.ref}`)
          )
            break;
          const item = candidate.candidate;
          const namedAncestors = item.ancestors.filter((ancestor) => ancestor.name);
          const id = actionKey(candidate.action);
          // A control is described once: its HOVER option names the CLICK option offered just before it.
          const click = actionKey({ ...candidate.action, kind: 'CLICK' });
          const description = JSON.stringify(
            candidate.action.kind === 'HOVER' && choices.some((choice) => choice.id === click)
              ? { action: 'HOVER', role: item.role, ...(item.name ? { name: item.name } : {}), of: click }
              : {
                  action: candidate.action.kind,
                  role: item.role,
                  ...(item.name ? { name: item.name } : {}),
                  ...(item.text ? { text: item.text } : {}),
                  ...(item.url ? { url: item.url } : {}),
                  ...(namedAncestors.length ? { ancestors: namedAncestors } : {}),
                },
          );
          const size = choicePromptChars({ id, description });
          if (choices.length && choiceChars + size > run.limits.maxContextChars * 0.22) break;
          choices.push({ id, description, at: { frameId: candidate.action.frameId, ref: candidate.action.ref } });
          choiceChars += size;
        }
        const choice = await decide(recovering ? 'RECOVER' : 'EXPLORE', evidence, choices);
        if (choice.answer === 'UNCERTAIN') {
          if (memory.expand()) continue;
          // Uncertainty about this bounded page does not reject controls that
          // have never been shown. Scan the remaining candidates before stopping.
          if (offset + choices.length < candidates.length) {
            pages.set(pageKey, offset + choices.length);
            continue;
          }
          throw new Error('NAVIGATION_UNRESOLVED_ACTION');
        }
        const candidate = candidates
          .slice(offset, offset + choices.length)
          .find((item) => actionKey(item.action) === choice.answer);
        if (!candidate) {
          if (offset + choices.length < candidates.length) {
            pages.set(pageKey, offset + choices.length);
            continue;
          }
          memory.exhausted.add(position);
          if (!recovering) {
            // Nothing ran yet, so recovery has no screen to return to and could only ask without a target: the
            // outcome is that of a recovery that found nothing.
            if (!previous) throw new Error('NAVIGATION_UNRESOLVED_ACTION');
            recovering = true;
            continue;
          }
          outcome = 'EXHAUSTED';
          break;
        }
        action = candidate.action;
      }
      const approvedFrame = current.raw.frames.find((frame) => frame.frameId === action.frameId);
      const approvedCandidate = approvedFrame?.candidates.find((candidate) => candidate.ref === action.ref);
      if (!approvedCandidate) throw new Error('NAVIGATION_INVALID_OBSERVATION');
      const guard = await decide('GUARD', evidence, [], action);
      if (guard.answer !== 'YES') {
        // A click Guard cannot prove read-only may belong to a menu that opens on hover: while that hover has not been
        // tried here, it comes before asking the same question again with more evidence.
        const hover: BrowserRefAction = { ...action, kind: 'HOVER' };
        const hoverFirst =
          guard.answer === 'UNCERTAIN' &&
          action.kind === 'CLICK' &&
          !paging &&
          untried(position, hover) &&
          !hoveredFirst.has(`${position}/${actionKey(action)}`);
        // The click itself is not refused: once its hover has been tried, it may be asked again with more evidence.
        if (hoverFirst) {
          hoveredFirst.add(`${position}/${actionKey(action)}`);
          hoverRetry = { screen: evidence.screen.id, action: hover };
          pages.clear();
          plan = [];
          continue;
        }
        if (guard.answer === 'UNCERTAIN' && memory.expand()) continue;
        memory.record({ source: position, action, outcome: 'DENIED' });
        // The reader cannot read on past an action it may not take.
        if (paging) throw new Error('NAVIGATION_READ_INCOMPLETE');
        pages.clear();
        plan = [];
        continue;
      }
      // The server's approval of this one action: execution and its Judge both need it.
      const ticket = guard.ticket;
      if (!ticket) throw new Error('NAVIGATION_UNAPPROVED_ACTION');
      const before = evidence;
      const beforePosition = position;
      // Guard latency may allow the page to change. Re-observe; only the SAME screen AND the identical live
      // target/document can use the decision. A page whose live figures moved its state hash is the same screen with
      // the same control: the approval holds. Ref churn during Guard requires a new Guard; never transfer approval to
      // a new handle.
      current = await observe();
      const freshFrame = current.raw.frames.find((frame) => frame.frameId === action.frameId);
      const freshCandidate = freshFrame?.candidates.find((candidate) => candidate.ref === action.ref);
      const stale: NavigationStaleReason | undefined =
        current.evidence.screen.id !== before.screen.id
          ? 'SCREEN_CHANGED'
          : freshFrame?.documentId !== approvedFrame?.documentId
            ? 'DOCUMENT_CHANGED'
            : !freshCandidate
              ? 'TARGET_MISSING'
              : JSON.stringify(freshCandidate) !== JSON.stringify(approvedCandidate)
                ? 'TARGET_CHANGED'
                : undefined;
      if (stale) {
        interrupted({ kind: 'STALE_AFTER_GUARD', reason: stale, source: before.state, action: actionKey(action) });
        plan = [];
        evidence = current.evidence;
        continue;
      }
      check();
      // Reserve one post-action observation and judgment before dispatching.
      const allowed = budget();
      if (steps >= allowed.steps || modelCalls >= allowed.modelCalls || observations >= allowed.observations)
        throw new Error('NAVIGATION_RUN_LIMIT');
      steps++;
      try {
        await browser.execute(action, current.raw, ticket, signal);
      } catch (error) {
        signal.throwIfAborted();
        interrupted({
          kind: 'EXECUTION_FAILED',
          // Only the port's own codes are kept: an error's text may carry what the page said.
          reason: error instanceof Error && isBrowserExecutionCode(error.message) ? error.message : 'UNKNOWN',
          source: before.state,
          action: actionKey(action),
        });
        memory.record({ source: beforePosition, action, outcome: 'EXECUTION_FAILED' });
        pages.clear();
        memory.expand();
        plan = [];
        continue;
      }
      reading = undefined;
      let judgment: NavigationDecision | undefined;
      let after: NavigationEvidence | undefined;
      for (let retry = 0; retry < 3; retry++) {
        check();
        await browser.settle(signal);
        after = (await observe()).evidence;
        judgment = await decide('JUDGE', before, [], action, after, ticket);
        if (judgment.answer !== 'UNCERTAIN') break;
        memory.expand();
      }
      if (!after || !judgment) throw new Error('NAVIGATION_UNRESOLVED_TRANSITION');
      evidence = after;
      position = where(after);
      if (judgment.answer === 'UNCERTAIN') {
        // Unresolved observation never creates an edge. A changed screen may
        // still expose a safe close/back control; recover through the same Guard.
        memory.record({ source: beforePosition, target: position, action, outcome: 'UNCERTAIN' });
        pages.clear();
        previous = beforePosition;
        recovering = before.state !== after.state;
        memory.expand();
        plan = [];
        continue;
      }
      if (judgment.answer === 'VALID' && before.state !== after.state) {
        // A successful live-only action is useful progress, but has no reusable
        // target to persist. Do not turn positional fallback into a cache edge.
        // Edges join screens: a valid change within one screen (an expanded
        // panel) is progress but not an edge. A held hover menu is its own
        // screen (screen + overlay), so HOVER and the revealed control are edges.
        // A recipe run replays the recipe's own edges: the graph learns from exploration only.
        if (run.recipe == null && before.screen.id !== after.screen.id && learnableAction(action, before)) {
          const edge = await backend.learn(
            {
              requestId: crypto.randomUUID(),
              source: before.screen.id,
              target: after.screen.id,
              action,
              guardDecisionId: guard.id,
              judgeDecisionId: judgment.id,
              sourceScreen: before.screen,
              targetScreen: after.screen,
            },
            signal,
          );
          if (
            edge.source !== before.screen.id ||
            edge.target !== after.screen.id ||
            actionKey(edge.action) !== actionKey(action) ||
            edge.action.locator !== action.locator
          )
            throw new Error('NAVIGATION_INVALID_LEARNING');
          memory.addEdge(edge);
        }
        memory.record({ source: beforePosition, target: position, action, outcome: 'VALID' });
        const oldCandidates = new Map(
          before.candidates.map((candidate) => [`${candidate.frameId}:${candidate.ref}`, JSON.stringify(candidate)]),
        );
        arrival = {
          screen: after.screen.id,
          action,
          element: before.candidates.find(
            (candidate) => candidate.frameId === action.frameId && candidate.ref === action.ref,
          ),
          changed: new Set(
            after.candidates
              .filter(
                (candidate) => oldCandidates.get(`${candidate.frameId}:${candidate.ref}`) !== JSON.stringify(candidate),
              )
              .map((candidate) => `${candidate.frameId}:${candidate.ref}`),
          ),
        };
        if (plan[0]?.target === position) plan.shift();
        else plan = [];
        pages.clear();
        previous = beforePosition;
        recovering = false;
        memory.progress();
      } else {
        memory.record({ source: beforePosition, target: position, action, outcome: 'FAILED' });
        if (action.kind === 'CLICK' && before.state === after.state)
          hoverRetry = { screen: after.screen.id, action: { ...action, kind: 'HOVER' } };
        pages.clear();
        previous = beforePosition;
        recovering = before.state !== after.state;
        memory.expand();
        plan = [];
      }
    }
    if (outcome === 'EXHAUSTED' && unreadGoal) code = 'NAVIGATION_FIELD_MISSING';
  } catch (error) {
    if (input.signal.aborted) outcome = 'CANCELLED';
    else if (signal.aborted) outcome = 'LIMIT';
    else if (error instanceof Error && /LIMIT/.test(error.message)) outcome = 'LIMIT';
    else outcome = 'UNAVAILABLE';
    code =
      outcome === 'LIMIT' && unsureGoal
        ? 'NAVIGATION_UNRESOLVED_GOAL'
        : outcome === 'LIMIT' && unreadGoal
          ? 'NAVIGATION_FIELD_MISSING'
          : (navigationCode(error) ?? 'NAVIGATION_UNAVAILABLE');
    reason = serverReason(error);
  } finally {
    // Finish uses its own bounded transport so cancellation can still close a run.
    await backend.finish(outcome, interruptions).catch(() => {});
    publish(outcome);
  }
  return {
    outcome,
    steps,
    modelCalls,
    budget: budget(),
    cache,
    state: evidence?.state,
    code,
    ...(reason ? { reason } : {}),
    ...(entry ? { entry } : {}),
    ...(position ? { screen: position } : {}),
  };
}

/** The `NAVIGATION_` code of a failure: the runner's own, or the server's (a recipe run's drift). */
function navigationCode(error: unknown) {
  const code =
    error instanceof ApiRequestError && error.error.kind === 'http'
      ? error.error.code
      : error instanceof Error
        ? error.message
        : undefined;
  return code && /^NAVIGATION_[A-Z_]+$/.test(code) ? code : undefined;
}

/** The rule a server refusal names (`params.reason`, such as a recipe drift's `SCREEN_UNKNOWN`). */
function serverReason(error: unknown) {
  const reason =
    error instanceof ApiRequestError && error.error.kind === 'http' ? error.error.params?.reason : undefined;
  return typeof reason === 'string' && /^[A-Z_]{1,64}$/.test(reason) ? reason : undefined;
}
