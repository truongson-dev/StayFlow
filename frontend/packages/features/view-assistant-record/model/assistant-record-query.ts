import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { AssistantSource } from '@repo/entities/assistant';
import { staffProfileQueryOptions, type Staff } from '@repo/entities/staff';
import { createPropertyApi, type Room, type RoomStatus } from '@repo/entities/property';
import { createInventoryApi, type CatalogItem, type InventoryDocument } from '@repo/entities/inventory';
import { createEinvoiceApi, type Einvoice } from '@repo/entities/einvoice';
import { createServiceOrderApi, type ServiceOrder } from '@repo/entities/service-order';
import { managedReservationQueryOptions, type ManagedReservation } from '@repo/entities/reservation';
import { taskDetailQueryOptions, type Task } from '@repo/entities/task';
import { debtCollectionQueryOptions, type Debt } from '@repo/entities/debt';
import {
  folioAccountOf,
  folioQueryOptions,
  reservationFolioQueryOptions,
  roomFolioAccounts,
  type Folio,
} from '@repo/entities/folio';

export interface AssistantRecordDependencies {
  queryClient: QueryClient;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  /** Whether the viewer may read inventory items, which name the lines of a stock document. */
  canReadInventoryItems: boolean;
}

/** One cited record as the backend holds it; the caller decides how each kind is shown. */
export type AssistantRecord =
  | { type: 'STAFF'; person: Staff }
  | { type: 'ROOM'; room: Room; status: RoomStatus }
  | { type: 'INVENTORY_ITEM'; item: CatalogItem }
  | { type: 'RESERVATION'; stay: ManagedReservation }
  | { type: 'TASK'; task: Task }
  | { type: 'DEBT'; debt: Debt }
  | { type: 'BOOKING_FOLIO'; folio: Folio }
  /** A stay can sit on two accounts (stay and service); their balances are never added together. */
  | { type: 'RESERVATION_FOLIO'; accounts: Folio[] }
  | { type: 'SERVICE_ORDER'; order: ServiceOrder }
  | { type: 'EINVOICE'; invoice: Einvoice }
  /** `items` holds only the catalog items that could be read. */
  | { type: 'INVENTORY_DOCUMENT'; document: InventoryDocument; items: Map<string, CatalogItem> };

export const assistantRecordKeys = {
  record: (sessionScope: string, accommodationId: string, source: Pick<AssistantSource, 'type' | 'id'>) =>
    ['assistant-record', sessionScope, accommodationId, source.type, source.id] as const,
};

async function readRecord(
  d: AssistantRecordDependencies,
  source: AssistantSource,
  signal: AbortSignal,
): Promise<AssistantRecord> {
  const { client, sessionScope, accommodationId } = d;
  switch (source.type) {
    case 'STAFF': {
      const person = await d.queryClient.fetchQuery(
        staffProfileQueryOptions(client, sessionScope, accommodationId, source.id),
      );
      if (!person) throw new Error('Record unavailable');
      return { type: 'STAFF', person };
    }
    case 'ROOM': {
      const api = createPropertyApi(client);
      const room = unwrapApiResult(await api.getRoom(accommodationId, source.id, signal));
      const status = unwrapApiResult(await api.getRoomStatus(accommodationId, room.roomStatusId, signal));
      return { type: 'ROOM', room, status };
    }
    case 'INVENTORY_ITEM':
      return {
        type: 'INVENTORY_ITEM',
        item: unwrapApiResult(await createInventoryApi(client).item(accommodationId, source.id, signal)),
      };
    case 'RESERVATION':
      return {
        type: 'RESERVATION',
        stay: await d.queryClient.fetchQuery(
          managedReservationQueryOptions(client, sessionScope, accommodationId, source.id),
        ),
      };
    case 'TASK':
      return {
        type: 'TASK',
        task: await d.queryClient.fetchQuery(taskDetailQueryOptions(client, sessionScope, accommodationId, source.id)),
      };
    case 'DEBT': {
      const debts = await d.queryClient.fetchQuery(debtCollectionQueryOptions(d));
      const debt = debts.find((item) => item.id === source.id);
      if (!debt) throw new Error('Record unavailable');
      return { type: 'DEBT', debt };
    }
    case 'BOOKING_FOLIO':
      return {
        type: 'BOOKING_FOLIO',
        folio: await d.queryClient.fetchQuery(folioQueryOptions(client, sessionScope, accommodationId, source.id)),
      };
    case 'RESERVATION_FOLIO': {
      const { folios } = await d.queryClient.fetchQuery(
        reservationFolioQueryOptions(client, sessionScope, accommodationId, source.id),
      );
      const stay = folioAccountOf({ folios }, source.id, 'STAY') ?? folios[0];
      const service = roomFolioAccounts({ folios }, source.id).service;
      return {
        type: 'RESERVATION_FOLIO',
        accounts: [stay, service].flatMap((account) => (account ? [account.folio] : [])),
      };
    }
    case 'SERVICE_ORDER':
      return {
        type: 'SERVICE_ORDER',
        order: unwrapApiResult(await createServiceOrderApi(client).detail(accommodationId, source.id, signal)),
      };
    case 'EINVOICE':
      return {
        type: 'EINVOICE',
        invoice: unwrapApiResult(await createEinvoiceApi(client).detail(accommodationId, source.id, signal)),
      };
    case 'INVENTORY_DOCUMENT': {
      const api = createInventoryApi(client);
      const document = unwrapApiResult(await api.document(accommodationId, source.id, signal));
      const items = new Map<string, CatalogItem>();
      if (d.canReadInventoryItems)
        for (const id of new Set(document.lines.map((line) => line.itemId))) {
          try {
            items.set(id, unwrapApiResult(await api.item(accommodationId, id, signal)));
          } catch {
            /* The document remains readable if a catalog item is unavailable. */
          }
        }
      return { type: 'INVENTORY_DOCUMENT', document, items };
    }
    default:
      throw new Error('Unsupported record');
  }
}

/** Reads one record an assistant answer cites, from the entity that owns that kind. */
export function assistantRecordQueryOptions(d: AssistantRecordDependencies, source: AssistantSource) {
  return queryOptions({
    queryKey: assistantRecordKeys.record(d.sessionScope, d.accommodationId, source),
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }) => readRecord(d, source, signal),
  });
}
