-- Expand the Agency inbox kinds; all previously accepted notifications remain valid.
ALTER TABLE agency_notifications DROP CONSTRAINT agency_notifications_kind_check;
ALTER TABLE agency_notifications ADD CONSTRAINT agency_notifications_kind_check CHECK (kind IN (
    'SUPPORT_TICKET_OPENED', 'SUPPORT_TICKET_TRANSFERRED', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED',
    'TRIAL_REQUEST_SUBMITTED', 'TRIAL_REQUEST_RELEASED', 'AGENCY_CLIENTS_TRANSFERRED', 'SUBSCRIPTION_EXPIRING',
    'SUBSCRIPTION_REQUEST_SUBMITTED'
)) NOT VALID;
ALTER TABLE agency_notifications VALIDATE CONSTRAINT agency_notifications_kind_check;
