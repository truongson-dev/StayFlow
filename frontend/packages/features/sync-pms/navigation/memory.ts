import type { BrowserRefAction } from '@repo/shared/platform';
import type { NavigationEdge, NavigationGraph, NavigationNode } from '@repo/entities/pms-automation';

export type Attempt = { source: string; action: BrowserRefAction; target?: string; outcome: string };
export const actionKey = (action: BrowserRefAction) => `${action.kind}:${action.frameId}:${action.ref}`;
// Model context names an attempt by its action on that screen. The target
// descriptor stays out: its text strategies repeat record text (guest names,
// phones) that the model already sees once in the page evidence.
const contextAttempt = ({ action, ...attempt }: Attempt) => ({ ...attempt, action: actionKey(action) });
// Failed attempts on the current screen the model sees by name; older ones only by count. Their
// controls are no longer offered, so the names only steer the model away from the same idea.
const RECENT_FAILURES = 8;

export class NavigationMemory {
  readonly nodes = new Map<string, NavigationNode>();
  readonly edges = new Map<string, NavigationEdge[]>();
  readonly attempts: Attempt[] = [];
  readonly stack: string[] = [];
  readonly exhausted = new Set<string>();
  private readonly rejected = new Set<string>();
  private level = 0;

  constructor(
    graph: NavigationGraph,
    private readonly capacity: number,
  ) {
    for (const node of graph.nodes) this.nodes.set(node.screen, node);
    for (const edge of graph.edges) this.addEdge(edge);
  }
  /** Screens may be joined by several edges (alternative controls); one per target descriptor. */
  addEdge(edge: NavigationEdge) {
    const edges = this.edges.get(edge.source) ?? [];
    const index = edges.findIndex(
      (item) =>
        item.target === edge.target &&
        item.action.kind === edge.action.kind &&
        item.action.locator === edge.action.locator,
    );
    if (index >= 0) edges[index] = edge;
    else edges.push(edge);
    this.edges.set(edge.source, edges);
  }
  removeEdge(edge: NavigationEdge) {
    this.edges.set(
      edge.source,
      (this.edges.get(edge.source) ?? []).filter((item) => item !== edge),
    );
  }
  visit(screen: string) {
    const index = this.stack.indexOf(screen);
    if (index >= 0) this.stack.splice(index + 1);
    else this.stack.push(screen);
    if (this.stack.length > this.capacity) this.stack.shift();
  }
  record(attempt: Attempt) {
    this.attempts.push(attempt);
    if (this.attempts.length > this.capacity) this.attempts.shift();
    if (attempt.outcome !== 'VALID')
      this.rejected.add(
        `${attempt.source}/${attempt.action.kind}:${attempt.action.locator ?? actionKey(attempt.action)}`,
      );
  }
  blocked(source: string, action: BrowserRefAction) {
    return this.rejected.has(`${source}/${action.kind}:${action.locator ?? actionKey(action)}`);
  }
  expand() {
    if (this.level >= 3) return false;
    this.level++;
    return true;
  }
  progress() {
    this.level = Math.max(0, this.level - 1);
  }

  evidenceBudget(maxChars: number) {
    return Math.floor(maxChars * (0.18 + this.level * 0.06));
  }

  context(required: Record<string, unknown>, maxChars: number, includeHistory = true): string {
    const source = String(required.screen ?? '');
    const failed = this.attempts.filter((item) => item.source === source && item.outcome !== 'VALID');
    const base: Record<string, unknown> = {
      ...required,
      failedAttempts: failed
        .slice(-RECENT_FAILURES)
        .map(({ action, outcome, target }) => ({ action: actionKey(action), outcome, ...(target ? { target } : {}) })),
      ...(failed.length > RECENT_FAILURES ? { earlierFailures: failed.length - RECENT_FAILURES } : {}),
    };
    if (JSON.stringify(base).length > maxChars) throw new Error('NAVIGATION_CONTEXT_LIMIT');
    if (!includeHistory) return JSON.stringify(base);
    // Names only: routes and skeletons are identity data, not model context.
    const named = (node: NavigationNode | undefined) => node && { screen: node.screen, description: node.description };
    const optional = [
      ['previous', this.stack.slice(-2).map((screen) => named(this.nodes.get(screen)))],
      ['branch', this.attempts.slice(-12).map(contextAttempt)],
      [
        'frontiers',
        [...this.nodes.values()]
          .filter((node) => !this.exhausted.has(node.screen))
          .slice(0, 30)
          .map(named),
      ],
    ] as const;
    for (const [index, [key, value]] of optional.entries()) {
      if (index >= this.level) break;
      if (JSON.stringify({ ...base, [key]: value }).length <= maxChars) base[key] = value;
    }
    return JSON.stringify(base);
  }

  paths(source: string): Map<string, NavigationEdge[]> {
    const paths = new Map<string, NavigationEdge[]>([[source, []]]);
    const queue = [source];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]!;
      for (const edge of this.edges.get(current) ?? []) {
        if (paths.has(edge.target) || this.blocked(current, edge.action)) continue;
        paths.set(edge.target, [...(paths.get(current) ?? []), edge]);
        queue.push(edge.target);
      }
    }
    return paths;
  }
}
