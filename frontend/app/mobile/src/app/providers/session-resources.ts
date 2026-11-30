export interface SessionResource {
  kind: 'workflow' | 'stream' | 'voice' | 'push';
  stop(): void | Promise<void>;
  restart?(): void;
  beforeRotate?(): Promise<void>;
  afterRotate?(): Promise<void>;
  dispose?(): void;
}

/** App-owned resources leave while the current bearer is still available. */
export function createSessionResources(onError: (error: unknown) => void, timeoutMs = 5000) {
  const entries = new Set<SessionResource>();
  let generation = 0;
  let cleaning = 0;
  const order = { workflow: 0, stream: 1, voice: 2, push: 3 };
  async function stop(resource: SessionResource) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(resource.stop),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`${resource.kind} cleanup timed out`)), timeoutMs);
        }),
      ]);
    } catch (error) {
      onError(error);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    get cleaning() {
      return cleaning > 0;
    },
    get generation() {
      return generation;
    },
    register(resource: SessionResource) {
      if (cleaning > 0) throw new Error('Session cleanup is in progress');
      entries.add(resource);
      return () => {
        entries.delete(resource);
      };
    },
    disposeWorkflows() {
      for (const resource of [...entries])
        if (resource.kind === 'workflow') {
          resource.dispose?.();
          entries.delete(resource);
        }
    },
    async cleanupDuty() {
      cleaning += 1;
      try {
        for (const resource of [...entries])
          if (resource.kind === 'voice' || resource.kind === 'workflow') await stop(resource);
      } finally {
        cleaning -= 1;
      }
    },
    async cleanup() {
      generation += 1;
      cleaning += 1;
      const current = [...entries].sort((a, b) => order[a.kind] - order[b.kind]);
      for (const resource of current) if (resource.kind !== 'workflow') entries.delete(resource);
      try {
        for (const resource of current) await stop(resource);
      } finally {
        cleaning -= 1;
      }
    },
    async rotate<T>(operation: () => Promise<T>): Promise<T> {
      const streams = [...entries].filter((resource) => resource.kind === 'stream');
      for (const stream of streams) await stop(stream);
      const rotating = [...entries].filter((resource) => resource.beforeRotate);
      try {
        for (const resource of rotating) await resource.beforeRotate?.();
        return await operation();
      } finally {
        for (const resource of rotating)
          if (entries.has(resource)) {
            try {
              await resource.afterRotate?.();
            } catch (error) {
              onError(error);
              await stop(resource);
            }
          }
        for (const stream of streams) if (entries.has(stream)) stream.restart?.();
      }
    },
  };
}
