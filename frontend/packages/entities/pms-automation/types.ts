import type { BrowserCandidate, BrowserExecutionCode, BrowserRefAction } from '@repo/shared/platform';

/** Coarse screen identity: route plus structural skeleton; `id` keys the shared graph. */
export type ScreenSignature = { id: string; route: string; skeleton: string[] };
/**
 * A control as the evidence states it: what the browser observed, and for a control shown without a name or text (an
 * icon button), its `place` among its parent's unnamed controls of its role ("3/4", disabled ones counted), read from
 * the masked tree as the server reads it back.
 */
export type EvidenceCandidate = BrowserCandidate & { place?: string };
/** `state` is the exact page hash that guards one approved action; `screen` names the page. */
export type NavigationEvidence = {
  state: string;
  canonical: string;
  snapshot?: string;
  screen: ScreenSignature;
  candidates: EvidenceCandidate[];
};
export type NavigationNode = { screen: string; route: string; skeleton: string[]; description: string };
/** A described screen; `charged` is false when the server already had the description and called no model. */
export type NavigationDescription = NavigationNode & { charged: boolean };
/** Screens of one accommodation and PMS origin; several edges may join the same pair. */
export type NavigationEdge = { source: string; target: string; action: BrowserRefAction };
export type NavigationGraph = { nodes: NavigationNode[]; edges: NavigationEdge[] };
export type DecisionKind = 'EXPLORE' | 'FRONTIER' | 'GUARD' | 'JUDGE' | 'GOAL' | 'RECOVER' | 'FIELD';
/**
 * A field a learning run looks for on a section's screen (a FIELD decision); the server words the question. The
 * catalog fields are those the Property import takes; `LIST_TOTAL`, `NEXT_PAGE` and `PAGE_SIZE` find how a list
 * proves it was read whole.
 */
export type RecipeField =
  | 'HOTEL_ADDRESS'
  | 'HOTEL_CURRENCY'
  | 'ROOM_TYPE_NAME'
  | 'ROOM_TYPE_CODE'
  | 'ROOM_TYPE_STANDARD_ADULTS'
  | 'ROOM_TYPE_MAX_ADULTS'
  | 'ROOM_TYPE_STANDARD_CHILDREN'
  | 'ROOM_TYPE_MAX_CHILDREN'
  | 'ROOM_NAME'
  | 'ROOM_CODE'
  | 'ROOM_TYPE'
  | 'ROOM_FLOOR'
  | 'ROOM_STATUS'
  | 'LIST_TOTAL'
  | 'NEXT_PAGE'
  | 'PAGE_SIZE';
export type DecisionChoice = { id: string; description: string };
export type NavigationDecisionRequest = {
  requestId: string;
  kind: DecisionKind;
  source: NavigationEvidence;
  target?: NavigationEvidence;
  action?: BrowserRefAction;
  choices: DecisionChoice[];
  context: string;
  /** JUDGE only: the ticket the Guard approval of this action returned. */
  ticket?: string;
  /** FIELD only: the field the question looks for. */
  field?: RecipeField;
};
export type NavigationDecision = {
  id: string;
  requestId: string;
  source: string;
  kind: DecisionKind;
  answer: string;
  probability: number;
  /** GUARD YES only: short-lived server approval to execute and judge this one action. */
  ticket?: string | null;
  /** False when the server answered without a model (a refused Guard, a Judge of an unchanged page): no model call was spent. */
  charged: boolean;
};
/** A judged transition between two screens; the end screens become graph nodes. */
export type NavigationLearning = {
  requestId: string;
  source: string;
  target: string;
  action: BrowserRefAction;
  guardDecisionId: string;
  judgeDecisionId: string;
  sourceScreen: ScreenSignature;
  targetScreen: ScreenSignature;
};
/**
 * A run's budget. `maxSteps`, `maxModelCalls` and `maxObservations` are the fixed allowance; a run that reads a list
 * earns `recordSteps` more steps for each record it lists, with the model calls and observations of those steps in the
 * same proportion, up to `maxRunSteps` steps in all.
 */
export type NavigationLimits = {
  maxSteps: number;
  maxModelCalls: number;
  maxDurationMs: number;
  maxObservations: number;
  maxContextChars: number;
  recordSteps: number;
  maxRunSteps: number;
};
/**
 * `expect`: what the goal screen shows (records, columns, labels a caller reads there); empty for a free-text goal.
 * `recipe`: the recipe version a recipe run reads by (the server answers its decisions without a model).
 */
export type NavigationRun = {
  id: string;
  goal: string;
  expect: string[];
  limits: NavigationLimits;
  recipe?: number | null;
};
export type NavigationOutcome = 'REACHED' | 'EXHAUSTED' | 'LIMIT' | 'CANCELLED' | 'UNAVAILABLE';
/** Why an approved action was dropped after Guard: the page's screen, document or control was no longer the approved one. */
export type NavigationStaleReason = 'SCREEN_CHANGED' | 'DOCUMENT_CHANGED' | 'TARGET_CHANGED' | 'TARGET_MISSING';
/**
 * A step of a run that did not happen as decided, kept with the run. `source` is the page hash Guard approved the
 * action on and `action` its key; the reason is a fixed code, never page text (`UNKNOWN`: an error outside the known
 * execution codes).
 */
export type NavigationInterruption =
  | { kind: 'STALE_AFTER_GUARD'; reason: NavigationStaleReason; source: string; action: string }
  | { kind: 'EXECUTION_FAILED'; reason: BrowserExecutionCode | 'UNKNOWN'; source: string; action: string };

export type RecipeSectionName = 'HOTEL_INFO' | 'ROOM_TYPES' | 'ROOMS';
/** An action a section takes on its own screen, such as a table's next page. */
export type RecipeAction = { kind: 'CLICK' | 'HOVER'; locator: string };
/**
 * What Jev learned for one section: the screen its route starts from (`entry`, observed at `entryUrl`, which has no
 * query and is opened to start), the screen it reads and how (`read`, the reading spec as JSON text).
 */
export type RecipeSection = {
  name: RecipeSectionName;
  goal: string;
  expect: string[];
  entry: string;
  entryUrl: string;
  screen: string;
  read: string;
  actions: RecipeAction[];
};
export type RecipeStatus = 'DRAFT' | 'ACTIVE';
/** A reading recipe of one hotel's PMS origin; a person confirms its `hash`. */
export type NavigationRecipe = {
  version: number;
  status: RecipeStatus;
  hash: string;
  sections: RecipeSection[];
  screens: NavigationNode[];
  routes: NavigationEdge[];
};
