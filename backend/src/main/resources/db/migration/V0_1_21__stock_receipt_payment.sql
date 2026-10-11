-- 0.1.21 how a stock receipt was paid (owner decision 2026-11-02). A receipt with money is either paid on the spot, by one of
-- the five payment methods, or paid later to its supplier. Paid on the spot writes one OUT / SUPPLIER cash book line when the
-- receipt is posted; paid later opens the supplier payable as before. The tick "open a payable" (create_ap) is replaced by
-- payment_mode: its rows become paid later and every other row stays empty. No cash line is written back for old receipts and
-- no old receipt is given a payment it never had. A draft may stay empty until it is posted.
ALTER TABLE inventory_documents
    ADD COLUMN payment_mode text,
    ADD COLUMN pay_method text;
UPDATE inventory_documents SET payment_mode = 'LATER' WHERE create_ap;
ALTER TABLE inventory_documents DROP CONSTRAINT inventory_documents_ap_check;
ALTER TABLE inventory_documents DROP COLUMN create_ap;
ALTER TABLE inventory_documents
    ADD CONSTRAINT inventory_documents_payment_check CHECK (
        payment_mode IS NULL
        OR (type = 'IN' AND total >= 1
            AND ((payment_mode = 'PAID' AND pay_method IS NOT NULL AND due_date IS NULL)
              OR (payment_mode = 'LATER' AND pay_method IS NULL AND supplier_id IS NOT NULL)))),
    ADD CONSTRAINT inventory_documents_payment_empty_check CHECK (payment_mode IS NOT NULL OR (pay_method IS NULL AND due_date IS NULL)),
    ADD CONSTRAINT inventory_documents_pay_method_check CHECK (
        pay_method IS NULL OR pay_method IN ('CASH', 'CARD', 'BANK_TRANSFER', 'EWALLET'));

-- The cash line of a receipt paid on the spot is owned by the receipt: only voiding the receipt reverses it.
ALTER TABLE cash_entries DROP CONSTRAINT cash_entries_ref_check;
ALTER TABLE cash_entries ADD CONSTRAINT cash_entries_ref_check CHECK ((ref_type IS NULL) = (ref_id IS NULL)
    AND (ref_type IS NULL OR ref_type IN ('PAYMENT', 'DEBT_SETTLEMENT', 'SERVICE_ORDER', 'INVENTORY_DOCUMENT', 'TASK', 'CASH_ENTRY_VOID')));

-- Payable reminders. A supplier payable with a due date is announced to the Owner and to everyone who may settle debts the day
-- before it falls due and again once it is overdue. Each column holds the due date whose stage was announced, so every stage is
-- announced once per due date: moving the due date announces the new one, a restart or a second node announces nothing twice.
ALTER TABLE debts
    ADD COLUMN due_soon_reminded_for date,
    ADD COLUMN overdue_reminded_for date;
CREATE INDEX debts_payable_reminder ON debts (due_date)
    WHERE kind = 'AP' AND status IN ('OPEN', 'PARTIAL') AND due_date IS NOT NULL;

-- DEBT_DUE reaches the Owner inbox and the staff inbox. Like a plan reminder it has no task, channel, process or ticket
-- source: the debt travels in params.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_source_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_check CHECK (
    (kind = 'CHANNEL_MESSAGE' AND request_id IS NULL AND channel_id IS NOT NULL AND message_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'PROCESS_BOTTLENECK' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NOT NULL)
    OR (kind IN ('CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING', 'GUEST_QR_READY', 'DEBT_DUE') AND request_id IS NULL AND channel_id IS NULL
        AND message_id IS NULL AND process_id IS NULL)
    OR (kind NOT IN ('CHANNEL_MESSAGE', 'PROCESS_BOTTLENECK', 'CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING', 'GUEST_QR_READY', 'DEBT_DUE')
        AND request_id IS NOT NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
);
ALTER TABLE owner_notifications DROP CONSTRAINT owner_notifications_kind_check;
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_kind_check CHECK (kind IN (
    'PROCESS_BOTTLENECK', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED', 'SUBSCRIPTION_EXPIRING', 'DEBT_DUE'
));
ALTER TABLE owner_notifications DROP CONSTRAINT owner_notifications_source_check;
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_source_check CHECK (
    (kind = 'PROCESS_BOTTLENECK' AND process_id IS NOT NULL AND ticket_id IS NULL)
    OR (kind IN ('SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED') AND ticket_id IS NOT NULL AND process_id IS NULL)
    OR (kind IN ('SUBSCRIPTION_EXPIRING', 'DEBT_DUE') AND process_id IS NULL AND ticket_id IS NULL));
