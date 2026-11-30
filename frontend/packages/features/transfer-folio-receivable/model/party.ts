import { createContactInput, debtContactDraft, type DebtContactDraft } from '@repo/entities/debt';
import type { ReceivableParty } from '@repo/entities/folio';

/**
 * Who a transfer goes to as the popup holds it: nobody yet while the desk searches, a known party, or a new one.
 * The search text alone is never a party, so a typing slip cannot open a second name for a known debtor.
 */
export type ReceivablePartyDraft =
  | { mode: 'search'; text: string }
  | { mode: 'picked'; party: ReceivableParty }
  | { mode: 'create'; name: string; contact: DebtContactDraft };

export const noReceivableParty: ReceivablePartyDraft = { mode: 'search', text: '' };

/** The debtor a transfer sends: a picked party's name and contact, or the typed ones; blank contact parts stay out. */
export function receivablePartyInput(draft: ReceivablePartyDraft) {
  switch (draft.mode) {
    case 'search':
      return { partyName: '' };
    case 'picked':
      return { partyName: draft.party.name, ...createContactInput(debtContactDraft(draft.party)) };
    case 'create':
      return { partyName: draft.name, ...createContactInput(draft.contact) };
  }
}
