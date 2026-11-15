import { useCallback, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { earlySurchargeAsked, earlySurchargeDecision, type EarlySurchargeChoiceValue } from '@repo/entities/booking';
import type { ReceivedReservation } from '@repo/entities/reservation';
import {
  receiveReservationMutationOptions,
  uncertainAdmission,
  type ReceiveReservationInput,
} from '@repo/features/receive-reservation';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import type { ArrivalStay } from './use-arrival-stay';

/** A guest of the admitted room as the receipt names them. */
export interface AdmittedGuest {
  id: string;
  fullName: string | null;
}
interface Receipt {
  key: string;
  roomCode: string | null;
  roomTypeName?: string;
  occupants: (AdmittedGuest & { isPrimary: boolean })[];
}

/**
 * The walk-in admission of one room. A request of unknown outcome is retried as sent, with the same idempotency key
 * (never a second stay); an early check-in surcharge the backend asks about is answered on that same request.
 */
export function useWalkInAdmission({
  dependencies: d,
  stay,
  canWaiveEarlySurcharge,
}: {
  dependencies: RegisterReservationDependencies;
  stay: ArrivalStay;
  /** `billing.folio.read`: may waive the early check-in surcharge (otherwise it applies). */
  canWaiveEarlySurcharge: boolean;
}) {
  const create = useMutation(receiveReservationMutationOptions(d));
  const [result, setResult] = useState<ReceivedReservation | null>(null);
  const [sent, setSent] = useState<ReceiveReservationInput | null>(null);
  const [earlyChoice, setEarlyChoice] = useState<EarlySurchargeChoiceValue>(null);
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  const receipt = useRef<Receipt | null>(null);
  const askedEarly = earlySurchargeAsked(create.error);
  const surchargeAsked = askedEarly !== null;
  const { reset } = create;
  const earlyDecision = earlySurchargeDecision(canWaiveEarlySurcharge, earlyChoice);

  const send = (input: ReceiveReservationInput, guests: readonly AdmittedGuest[]) => {
    if (receipt.current?.key !== input.idempotencyKey) {
      const room = stay.availability.data?.find((item) => item.roomId === input.roomId);
      receipt.current = {
        key: input.idempotencyKey,
        roomCode: room?.roomCode ?? null,
        roomTypeName: stay.types.data?.find((type) => type.id === room?.roomTypeId)?.name,
        occupants: guests.map((guest, index) => ({ ...guest, isPrimary: index === 0 })),
      };
    }
    setSent(input);
    create.mutate(input, { onSuccess: setResult });
  };

  /** The desk changed what was sent: a surcharge question belonged to the old request. */
  const forget = useCallback(() => {
    if (surchargeAsked) reset();
    setSent(null);
  }, [surchargeAsked, reset]);

  return {
    create,
    result,
    sent,
    askedEarly,
    earlyChoice,
    setEarlyChoice,
    earlyDecision,
    /** The request left but its outcome is unknown: it is retried as sent, never edited or sent again. */
    unknownOutcome: !!sent && uncertainAdmission(create.error),
    /** The room and guests as they were when the stay was admitted, for the receipt. */
    receipt: receipt.current,
    /** Admit the room with its guests in order. Answers the surcharge question once it was asked. */
    admit: (admission: Omit<ReceiveReservationInput, 'idempotencyKey'>, guests: readonly AdmittedGuest[]) => {
      if (askedEarly && sent && earlyDecision) {
        send({ ...sent, applyEarlySurcharge: earlyDecision === 'apply' }, guests);
        return;
      }
      const fingerprint = JSON.stringify(admission);
      if (intent.current?.fingerprint !== fingerprint)
        intent.current = { fingerprint, key: globalThis.crypto.randomUUID() };
      send({ ...admission, idempotencyKey: intent.current.key }, guests);
    },
    retry: () => {
      if (sent) send(sent, []);
    },
    forget,
  };
}
