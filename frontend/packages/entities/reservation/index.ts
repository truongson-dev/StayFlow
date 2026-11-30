export {
  reservationSchema,
  reservationQrSchema,
  registeredReservationSchema,
  type Reservation,
  type ReservationQr,
  type RegisteredReservation,
} from './model/reservation.schema';
export { createReservationApi } from './api/reservation-api';
export { reservationKeys, reservationQueryOptions, reservationByCodeQueryOptions } from './api/reservation-query';
export { stayProgress } from './lib/stay-progress';
export { isCurrentRoomStay } from './model/current-room-stay';

export * from './model/managed-reservation.schema';
export * from './model/reservation-checkout.schema';
export * from './model/reservation-operational-context.schema';
export {
  createManagedReservationApi,
  reservationPath,
  type ManagedReservationsInput,
  type ManagedReservationCollectionInput,
} from './api/managed-reservation-api';
export {
  reservationOperationalContextQueryOptions,
  managedReservationCollectionQueryOptions,
  managedReservationSnapshotQueryOptions,
  managedReservationQueryOptions,
  reservationCheckoutQueryOptions,
  reservationCheckoutPreviewQueryOptions,
  reservationCheckoutChatQueryOptions,
} from './api/managed-reservation-query';
export { managedReservationTiming, type ManagedReservationTiming } from './lib/managed-reservation-timing';
export {
  managedReservationStatusLabels,
  managedReservationCheckoutStageLabels,
  managedReservationCardNotice,
  managedReservationTimingLabels,
  managedReservationGuestLabel,
  managedOccupantLabel,
  type OccupantLabel,
} from './lib/managed-reservation-copy';
