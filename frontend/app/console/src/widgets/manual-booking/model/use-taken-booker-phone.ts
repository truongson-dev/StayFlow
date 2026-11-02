import { useState } from 'react';
import { takenBookerPhone, type TakenBookerPhone } from '@repo/entities/booking';

export interface TakenBookerPhoneConflict<T extends object> {
  taken: TakenBookerPhone;
  /** The request the backend refused. */
  input: T;
}

/**
 * A typed booker's phone held by another guest: the backend refuses the request with `GUEST_PROFILE_PHONE_TAKEN`
 * (a new booking, and the check or save of an edit alike) and the desk picks that guest or edits the phone.
 */
export function useTakenBookerPhone<T extends object>() {
  const [conflict, setConflict] = useState<TakenBookerPhoneConflict<T> | null>(null);
  return {
    conflict,
    clear: () => setConflict(null),
    /** Remembers the refusal when `error` is that conflict; false for any other error. */
    report: (error: unknown, input: T) => {
      const taken = takenBookerPhone(error);
      setConflict(taken ? { taken, input } : null);
      return !!taken;
    },
  };
}
