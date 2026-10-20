# register-reservation

Headless feature that registers a reservation (room, start, expiry) and returns the guest QR credential.

## Public API

- `registerReservationInputSchema`, `RegisterReservationInput` (`{ roomId, expiresAt, startsAt? }`), `RegisterReservationDependencies`, `registerReservationMutationOptions`.
- `closeReservationMutationOptions` is exported by `@repo/features/close-reservation`; `ReservationQr` and `RegisteredReservation` come from `@repo/entities/reservation`.

## Rules

- Requires `reservation.reservation.update` and `reservation.qr.generate`; closing requires `reservation.reservation.update`.
- The backend owns occupancy activation, room availability and authorization; the feature reproduces none of it.
- Only the `reservation` enters the query cache. The QR credential is transient mutation output (`gcTime: 0`, `cache: 'no-store'`); consume it without storing.
- No automatic retries. Registration invalidates room lists, room details, room-stay summaries and activity.
