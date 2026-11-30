import type { AriaNode, BrowserRefAction } from '@repo/shared/platform';
import type { EvidenceCandidate, NavigationEvidence } from '@repo/entities/pms-automation';
import { canonicalJson } from './fingerprint';
import { treeControls } from './tree';

/**
 * Durable target of a learned action (`target-v2`). A control of the PMS itself keeps ranked
 * strategies, each kept only when it names exactly one candidate of the screen it was learned on:
 *   name    role + accessible name without counters ("Đang sử dụng (#)")
 *   href    role + link target without query and counters
 *   attr    role + one stable identity attribute (id, test id, label, title)
 *   text    role + visible text without counters
 *   scoped  role + name + text + the nearest ancestors (role and name)
 *   place   role + place among the parent's unnamed controls of that role + the nearest ancestors,
 *           for a control shown without a name or text (an icon button)
 *   css     role + generated CSS path (last resort)
 * A later screen resolves the target only when every strategy that still names
 * exactly one candidate names the SAME candidate, and (unless CSS was all it had)
 * at least one of them is not CSS; disagreement is drift, never a guess.
 *
 * A record (a table row or anything inside one, or one of the items whose identity attribute
 * differs only by a number, "reception-item-#") is data, not UI: its name, text and attribute
 * values name a room or a guest and are never stored. It keeps one strategy, its structure:
 *   record  role + ancestor roles + the identity attribute patterns it repeats
 * and resolves only with the record key the run is about (a room name), as the one candidate of
 * that structure whose name, text or ancestors hold the key as a whole word.
 * The backend rebuilds this descriptor (NavigationWebMapper); change both together.
 */
export const LOCATOR_VERSION = 'target-v2';
type Strategy = string[];
type BrowserCandidate = EvidenceCandidate;

/** Cells of a table record. A column header is the table's own UI. */
const RECORD_CELLS = new Set(['row', 'cell', 'gridcell', 'rowheader']);

/** Counters, times and amounts change between visits; the words around them do not.
 * Inputs are masked evidence: text is already NFC with collapsed whitespace. */
export function withoutCounters(value: string | undefined) {
  return (value ?? '').replace(/\p{N}+(?:[.,:/]\p{N}+)*/gu, '#');
}

function strategies(candidate: BrowserCandidate): Strategy[] {
  const { role } = candidate;
  const name = withoutCounters(candidate.name);
  const text = withoutCounters(candidate.text);
  const href = withoutCounters(candidate.url?.split('?')[0]);
  const result: Strategy[] = [];
  if (name) result.push(['name', role, name]);
  if (href) result.push(['href', role, href]);
  for (const key of Object.keys(candidate.attributes ?? {}).sort())
    result.push(['attr', role, key, candidate.attributes![key]!]);
  if (text) result.push(['text', role, text]);
  const ancestors = candidate.ancestors.map((ancestor) => `${ancestor.role}:${withoutCounters(ancestor.name)}`);
  if (name || text) result.push(['scoped', role, name, text, ...ancestors]);
  if (candidate.place) result.push(['place', role, candidate.place, ...ancestors]);
  if (candidate.selector?.length) result.push(['css', role, ...candidate.selector]);
  return result;
}

/** Identity attributes that repeat across records of one role with only their numbers changed. */
function repeatedPatterns(screen: BrowserCandidate[]) {
  const values = new Map<string, Set<string>>();
  for (const candidate of screen)
    for (const [key, value] of Object.entries(candidate.attributes ?? {})) {
      const pattern = canonicalJson([candidate.role, key, withoutCounters(value)]);
      values.set(pattern, (values.get(pattern) ?? new Set()).add(value));
    }
  return (candidate: BrowserCandidate) =>
    Object.keys(candidate.attributes ?? {})
      .sort()
      .map((key) => [key, withoutCounters(candidate.attributes![key])] as const)
      .filter(([key, pattern]) => (values.get(canonicalJson([candidate.role, key, pattern]))?.size ?? 0) > 1)
      .map(([key, pattern]) => `${key}=${pattern}`);
}

