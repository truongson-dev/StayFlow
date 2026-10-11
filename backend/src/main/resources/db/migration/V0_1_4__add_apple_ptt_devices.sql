-- Apple PTT membership remains available while iOS suspends RTC/JS execution.
-- The registration expires with its authoritative staff work shift.
CREATE TABLE communication_ptt_devices (
  accommodation_id text NOT NULL,
  channel_id text NOT NULL,
  staff_id text NOT NULL,
  device_id text NOT NULL,
  channel_uuid text NOT NULL,
  token text NOT NULL,
  expires_at timestamptz NOT NULL,
  is_active boolean NOT NULL,
  wake_receipts jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (staff_id, device_id),
  FOREIGN KEY (channel_id,accommodation_id) REFERENCES communication_channels(id,accommodation_id) ON DELETE CASCADE,
  FOREIGN KEY (staff_id,accommodation_id) REFERENCES accommodation_staffs(id,accommodation_id) ON DELETE RESTRICT,
  CHECK (jsonb_typeof(wake_receipts)='object'),
  CHECK (length(device_id) BETWEEN 1 AND 160),
  CHECK (length(token) BETWEEN 32 AND 512 AND length(token) % 2 = 0 AND token ~ '^[a-fA-F0-9]+$')
);
CREATE INDEX communication_ptt_devices_delivery_idx ON communication_ptt_devices(accommodation_id,channel_id,expires_at) WHERE is_active;

-- Retry-safe public check-in creation. No plaintext browser token or personal data.
CREATE TABLE guest_checkin_submissions (
    accommodation_id text NOT NULL,
    request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
    group_id text NOT NULL,
    secret_key_id text,
    secret_nonce text,
    secret_ciphertext text,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (accommodation_id, request_hash),
    FOREIGN KEY (group_id, accommodation_id) REFERENCES guest_checkin_groups(id, accommodation_id) ON DELETE CASCADE,
    CHECK ((secret_key_id IS NULL AND secret_nonce IS NULL AND secret_ciphertext IS NULL) OR
           (secret_key_id IS NOT NULL AND secret_nonce IS NOT NULL AND secret_ciphertext IS NOT NULL))
);
CREATE INDEX guest_checkin_submissions_expiry ON guest_checkin_submissions(expires_at) WHERE secret_ciphertext IS NOT NULL;
