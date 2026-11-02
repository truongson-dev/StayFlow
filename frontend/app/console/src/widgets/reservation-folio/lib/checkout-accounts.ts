import { coversRoom, type BookingFolios, type FolioAccount } from '@repo/entities/folio';

/** Accounts stay separate: opposite balances must never cancel out in the checkout presentation. */
export const checkoutAccounts = (data: BookingFolios, stayId: string, wholeBooking: boolean) =>
  wholeBooking ? data.folios : data.folios.filter((account) => coversRoom(account, stayId));

/** The account checkout opens on: the one the server settles next, then the first with money left to deal with. */
export const nextCheckoutAccount = (accounts: readonly FolioAccount[], folioId?: string | null) =>
  accounts.find((account) => account.folio.id === folioId) ??
  accounts.find((account) => account.folio.balance !== 0) ??
  accounts[0];
