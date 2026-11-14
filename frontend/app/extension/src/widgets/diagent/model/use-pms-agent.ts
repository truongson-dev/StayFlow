import { useCallback, useEffect, useRef, useState } from 'react';
import {
  agentStatus,
  type PmsAgentAbilities,
  type PmsAgentStatus,
  type PmsSourceTab,
  type PmsSyncControl,
  type PmsSyncState,
} from '@repo/features/sync-pms';
import type { Message } from '@repo/shared/i18n';
import { useDescribeError } from '@/shared/lib';

/** How often the panel looks again for PMS tabs opened or closed while nothing else changed. */
const LOOK_AGAIN_MS = 3000;

export type PmsAgent = {
  state: PmsSyncState | null;
  status: PmsAgentStatus | null;
  /** Something waits for the person (a draft to confirm, a sign-in, a changed screen or a failed reading). */
  waiting: number;
  error: Message | null;
  busy: boolean;
  /** Runs one action at a time; its failure becomes `error`. */
  act(action: (control: PmsSyncControl) => Promise<void>): Promise<void>;
  /** The tab the person has open, to offer as the PMS; it changes nothing. */
  candidate(): Promise<PmsSourceTab | null>;
};

/**
 * DiAgent as the app sees it while the hotel's PMS is external: its state on this device, and what the signed-in
 * person may have it do, told to the background worker (which may then run the daily reading).
 */
export function usePmsAgent(
  control: PmsSyncControl,
  input: { enabled: boolean; abilities: PmsAgentAbilities; timeZone: string | null },
): PmsAgent {
  const describeError = useDescribeError();
  const [state, setState] = useState<PmsSyncState | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const { enabled, timeZone } = input;
  const { sync, onboard } = input.abilities;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let request = 0;
    const read = () => {
      const revision = ++request;
      control.read().then(
        (value) => {
          if (active && revision === request) setState(value);
        },
        (reason: unknown) => {
          if (active && revision === request) setError(describeError(reason));
        },
      );
    };
    read();
    const unsubscribe = control.subscribe(read);
    const timer = setInterval(read, LOOK_AGAIN_MS);
    return () => {
      active = false;
      unsubscribe();
      clearInterval(timer);
    };
  }, [control, enabled]);

  useEffect(() => {
    if (!enabled || !timeZone) return;
    control.arm({ sync, onboard }, timeZone).catch((reason: unknown) => setError(describeError(reason)));
  }, [control, enabled, sync, onboard, timeZone]);

  const act = useCallback(
    async (action: (control: PmsSyncControl) => Promise<void>) => {
      if (lock.current) return;
      lock.current = true;
      setError(null);
      setBusy(true);
      try {
        await action(control);
        setState(await control.read());
      } catch (reason) {
        setError(describeError(reason));
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [control, describeError],
  );

  const status =
    enabled && state ? agentStatus(state.activity, !!state.origin && !!state.source && state.active !== false) : null;
  const candidate = useCallback(() => control.candidate(), [control]);
  return { state, status, waiting: status?.kind === 'NEEDS_HELP' ? 1 : 0, error, busy, act, candidate };
}
