import { useCallback, useState, useSyncExternalStore } from 'react';
import { acknowledgeGuestTerms, getGuestTermsAcknowledged, subscribeGuestTermsAcknowledgment } from '@/shared/platform';

const unacknowledgedOnServer = () => false;

/** A visible agreement always starts unchecked; stored acknowledgment never preselects it. */
export function useGuestTerms(scope: string | null = null) {
  const acknowledged = useSyncExternalStore(
    subscribeGuestTermsAcknowledgment,
    getGuestTermsAcknowledged,
    unacknowledgedOnServer,
  );
  const [choice, setChoice] = useState({ scope, checked: false });
  const checked = choice.scope === scope && choice.checked;
  const setChecked = useCallback((value: boolean) => setChoice({ scope, checked: value }), [scope]);
  return {
    acknowledged,
    checked,
    setChecked,
    acknowledge: () => {
      if (checked) acknowledgeGuestTerms();
    },
  };
}
