-- A guest who asks to be erased while a booking is still open cannot have the row deleted: the stay goes on. Its
-- sensitive data is overwritten with placeholders instead, and this explicit marker tells every reader so (a
-- placeholder is never recognised by comparing text). The retention purge later deletes the row for real; purged_at
-- then takes precedence and the marker stays as the history of how the data was erased.
ALTER TABLE guest_common ADD COLUMN anonymised_at timestamptz;
COMMENT ON COLUMN guest_common.anonymised_at IS
    'When the sealed sensitive data (or the contact of a guest profile) was overwritten with placeholders at the guest''s request while a booking was open; NULL when never overwritten.';
