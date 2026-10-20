/** A conservative local deadline: server duration anchored before the request began. */
export function elapsedDeadline(expiresAt: string, serverTime: string, requestStarted: number): number {
  const duration = Date.parse(expiresAt) - Date.parse(serverTime);
  if (!Number.isFinite(duration) || !Number.isFinite(requestStarted)) throw new Error('Invalid server timing');
  return requestStarted + duration;
}

export const monotonicNow = () => performance.now();
