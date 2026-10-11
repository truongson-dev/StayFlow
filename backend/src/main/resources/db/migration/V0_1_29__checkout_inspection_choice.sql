-- 0.1.29 whether a room is inspected before checkout is the receptionist's choice on the checkout screen, never a policy.
-- The choice is kept as `inspection_skipped_at` (null: sent to inspection, or not chosen yet). The `stay.checkout_inspection`
-- policy rows stay: during a blue/green switch, or after a rollback, the previous release still reads them, and without
-- the row it would fall back to its default (required) for hotels that had turned inspection off. This release no longer
-- reads or writes the key; a later contract migration removes the rows once no running release reads them.
--
-- An attempt the policy had already settled as "no inspection" is backfilled as skipped, so a checkout in progress does
-- not go back to the choice. An open attempt that was sent to inspection but has no task (nothing to wait for, nothing
-- to complete) is put back to "not chosen yet", so the desk chooses instead of waiting forever.
ALTER TABLE reservation_checkout_intents ADD COLUMN inspection_skipped_at timestamptz;
UPDATE reservation_checkout_intents SET inspection_skipped_at = requested_at WHERE inspection_required = false;
UPDATE reservation_checkout_intents SET inspection_required = false
WHERE inspection_required = true AND inspection_task_id IS NULL AND inspection_completed_at IS NULL
  AND finalized_at IS NULL AND cancelled_at IS NULL;

ALTER TABLE booking_checkouts ADD COLUMN inspection_skipped_at timestamptz;
UPDATE booking_checkouts SET inspection_skipped_at = initiated_at WHERE inspection_required = false;
UPDATE booking_checkouts SET inspection_required = false
WHERE inspection_required = true AND cardinality(inspection_task_ids) = 0 AND inspection_completed_at IS NULL
  AND finalized_at IS NULL;
