-- 0.1.18 a booking that closes owing money moves the balance to a receivable by itself. A desk cancel still records the
-- person; the no-show and hold-expiry jobs have nobody to record, so a payment can now be authored by the system.
ALTER TABLE payments DROP CONSTRAINT payments_actor_check;
ALTER TABLE payments ADD CONSTRAINT payments_actor_check CHECK (received_by_actor_type IN ('OWNER','STAFF','SYSTEM'));

-- Such a debt copies the guest's phone and email from a profile that purges on schedule. It holds them only until the
-- debt finishes; a contact typed for a company stays, so the desk can reuse it.
ALTER TABLE debts ADD COLUMN personal_contact boolean NOT NULL DEFAULT false;
