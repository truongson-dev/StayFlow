-- 0.1.23 A hotel runs exactly one of two PMS modes: StayFlow (native) or EXTERNAL (rooms mirrored from a third-party PMS).
-- StayFlow no longer ships hand-written per-vendor DOM profiles, so the profile catalog and every reference to one go.
--
-- Mode: every hotel that named a vendor profile (KiotViet, KhachSanSo) becomes EXTERNAL; StayFlow hotels are untouched.
-- updated_at is kept: no person changed the hotel. The FK to the profile catalog becomes a CHECK on the two values.
ALTER TABLE accommodations DROP CONSTRAINT accommodations_pms_profile_fk;
UPDATE accommodations SET pms_profile_id = 'EXTERNAL' WHERE pms_profile_id <> 'StayFlow';
ALTER TABLE accommodations ADD CONSTRAINT accommodations_pms_profile_ck CHECK (pms_profile_id IN ('StayFlow', 'EXTERNAL'));
COMMENT ON COLUMN accommodations.pms_profile_id IS 'StayFlow runs booking and billing natively; EXTERNAL mirrors rooms from a third-party PMS.';
DROP TABLE pms_profiles;

-- Stay identity: a provider stay is identified inside its accommodation, which has one PMS, so the source name that
-- named a profile no longer takes part. Two rows that differed only by source would now collide and fail this
-- migration loudly instead of being merged by a guess.
ALTER TABLE reservation_pms_stays DROP CONSTRAINT reservation_pms_stays_identity_uq;
ALTER TABLE reservation_pms_stays DROP COLUMN pms_source;
ALTER TABLE reservation_pms_stays
    ADD CONSTRAINT reservation_pms_stays_identity_uq UNIQUE (accommodation_id, pms_account_id, pms_room_stay_id, room_id);
