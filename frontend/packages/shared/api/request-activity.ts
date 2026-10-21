/** Per-runtime activity guard. Transport and response streams remain unchanged. */
export function createRequestActivity() {
  let pending = 0;
  return {
    start(method: string) {
      if (['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return () => {};
      pending++;
      let ended = false;
      return () => {
        if (!ended) {
          ended = true;
          pending--;
        }
      };
    },
    busy: () => pending > 0,
  };
}
