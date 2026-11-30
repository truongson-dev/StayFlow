import { ProofSupersededError } from './proof-workflow';

/** Cancel stale in-flight commands and reject results after a session/selection change. Never replay writes. */
export function createScopedOperation<Input, Output>(options: {
  getScope: () => string | null;
  execute: (input: Input, signal: AbortSignal) => Promise<Output>;
}) {
  let active: AbortController | null = null;
  const reset = () => {
    active?.abort();
    active = null;
  };
  return {
    reset,
    async execute(input: Input): Promise<Output> {
      reset();
      const scope = options.getScope();
      if (scope === null) throw new ProofSupersededError();
      const controller = new AbortController();
      active = controller;
      try {
        const result = await options.execute(input, controller.signal);
        if (active !== controller || options.getScope() !== scope) throw new ProofSupersededError();
        return result;
      } catch (error) {
        if (active !== controller || options.getScope() !== scope) throw new ProofSupersededError();
        throw error;
      } finally {
        if (active === controller) active = null;
      }
    },
  };
}
