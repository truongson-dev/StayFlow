import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { bookingQueryOptions } from '@repo/entities/booking';
import { bookingFoliosQueryOptions, folioAccountTitle } from '@repo/entities/folio';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';

/** The account a booking's money panel works on: the desk's choice, else the first whose balance `wanted` accepts. */
export function useBookingAccount(
  { client, sessionScope, accommodationId }: { client: HttpClient; sessionScope: string; accommodationId: string },
  bookingId: string,
  wanted: (balance: number) => boolean,
) {
  const { message } = useConsoleText();
  const query = useQuery(bookingFoliosQueryOptions(client, sessionScope, accommodationId, bookingId));
  const booking = useQuery(bookingQueryOptions(client, sessionScope, accommodationId, bookingId));
  const [chosen, setChosen] = useState<string>();
  const accounts = query.data?.folios ?? [];
  const account =
    accounts.find(({ folio }) => folio.id === chosen) ??
    accounts.find(({ folio }) => wanted(folio.balance)) ??
    accounts[0];
  const roomCode = (id: string) => booking.data?.rooms.find((room) => room.reservationId === id)?.roomCode ?? undefined;
  return {
    query,
    folio: account?.folio,
    setChosen,
    options: accounts.map((option) => ({
      value: option.folio.id,
      label: message(folioAccountTitle(option, roomCode)),
    })),
  };
}
