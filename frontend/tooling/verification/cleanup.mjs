/** Run every disposer in order, even after failure, with a bound per resource. */
export async function cleanupAll(...disposers) {
  const errors = [];
  for (const dispose of disposers) {
    let timer;
    try {
      await Promise.race([
        Promise.resolve().then(dispose),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Resource cleanup exceeded 10000ms')), 10_000);
        }),
      ]);
    } catch (error) {
      errors.push(error);
    } finally {
      clearTimeout(timer);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Verification resource cleanup failed');
}
