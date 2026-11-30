import { useState } from 'react';
import type { Route } from './operations-route';

/** The guest arrival in progress at the desk, kept across its screens. */
export function useArrivalState() {
  const [pendingGroupCode, setPendingGroupCode] = useState<string | null>(null);
  const [arrivalPeople, setArrivalPeople] = useState<{ code: string | null; ids: string[] }>({ code: null, ids: [] });
  const [arrivalBookingId, setArrivalBookingId] = useState<string | null>(null);
  /** The arrival screen (a route object) whose guests are entered by declaration code; any other shows the choice. */
  const [codeEntry, setCodeEntry] = useState<Route | null>(null);
  return {
    pendingGroupCode,
    setPendingGroupCode,
    arrivalPeople,
    setArrivalPeople,
    arrivalBookingId,
    setArrivalBookingId,
    codeEntry,
    setCodeEntry,
  };
}

export type ArrivalState = ReturnType<typeof useArrivalState>;
