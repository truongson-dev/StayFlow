import { performance } from 'node:perf_hooks';
// This prototype emits evidence only; it is not a replacement for the CI planner.
import { isTest } from './graph.mjs';

export function selectTests(before, after, changedFiles, { uncertainty = 'full' } = {}) {
  if (!['full', 'retain-consumers'].includes(uncertainty)) throw new Error('Unknown uncertainty strategy');
  const begin = performance.now();
  const nodes = { ...before.nodes, ...after.nodes };
  const reverse = new Map();
  for (const [consumer, dependency] of [...before.edges, ...after.edges]) {
    if (!reverse.has(dependency)) reverse.set(dependency, new Set());
    reverse.get(dependency).add(consumer);
  }
  const parents = new Map();
  const queue = [];
  const reasons = [];
  const enqueue = (id, parent = null) => {
    if (!parents.has(id)) {
      parents.set(id, parent);
      queue.push(id);
    }
  };
  let full = false;
  for (const file of changedFiles) {
    const ids = Object.keys(nodes).filter((id) => nodes[id].file === file);
    if (!ids.length || /(?:config|\.d\.ts$)/.test(file)) {
      full = true;
      reasons.push({ file, reason: 'unknown-or-configuration-input' });
    }
    for (const id of ids) {
      if (before.nodes[id]?.text === after.nodes[id]?.text) continue;
      enqueue(id);
      if (nodes[id].kind === 'link') {
        full = true;
        reasons.push({ file, reason: 'import-export-surface-changed' });
      }
    }
    if (isTest(file) && after.nodes[`${file}#test`]) enqueue(`${file}#test`);
  }
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    if (nodes[id]?.kind === 'test') continue;
    for (const consumer of reverse.get(id) ?? []) enqueue(consumer, id);
  }
  const affectedFiles = new Set(queue.map((id) => nodes[id]?.file));
  // Unknown dependency chains may enter any unobserved consumer. In this first version,
  // unresolved imports/syntax and dynamic constructs forbid claiming a safe narrow plan.
  const unsafe = [...before.diagnostics, ...after.diagnostics];
  // Experimental alternative: always execute every statically reachable consumer of
  // every uncertain file, irrespective of which symbol changed. This is deliberately
  // file-level: namespace access and missing symbol edges cannot narrow this guard.
  // Opaque runtime/global relations remain a rollout limitation, not a safety proof.
  const uncertainFiles = new Set(unsafe.map((item) => item.file));
  const fileReverse = new Map();
  for (const [consumer, dependency] of [...before.imports, ...after.imports]) {
    if (!fileReverse.has(dependency)) fileReverse.set(dependency, new Set());
    fileReverse.get(dependency).add(consumer);
  }
  const guardQueue = [...uncertainFiles];
  for (let index = 0; index < guardQueue.length; index++) {
    for (const consumer of fileReverse.get(guardQueue[index]) ?? []) {
      if (!uncertainFiles.has(consumer)) {
        uncertainFiles.add(consumer);
        guardQueue.push(consumer);
      }
    }
  }
  const retainedUncertainTests = guardQueue.filter((file) => after.nodes[`${file}#test`]).sort();
  const unboundedDiagnostic = unsafe.some((item) => !nodes[`${item.file}#module`]);
  if (unsafe.length && (uncertainty === 'full' || unboundedDiagnostic)) {
    full = true;
    reasons.push({ reason: 'graph-has-unproven-relations', count: unsafe.length });
  }
  const traced = queue
    .filter((id) => nodes[id]?.kind === 'test' && after.nodes[id])
    .map((id) => nodes[id].file)
    .sort();
  const retainedBoundaryTests = Object.values(after.nodes)
    .filter(
      (n) => n.kind === 'test' && (/tooling\/verification\//.test(n.file) || /-(?:browser|live)\.test\./.test(n.file)),
    )
    .map((n) => n.file)
    .sort();
  const all = Object.values(after.nodes)
    .filter((n) => n.kind === 'test')
    .map((n) => n.file)
    .sort();
  const paths = {};
  for (const file of traced) {
    const path = [];
    let id = `${file}#test`;
    while (id) {
      path.push(id);
      id = parents.get(id);
    }
    paths[file] = path.reverse();
  }
  return {
    reportOnly: true,
    mode: full ? 'full-fallback' : unsafe.length ? 'guarded-symbol-experiment' : 'symbol',
    changedFiles,
    tracedTests: traced,
    retainedBoundaryTests,
    retainedUncertainTests: uncertainty === 'retain-consumers' ? retainedUncertainTests : [],
    uncertaintyStrategy: uncertainty,
    selectedTests: full ? all : [...new Set([...traced, ...retainedBoundaryTests, ...retainedUncertainTests])].sort(),
    affectedApps: [
      ...new Set([...affectedFiles].filter((f) => f?.startsWith('app/')).map((f) => f.split('/')[1])),
    ].sort(),
    reasons,
    paths,
    metrics: { visitedNodes: queue.length, seconds: (performance.now() - begin) / 1000 },
  };
}
