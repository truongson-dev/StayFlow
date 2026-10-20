/** Ephemeral verification for JSON command DTOs. No domain endpoints or OTP rules. */
export interface ProofWorkflowOptions<Input, Proof, Result> {
  getScope: () => string | null;
  request: (input: Input, signal: AbortSignal) => Promise<Proof>;
  submit: (input: Input, proof: Proof, code: string, signal: AbortSignal) => Promise<Result>;
}
export class ProofSupersededError extends Error {
  override readonly name = 'ProofSupersededError';
  constructor() {
    super('Verification changed; request a new challenge');
  }
}
// JSON round-trip works in Hermes as well as browsers. Inputs/proofs are JSON DTOs,
// never native handles, Dates or class instances. Callers validate before requesting.
function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
export function createProofWorkflow<Input, Proof, Result>(options: ProofWorkflowOptions<Input, Proof, Result>) {
  let generation = 0;
  let controller: AbortController | null = null;
  let pending: { input: Input; proof: Proof; scope: string; generation: number } | null = null;
  function reset() {
    generation += 1;
    pending = null;
    controller?.abort();
    controller = null;
  }
  function assertCurrent(expected: number, scope: string) {
    if (generation !== expected || options.getScope() !== scope) {
      if (generation === expected) reset();
      throw new ProofSupersededError();
    }
  }
  return {
    reset,
    hasProof() {
      if (pending && options.getScope() !== pending.scope) reset();
      return pending !== null;
    },
    async request(input: Input): Promise<Proof> {
      reset();
      const scope = options.getScope();
      if (scope === null) throw new ProofSupersededError();
      const captured = snapshot(input);
      const expected = generation;
      const active = new AbortController();
      controller = active;
      try {
        const proof = await options.request(snapshot(captured), active.signal);
        assertCurrent(expected, scope);
        pending = { input: captured, proof: snapshot(proof), scope, generation: expected };
        return snapshot(proof);
      } finally {
        if (controller === active) controller = null;
      }
    },
    async submit(code: string): Promise<Result> {
      const captured = pending;
      if (!captured) throw new ProofSupersededError();
      assertCurrent(captured.generation, captured.scope);
      pending = null; // Single-use even if network outcome is ambiguous; never replay.
      const active = new AbortController();
      controller = active;
      try {
        const result = await options.submit(snapshot(captured.input), snapshot(captured.proof), code, active.signal);
        assertCurrent(captured.generation, captured.scope);
        return result;
      } finally {
        if (controller === active) controller = null;
      }
    },
  };
}
