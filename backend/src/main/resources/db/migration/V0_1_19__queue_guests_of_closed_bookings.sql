-- 0.1.19 a cancel, a no-show or an expired hold now starts the guest's retention, like a checkout. Profiles whose bookings
-- all closed that way before this release were never queued, so they enter the same queue here: latest closure plus the
-- hotel's `guest.identity_retention.purgeAfterCheckoutHours`, 24 when the hotel never set it. An earlier due time stands.
-- The purge job still re-checks every row, so a newer open booking or a no-show that can be reinstated keeps its profile.
--
-- A profile with a booking whose open folio still owes money stays out. Only that profile can say who owes it, and this
-- migration opens no debts and moves no money.
WITH bookings_of_profile AS (
    SELECT accommodation_id, booker_guest_id AS guest_id, id AS booking_id
    FROM bookings
    UNION
    SELECT accommodation_id, guest_id, booking_id
    FROM guest_common
    WHERE guest_id IS NOT NULL AND role IS NOT NULL AND booking_id IS NOT NULL
),
owing AS (
    SELECT folio.accommodation_id, folio.booking_id
    FROM folios folio
    WHERE folio.status = 'OPEN'
      AND (SELECT coalesce(sum(charge.amount + charge.vat_amount), 0)
           FROM folio_charges charge
           WHERE charge.accommodation_id = folio.accommodation_id AND charge.folio_id = folio.id)
          > (SELECT coalesce(sum(CASE payment.kind WHEN 'PAYMENT' THEN payment.amount ELSE -payment.amount END), 0)
             FROM payments payment
             WHERE payment.accommodation_id = folio.accommodation_id AND payment.folio_id = folio.id)
          + (SELECT coalesce(sum(CASE WHEN move.to_folio_id = folio.id THEN move.amount ELSE -move.amount END), 0)
             FROM folio_transfers move
             WHERE move.accommodation_id = folio.accommodation_id
               AND folio.id IN (move.from_folio_id, move.to_folio_id))
),
closed AS (
    SELECT profile.accommodation_id,
           profile.guest_id,
           max(coalesce(booking.cancelled_at, booking.no_show_at, booking.updated_at)) AS closed_at
    FROM bookings_of_profile profile
    JOIN bookings booking ON booking.accommodation_id = profile.accommodation_id AND booking.id = profile.booking_id
    LEFT JOIN owing ON owing.accommodation_id = booking.accommodation_id AND owing.booking_id = booking.id
    GROUP BY profile.accommodation_id, profile.guest_id
    HAVING bool_and(booking.status IN ('CANCELLED', 'NO_SHOW')) AND count(owing.booking_id) = 0
),
due AS (
    SELECT closed.accommodation_id,
           closed.guest_id,
           closed.closed_at + make_interval(hours => coalesce(
               (SELECT (policy.value ->> 'purgeAfterCheckoutHours')::integer
                FROM business_policies policy
                WHERE policy.accommodation_id = closed.accommodation_id AND policy.key = 'guest.identity_retention'),
               24)) AS purge_after
    FROM closed
)
UPDATE guest_common profile
SET purge_after = due.purge_after, updated_at = now()
FROM due
WHERE profile.accommodation_id = due.accommodation_id
  AND profile.id = due.guest_id
  AND profile.purged_at IS NULL
  AND (profile.purge_after IS NULL OR profile.purge_after > due.purge_after);
