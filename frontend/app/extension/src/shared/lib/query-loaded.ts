/**
 * Whether every failed read still has data from an earlier load, so the screen keeps showing it: then a failed
 * background refresh is told by its toast alone and `QueryFeedback` adds no "Chưa tải được …" line (R7-console-02).
 */
export function queriesLoaded(queries: readonly { isError: boolean; data: unknown }[]): boolean {
  return queries.every((query) => !query.isError || query.data !== undefined);
}