const ancestorRoles = (candidate: BrowserCandidate) => candidate.ancestors.map((ancestor) => ancestor.role).join('>');

/** The record structure of `candidate`, or undefined when it is a control of the PMS itself. */
function recordStrategy(candidate: BrowserCandidate, patterns: string[]): Strategy | undefined {
  const roles = [candidate.role, ...candidate.ancestors.map((ancestor) => ancestor.role)];
  const tableRecord = roles.some((role) => RECORD_CELLS.has(role)) && !roles.includes('columnheader');
  if (!tableRecord && !patterns.length) return undefined;
  return ['record', candidate.role, ancestorRoles(candidate), ...patterns];
}

function matchesRecord(candidate: BrowserCandidate, [, role, ancestors, ...patterns]: Strategy) {
  return (
    candidate.role === role &&
    ancestorRoles(candidate) === ancestors &&
    patterns.every((pattern) => {
      const split = pattern.indexOf('=');
      const value = split > 0 ? candidate.attributes?.[pattern.slice(0, split)] : undefined;
      return value !== undefined && withoutCounters(value) === pattern.slice(split + 1);
    })
  );
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether the record holds `key` as a whole word in its own name or text or an ancestor's name. */
function holdsKey(candidate: BrowserCandidate, key: string) {
  const word = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(key)}(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
  return [candidate.name, candidate.text ?? '', ...candidate.ancestors.map((ancestor) => ancestor.name)].some((value) =>
    word.test(value.normalize('NFC')),
  );
}

/** Candidates of one screen by strategy, so uniqueness is one lookup. */
function index(candidates: BrowserCandidate[]) {
  const byStrategy = new Map<string, BrowserCandidate[]>();
  for (const candidate of candidates)
    for (const strategy of strategies(candidate)) {
      const key = canonicalJson(strategy);
      const matches = byStrategy.get(key);
      if (matches) matches.push(candidate);
      else byStrategy.set(key, [candidate]);
    }
  return byStrategy;
}

/** Descriptors learnable on one screen (its candidates), indexed once for all of them. */
export function screenLocators(screen: BrowserCandidate[]) {
  const byStrategy = index(screen);
  const patternsOf = repeatedPatterns(screen);
  return (candidate: BrowserCandidate) => {
    const record = recordStrategy(candidate, patternsOf(candidate));
    return canonicalJson({
      version: LOCATOR_VERSION,
      role: candidate.role,
      strategies: record
        ? [record]
        : strategies(candidate).filter((strategy) => byStrategy.get(canonicalJson(strategy))?.length === 1),
    });
  };
}

const isStrategy = (value: unknown): value is Strategy =>
  Array.isArray(value) && value.every((part) => typeof part === 'string');

function parse(locator: string | null | undefined) {
  if (!locator) return undefined;
  let descriptor: unknown;
  try {
    descriptor = JSON.parse(locator);
  } catch {
    return undefined;
  }
  const { version, role, strategies: learned } = (descriptor ?? {}) as Record<string, unknown>;
  if (version !== LOCATOR_VERSION || typeof role !== 'string' || !Array.isArray(learned)) return undefined;
  if (!learned.every(isStrategy)) return undefined;
  return { role, learned };
}

/** The candidate a learned descriptor names on `evidence`, or undefined when it is missing,
 * ambiguous or contradicted. A record needs the run's record key (`rowKey`). */
function resolveCandidate(locator: string | null | undefined, evidence: NavigationEvidence, rowKey?: string) {
  const descriptor = parse(locator);
  if (!descriptor) return undefined;
  const { role, learned } = descriptor;
  const record = learned.find((strategy) => strategy[0] === 'record');
  if (record) {
    const key = rowKey?.normalize('NFC').trim();
    if (!key || learned.length !== 1) return undefined;
    const matches = evidence.candidates.filter((item) => matchesRecord(item, record) && holdsKey(item, key));
    return matches.length === 1 ? matches[0] : undefined;
  }
  const byStrategy = index(evidence.candidates);
  const votes = new Set<BrowserCandidate>();
  let semantic = false;
  for (const strategy of learned) {
    const matches = byStrategy.get(canonicalJson(strategy)) ?? [];
    if (matches.length !== 1 || matches[0]!.role !== role) continue;
    votes.add(matches[0]!);
    if (strategy[0] !== 'css') semantic = true;
  }
  // A CSS path alone never re-identifies a control learned by its meaning: a
  // renamed control in the old place ("Lưu" became "Xóa") is drift, not a hit.
  const learnedSemantic = learned.some((strategy) => strategy[0] !== 'css');
  if (votes.size !== 1 || (learnedSemantic && !semantic)) return undefined;
  return [...votes][0];
}

/** Current handle for a learned descriptor, or undefined when it is missing, ambiguous or contradicted.
 * A record target resolves only with `rowKey`, the record (room) the run is about. */
export function resolveCachedAction(
  action: BrowserRefAction,
  evidence: NavigationEvidence,
  rowKey?: string,
): BrowserRefAction | undefined {
  const candidate = resolveCandidate(action.locator, evidence, rowKey);
  return candidate && { kind: action.kind, frameId: candidate.frameId, ref: candidate.ref, locator: action.locator };
}

/** The masked frames of `evidence` (its snapshot), or undefined when it has none. */
export function snapshotFrames(evidence: NavigationEvidence) {
  if (!evidence.snapshot) return undefined;
  return (JSON.parse(evidence.snapshot) as { frames: Array<{ frameId: number; tree: AriaNode[] }> }).frames;
}

/**
 * How a page shows the control a descriptor names, for a descriptor that did not resolve to an actionable candidate.
 * By its accessible name (`name` strategy): `disabled` when every control of its role and name is disabled, `absent`
 * when the page shows none, `enabled` when one is shown enabled (it should have resolved: drift). By its place
 * (`place` strategy, an icon button): `disabled` or `enabled` the same way, but never `absent`: a place the page does
 * not show may be any other change of the page, not the control's absence. Undefined when the descriptor has neither,
 * the evidence has no snapshot, or a place is not shown, so the page cannot say.
 */
export function controlState(
  locator: string | null | undefined,
  evidence: NavigationEvidence,
): 'enabled' | 'disabled' | 'absent' | undefined {
  const descriptor = parse(locator);
  const frames = snapshotFrames(evidence);
  if (!descriptor || !frames) return undefined;
  const name = descriptor.learned.find((strategy) => strategy[0] === 'name');
  const place = descriptor.learned.find((strategy) => strategy[0] === 'place');
  const wanted = name ?? place;
  if (!wanted) return undefined;
  const key = canonicalJson(wanted);
  const shown = treeControls(frames).filter(
    (control) =>
      control.role === descriptor.role && strategies(control).some((strategy) => canonicalJson(strategy) === key),
  );
  if (!shown.length) return name ? 'absent' : undefined;
  return shown.every((control) => control.disabled) ? 'disabled' : 'enabled';
}

/** Whether the descriptor of `action` names its own control on the screen it was learned on:
 * the one candidate it resolves to, or for a record, a candidate of the learned structure. */
export function learnableAction(action: BrowserRefAction, evidence: NavigationEvidence) {
  const own = evidence.candidates.find((item) => item.frameId === action.frameId && item.ref === action.ref);
  const descriptor = parse(action.locator);
  if (!own || !descriptor) return false;
  const record = descriptor.learned.find((strategy) => strategy[0] === 'record');
  if (record) return descriptor.learned.length === 1 && matchesRecord(own, record);
  return resolveCandidate(action.locator, evidence) === own;
}
