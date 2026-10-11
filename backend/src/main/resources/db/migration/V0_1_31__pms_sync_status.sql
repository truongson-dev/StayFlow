-- 0.1.31 When an external hotel's PMS catalog was last read into StayFlow, and the currency the PMS showed its prices in.
-- One value per hotel, shared by every device that syncs it (it was kept per browser before). Additive only: both
-- columns are empty until the hotel's next catalog sync; StayFlow keeps prices in VND, so OTHER asks the person to check.
ALTER TABLE accommodations
    ADD COLUMN pms_catalog_synced_at timestamptz NULL,
    ADD COLUMN pms_catalog_currency text NULL;
-- The checks hold at once: both columns are new and empty, and the previous backend never writes them, so they cannot
-- reject its writes.
ALTER TABLE accommodations
    ADD CONSTRAINT accommodations_pms_catalog_currency_ck CHECK (pms_catalog_currency IN ('VND', 'OTHER', 'UNKNOWN')),
    ADD CONSTRAINT accommodations_pms_catalog_sync_ck CHECK ((pms_catalog_synced_at IS NULL) = (pms_catalog_currency IS NULL));
COMMENT ON COLUMN accommodations.pms_catalog_synced_at IS 'When the external PMS catalog was last imported whole (rooms last).';
COMMENT ON COLUMN accommodations.pms_catalog_currency IS 'The currency the PMS showed at that import: VND, OTHER or UNKNOWN.';
