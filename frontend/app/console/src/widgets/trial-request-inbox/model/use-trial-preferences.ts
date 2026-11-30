import { useEffect, useMemo, useState } from 'react';
import { createConsoleStorage } from '@/shared/platform';
import { defaultTrialPreferences, trialPreferencesSchema, type TrialPreferences } from './time-filter';

/** Stores presentation only. Customer data and search terms never enter browser storage. */
export function useTrialPreferences(account: string, agency: boolean) {
  const storage = useMemo(createConsoleStorage, []);
  const key = `stayflow.trial-view.v1:${account}`;
  const [preferences, setPreferences] = useState<TrialPreferences>(
    agency ? defaultTrialPreferences : { ...defaultTrialPreferences, common: { preset: 'ALL' } },
  );
  const [ready, setReady] = useState(!agency);
  useEffect(() => {
    if (!agency) return;
    let active = true;
    void storage
      .get(key)
      .then((raw) => {
        if (!active || !raw) return;
        try {
          const parsed = trialPreferencesSchema.safeParse(JSON.parse(raw));
          if (parsed.success) setPreferences(parsed.data);
        } catch {
          /* Discard malformed presentation settings. */
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [storage, key, agency]);
  const save = (next: TrialPreferences) => {
    setPreferences(next);
    if (agency) void storage.set(key, JSON.stringify(next)).catch(() => {});
  };
  return { preferences, save, ready };
}
