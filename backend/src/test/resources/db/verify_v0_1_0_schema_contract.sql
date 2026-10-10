-- Run with psql -v ON_ERROR_STOP=1 -f verify_v0_1_0_schema_contract.sql against an isolated
-- PostgreSQL database after the V0_0_0 -> V0_1_0 Flyway chain. All fixtures roll back.
-- 'test-only' values below are arbitrary test data, not published contract enums.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
CREATE FUNCTION pg_temp.assert_true(actual boolean, message text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    IF actual IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', message; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_error(expected_state text, statement text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected_state THEN RETURN; END IF;
        RAISE;
    END;
    RAISE EXCEPTION 'Expected SQLSTATE %, statement succeeded: %', expected_state, statement;
END $$;

SELECT pg_temp.assert_true((SELECT count(*) = 85 FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
    AND table_name <> 'flyway_schema_history'), '85 application tables including native PMS management, PMS sync, Agency, Support, trial requests, guest links, Admin authorization and the Owner and Admin inboxes');
SELECT pg_temp.assert_true((SELECT count(*) = 145 FROM pg_constraint
    WHERE contype = 'f' AND connamespace = current_schema()::regnamespace), '145 real foreign keys');
SELECT pg_temp.assert_true((SELECT count(*) = 10 FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.relnamespace = current_schema()::regnamespace AND i.indisunique AND i.indpred IS NOT NULL),
    'ten partial unique indexes');


INSERT INTO admins (id, name, email, password_hash, role, created_at, updated_at)
VALUES ('verify-user', 'test-only', 'verify-user@example.test', 'test-only', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO accommodation_owner (id, email, password_hash, name, created_at, updated_at)
VALUES ('verify-owner', 'verify-owner@example.test', 'test-only', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO accommodations (id, owner_id, name, code, type, status, created_at, updated_at)
VALUES ('verify-accommodation-a', 'verify-owner', 'test-only', 'verify-a', 'test-only', 'active', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO floors (id, accommodation_id, code, name, created_at, updated_at)
VALUES ('verify-floors-a', 'verify-accommodation-a', 'verify-a', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO room_statuses (id, accommodation_id, code, name, created_at, updated_at)
VALUES ('verify-room_statuses-a', 'verify-accommodation-a', 'READY', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO room_types (id, accommodation_id, code, name, standard_adult, standard_children, max_adult, max_children, created_at, updated_at)
VALUES ('verify-room_types-a', 'verify-accommodation-a', 'verify-a', 'test-only', 1, 1, 1, 1, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO rooms (id, accommodation_id, code, room_type_id, floor_id, room_status_id, created_at, updated_at)
VALUES ('verify-room-a', 'verify-accommodation-a', 'verify-a', 'verify-room_types-a', 'verify-floors-a', 'verify-room_statuses-a', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO accommodation_staffs (id, accommodation_id, email, name, role_codes, permission_codes, created_at, updated_at)
VALUES ('verify-staff-a', 'verify-accommodation-a', 'verify-staff@example.test', 'test-only', ARRAY[]::text[], ARRAY[]::text[], '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO accommodations (id, owner_id, name, code, type, status, created_at, updated_at)
VALUES ('verify-accommodation-b', 'verify-owner', 'test-only', 'verify-b', 'test-only', 'active', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO floors (id, accommodation_id, code, name, created_at, updated_at)
VALUES ('verify-floors-b', 'verify-accommodation-b', 'verify-b', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO room_statuses (id, accommodation_id, code, name, created_at, updated_at)
VALUES ('verify-room_statuses-b', 'verify-accommodation-b', 'READY', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO room_types (id, accommodation_id, code, name, standard_adult, standard_children, max_adult, max_children, created_at, updated_at)
VALUES ('verify-room_types-b', 'verify-accommodation-b', 'verify-b', 'test-only', 1, 1, 1, 1, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO rooms (id, accommodation_id, code, room_type_id, floor_id, room_status_id, created_at, updated_at)
VALUES ('verify-room-b', 'verify-accommodation-b', 'verify-b', 'verify-room_types-b', 'verify-floors-b', 'verify-room_statuses-b', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO accommodation_staffs (id, accommodation_id, email, name, role_codes, permission_codes, created_at, updated_at)
VALUES ('verify-staff-b', 'verify-accommodation-b', 'verify-staff-b@example.test', 'test-only', ARRAY[]::text[], ARRAY[]::text[], '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO reservations (id, room_id, accommodation_id, code, expires_at)
VALUES ('verify-reservation', 'verify-room-a', 'verify-accommodation-a', 'VERIFY01', '2026-09-06Z');

INSERT INTO staff_work_shifts (id, accommodation_id, staff_id, started_at, expected_end_at, created_at, updated_at)
VALUES ('verify-shift', 'verify-accommodation-a', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T08:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO requests (id, accommodation_id, room_id, reservation_id, category, content, status, origin, created_at, updated_at)
VALUES ('verify-request', 'verify-accommodation-a', 'verify-room-a', 'verify-reservation', 'test-only', 'test-only', 'test-only', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO communication_channels (id, accommodation_id, request_id, name, created_at, updated_at)
VALUES ('verify-channel', 'verify-accommodation-a', 'verify-request', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO communication_messages (id, accommodation_id, channel_id, sender_staff_id, body, client_message_id, created_at, updated_at)
VALUES ('verify-message', 'verify-accommodation-a', 'verify-channel', 'verify-staff-a', 'test body', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO communication_message_attachments (id, message_id, media_type, size_bytes, storage_key, created_at)
VALUES ('verify-message-attachment', 'verify-message', 'test-only', 1, 'test-only', '2026-09-05T00:00:00Z');

INSERT INTO voice_sessions (id, accommodation_id, channel_id, staff_id, joined_at, last_seen_at)
VALUES ('verify-voice', 'verify-accommodation-a', 'verify-channel', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO bpmn_processes (id, version, bpmn_file, name, created_at, updated_at)
VALUES ('verify-process', 1, '<definitions/>', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO requests (id, accommodation_id, room_id, reservation_id, category, content, status, origin, process_id, process_version, case_id, created_at, updated_at)
VALUES ('verify-request-case', 'verify-accommodation-a', 'verify-room-a', 'verify-reservation', 'test-only', 'test-only', 'test-only', 'manual', 'verify-process', 1, 'verify-case', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO diflow_outbox (event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id, sequence, element_id, element_instance_id, lifecycle, incoming_flow_ids, occurred_at, next_attempt_at, created_at, updated_at)
VALUES ('verify-outbox', 'test-only', 'verify-accommodation-a', 'test-only', 'verify-process', 1, 'verify-case', 1, 'test-only', 'test-only', 'SCHEDULE', ARRAY['test-only'], '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO auth_refresh_sessions (id, subject_type, subject_id, accommodation_id, refresh_jti, token_hash, issued_at, expires_at, created_at, updated_at)
VALUES ('verify-session', 'test-only', 'verify-staff-a', 'verify-accommodation-a', 'verify-jti', 'test-only', '2026-09-05T00:00:00Z', '2026-09-06Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

INSERT INTO auth_challenges (id, subject_type, subject_id, accommodation_id, purpose, secret_hash, expires_at, resend_available_at, created_at, updated_at)
VALUES ('verify-challenge', 'test-only', 'verify-staff-a', 'verify-accommodation-a', 'test-only', 'test-only', '2026-09-06Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');



-- Room statuses accept exactly the four operational codes, including direct SQL writes.
UPDATE room_statuses SET code = 'OCCUPIED' WHERE id = 'verify-room_statuses-a';
UPDATE room_statuses SET code = 'DIRTY' WHERE id = 'verify-room_statuses-a';
UPDATE room_statuses SET code = 'MAINTENANCE' WHERE id = 'verify-room_statuses-a';
UPDATE room_statuses SET code = 'READY' WHERE id = 'verify-room_statuses-a';
SELECT pg_temp.expect_error('23514', $case$UPDATE room_statuses SET code = 'CLEANING' WHERE id = 'verify-room_statuses-a'$case$);
SELECT pg_temp.expect_error('23514', $case$UPDATE room_statuses SET code = 'ready' WHERE id = 'verify-room_statuses-a'$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO room_statuses (id, accommodation_id, code, name, created_at, updated_at)
VALUES ('invalid-status', 'verify-accommodation-a', 'UNKNOWN', 'Invalid', now(), now())$case$);

-- Reject invalid ownership, lifecycle tuples and duplicate active rows.

SELECT pg_temp.expect_error('23503', $case$UPDATE rooms SET floor_id = 'verify-floors-b' WHERE id = 'verify-room-a'$case$);

SELECT pg_temp.expect_error('23503', $case$UPDATE requests SET room_id = 'verify-room-b' WHERE id = 'verify-request'$case$);

SELECT pg_temp.expect_error('23503', $case$UPDATE communication_messages SET sender_staff_id = 'verify-staff-b' WHERE id = 'verify-message'$case$);

SELECT pg_temp.expect_error('23503', $case$DELETE FROM accommodation_owner WHERE id = 'verify-owner'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE requests SET room_id = NULL WHERE id = 'verify-request'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE communication_messages SET sender_reservation_id = 'verify-reservation' WHERE id = 'verify-message'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE communication_message_attachments SET size_bytes = 0 WHERE id = 'verify-message-attachment'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE staff_work_shifts SET expected_end_at = started_at WHERE id = 'verify-shift'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE voice_sessions SET left_at = joined_at - INTERVAL '1 second' WHERE id = 'verify-voice'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE auth_refresh_sessions SET expires_at = issued_at WHERE id = 'verify-session'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE auth_refresh_sessions SET revoked_at = issued_at - INTERVAL '1 second' WHERE id = 'verify-session'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE auth_challenges SET attempt_count = -1 WHERE id = 'verify-challenge'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE auth_challenges SET expires_at = created_at WHERE id = 'verify-challenge'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE auth_challenges SET resend_available_at = created_at - INTERVAL '1 second' WHERE id = 'verify-challenge'$case$);

SELECT pg_temp.expect_error('23503', $case$UPDATE diflow_outbox SET accommodation_id = 'missing-accommodation' WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23503', $case$UPDATE diflow_outbox SET process_version = 2 WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23503', $case$UPDATE requests SET process_version = 2 WHERE id = 'verify-request-case'$case$);

SELECT pg_temp.expect_error('23503', $case$DELETE FROM bpmn_processes WHERE id = 'verify-process'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE bpmn_processes SET version = 0 WHERE id = 'verify-process'$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO bpmn_processes (id, version, bpmn_file, name, created_at, updated_at)
VALUES ('verify-process', 2, '<definitions/>', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE requests SET case_id = NULL WHERE id = 'verify-request-case'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE requests SET origin = 'test-only' WHERE id = 'verify-request-case'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE requests SET process_id = 'verify-process', process_version = 1, case_id = 'verify-other-case' WHERE id = 'verify-request'$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO requests (id, accommodation_id, room_id, reservation_id, category, content, status, origin, process_id, process_version, case_id, created_at, updated_at)
VALUES ('verify-request-case-duplicate', 'verify-accommodation-a', 'verify-room-a', 'verify-reservation', 'test-only', 'test-only', 'test-only', 'manual', 'verify-process', 1, 'verify-case', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET sequence = 0 WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET lifecycle = 'schedule' WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET lifecycle = 'ASSIGN' WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET incoming_flow_ids = array_fill('test-only'::text, ARRAY[65]) WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET attributes = '[]'::jsonb WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET attempt_count = -1 WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET sent_at = created_at, failed_at = created_at WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET sent_at = created_at - INTERVAL '1 second' WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23514', $case$UPDATE diflow_outbox SET failed_at = created_at - INTERVAL '1 second' WHERE event_id = 'verify-outbox'$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO staff_work_shifts (id, accommodation_id, staff_id, started_at, expected_end_at, created_at, updated_at)
VALUES ('verify-shift-duplicate', 'verify-accommodation-a', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T08:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO voice_sessions (id, accommodation_id, channel_id, staff_id, joined_at, last_seen_at)
VALUES ('verify-voice-duplicate', 'verify-accommodation-a', 'verify-channel', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO diflow_outbox (event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id, sequence, element_id, element_instance_id, lifecycle, occurred_at, next_attempt_at, created_at, updated_at)
VALUES ('verify-outbox', 'test-only', 'verify-accommodation-a', 'test-only', 'verify-process', 1, 'verify-case', 2, 'test-only', 'test-only', 'START', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO diflow_outbox (event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id, sequence, element_id, element_instance_id, lifecycle, occurred_at, next_attempt_at, created_at, updated_at)
VALUES ('verify-outbox-duplicate-sequence', 'test-only', 'verify-accommodation-a', 'test-only', 'verify-process', 1, 'verify-case', 1, 'test-only', 'test-only', 'START', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

SELECT pg_temp.expect_error('23505', $case$INSERT INTO accommodation_staffs (id, accommodation_id, email, name, role_codes, permission_codes, created_at, updated_at)
VALUES ('verify-staff-duplicate', 'verify-accommodation-a', 'verify-staff@example.test', 'test-only', ARRAY[]::text[], ARRAY[]::text[], '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

-- Canonical Staff email is unique across accommodations, including inactive accounts.
SELECT pg_temp.expect_error('23505', $case$INSERT INTO accommodation_staffs (id, accommodation_id, email, name, is_active, created_at, updated_at)
VALUES ('verify-staff-global-duplicate', 'verify-accommodation-b', ' VERIFY-STAFF@EXAMPLE.TEST ', 'test-only', false, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);


-- Preserve history while allowing a new active shift/session.
UPDATE staff_work_shifts SET ended_at = expected_end_at WHERE id = 'verify-shift';


INSERT INTO staff_work_shifts (id, accommodation_id, staff_id, started_at, expected_end_at, created_at, updated_at)
VALUES ('verify-shift-next', 'verify-accommodation-a', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T08:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');

UPDATE voice_sessions SET left_at = joined_at WHERE id = 'verify-voice';

INSERT INTO voice_sessions (id, accommodation_id, channel_id, staff_id, joined_at, last_seen_at)
VALUES ('verify-voice-next', 'verify-accommodation-a', 'verify-channel', 'verify-staff-a', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');



-- Documented defaults and deliberate logical references.
SELECT pg_temp.assert_true((SELECT is_active FROM accommodation_staffs WHERE id = 'verify-staff-a'), 'staff active default');
SELECT pg_temp.assert_true((SELECT attempt_count = 0 FROM auth_challenges WHERE id = 'verify-challenge'), 'challenge attempt default');
UPDATE auth_refresh_sessions SET replaced_by_jti = 'logical-reference-only' WHERE id = 'verify-session';
SELECT pg_temp.assert_true((SELECT attempt_count = 0 AND attributes = '{}'::jsonb FROM diflow_outbox WHERE event_id = 'verify-outbox'), 'outbox delivery and attributes defaults');
UPDATE diflow_outbox SET actor_id = 'logical-reference-only', sent_at = created_at WHERE event_id = 'verify-outbox';
INSERT INTO diflow_outbox (event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id, sequence, element_id, element_instance_id, lifecycle, occurred_at, next_attempt_at, created_at, updated_at)
VALUES ('verify-outbox-next', 'test-only', 'verify-accommodation-a', 'test-only', 'verify-process', 1, 'verify-case', 2, 'test-only', 'test-only', 'ASSIGN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.assert_true((SELECT incoming_flow_ids = '{}'::text[] FROM diflow_outbox WHERE event_id = 'verify-outbox-next'), 'outbox incoming flows default');
INSERT INTO bpmn_processes (id, version, bpmn_file, name, is_active, created_at, updated_at)
VALUES ('verify-process', 2, '<definitions/>', 'test-only', false, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM bpmn_processes WHERE id = 'Process_GuestServiceRequest' AND version = 1 AND is_active
    AND xpath_exists('//bpmn:process[@id="Process_GuestServiceRequest"]', bpmn_file, ARRAY[ARRAY['bpmn', 'http://www.omg.org/spec/BPMN/20100524/MODEL']])), 'guest service request BPMN seeded');
SELECT pg_temp.assert_true((SELECT reloptions @> ARRAY['autovacuum_vacuum_scale_factor=0.01', 'autovacuum_analyze_scale_factor=0.01'] FROM pg_class WHERE oid = 'diflow_outbox'::regclass), 'outbox aggressive autovacuum');

-- A Support ticket belongs to a hotel or to its sending Agency, never both, and Agency tickets stay with Admin.
INSERT INTO agency_accounts (id, name, email, password_hash, created_at, updated_at)
VALUES ('verify-agency', 'test-only', 'verify-agency@example.test', 'test-only', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
INSERT INTO support_tickets (id, code, accommodation_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-hotel-ticket', 'VERIFY-HOTEL', 'verify-accommodation-a', 'OWNER', 'verify-owner', 'USAGE', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
INSERT INTO support_tickets (id, code, agency_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-agency-ticket', 'VERIFY-AGENCY', 'verify-agency', 'AGENCY', 'verify-agency', 'SUGGESTION', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23514', $case$INSERT INTO support_tickets (id, code, accommodation_id, agency_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-both', 'VERIFY-BOTH', 'verify-accommodation-a', 'verify-agency', 'AGENCY', 'verify-agency', 'BUG', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO support_tickets (id, code, agency_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-agency-handler', 'VERIFY-AGENCY-HANDLER', 'verify-agency', 'AGENCY', 'verify-agency', 'BUG', 'test-only', 'OPEN', 'AGENCY', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO support_tickets (id, code, agency_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-agency-category', 'VERIFY-AGENCY-CATEGORY', 'verify-agency', 'AGENCY', 'verify-agency', 'USAGE', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO support_tickets (id, code, accommodation_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-hotel-category', 'VERIFY-HOTEL-CATEGORY', 'verify-accommodation-a', 'OWNER', 'verify-owner', 'SUGGESTION', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO support_tickets (id, code, agency_id, sender_type, sender_id, category, content, status, handling_party, created_at, updated_at)
VALUES ('verify-agency-other', 'VERIFY-AGENCY-OTHER', 'verify-agency', 'AGENCY', 'another-agency', 'BUG', 'test-only', 'OPEN', 'ADMIN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

-- The Admin inbox holds one row per event and Admin, only for known kinds and flat params.
INSERT INTO admin_notifications (id, admin_id, event_id, kind, title, body, ticket_id, params, created_at)
VALUES ('verify-admin-notification', 'verify-user', 'verify-event', 'SUPPORT_TICKET_OPENED', 'test-only', 'test-only', 'verify-agency-ticket', '{"agencyName":"test-only"}', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23505', $case$INSERT INTO admin_notifications (id, admin_id, event_id, kind, title, body, ticket_id, created_at)
VALUES ('verify-admin-notification-duplicate', 'verify-user', 'verify-event', 'SUPPORT_TICKET_OPENED', 'test-only', 'test-only', 'verify-agency-ticket', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO admin_notifications (id, admin_id, event_id, kind, title, body, ticket_id, created_at)
VALUES ('verify-admin-notification-kind', 'verify-user', 'verify-event-kind', 'TASK_ASSIGNED', 'test-only', 'test-only', 'verify-agency-ticket', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO admin_notifications (id, admin_id, event_id, kind, title, body, ticket_id, params, created_at)
VALUES ('verify-admin-notification-params', 'verify-user', 'verify-event-params', 'SUPPORT_TICKET_OPENED', 'test-only', 'test-only', 'verify-agency-ticket', '[]', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23503', $case$DELETE FROM support_tickets WHERE id = 'verify-agency-ticket'$case$);

-- Native PMS management: accommodation defaults, the StayFlow profile and the role catalog.
SELECT pg_temp.assert_true((SELECT time_zone = 'Asia/Ho_Chi_Minh' AND pms_profile_id IS NULL FROM accommodations WHERE id = 'verify-accommodation-a'),
    'accommodation defaults to the Vietnam time zone and no PMS profile');
SELECT pg_temp.assert_true((SELECT definition ->> 'kind' = 'native' FROM pms_profiles WHERE id = 'StayFlow'), 'native StayFlow profile seeded');
SELECT pg_temp.assert_true((SELECT count(*) = 110 FROM authorization_permissions), '110 permissions including 55 PMS management permissions');
SELECT pg_temp.assert_true((SELECT count(*) = 106 FROM authorization_role_template_permissions WHERE role_code = 'manager')
    AND NOT EXISTS (SELECT 1 FROM authorization_permissions p WHERE p.is_active AND p.staff_assignable
        AND NOT EXISTS (SELECT 1 FROM authorization_role_template_permissions t WHERE t.role_code = 'manager' AND t.permission_code = p.code)),
    'manager template holds every assignable permission');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM authorization_role_template_permissions
    WHERE role_code = 'housekeeper' AND permission_code SIMILAR TO '(billing|finance|guest|einvoice|pricing)\.%'),
    'housekeeper reads no money or guest data');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM authorization_role_template_permissions
    WHERE role_code = 'storekeeper' AND permission_code SIMILAR TO '(billing|guest|booking|einvoice)\.%'),
    'storekeeper reads no guest, booking or invoice data');
UPDATE accommodations SET pms_profile_id = 'StayFlow' WHERE id = 'verify-accommodation-a';
SELECT pg_temp.expect_error('23503', $case$UPDATE accommodations SET pms_profile_id = 'missing-profile' WHERE id = 'verify-accommodation-b'$case$);

-- A booking, its rooms and folio stay inside one accommodation; money and states obey their contracts.
INSERT INTO guests (id, accommodation_id, code, phone_hash, source, created_at, updated_at)
VALUES ('verify-guest', 'verify-accommodation-a', 'G0001', repeat('a',64), 'DIRECT', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23505', $case$INSERT INTO guests (id, accommodation_id, code, phone_hash, source, created_at, updated_at)
VALUES ('verify-guest-phone', 'verify-accommodation-a', 'G0002', repeat('a',64), 'DIRECT', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
INSERT INTO bookings (id, accommodation_id, code, booker_guest_id, source, status, check_in_at, check_out_at, created_by_actor_type, created_by_actor_id, created_at, updated_at)
VALUES ('verify-booking', 'verify-accommodation-a', 'BK0001', 'verify-guest', 'DIRECT', 'CONFIRMED', '2026-09-06T07:00:00Z', '2026-09-07T05:00:00Z', 'OWNER', 'verify-owner', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23514', $case$INSERT INTO bookings (id, accommodation_id, code, booker_guest_id, source, status, check_in_at, check_out_at, created_by_actor_type, created_by_actor_id, created_at, updated_at)
VALUES ('verify-booking-hold', 'verify-accommodation-a', 'BK0002', 'verify-guest', 'DIRECT', 'HOLD', '2026-09-06T07:00:00Z', '2026-09-07T05:00:00Z', 'OWNER', 'verify-owner', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23503', $case$INSERT INTO reservations (id, accommodation_id, booking_id, room_type_id, rate_plan, base_amount, room_total, status, expires_at, created_at, updated_at)
VALUES ('verify-booking-room-cross', 'verify-accommodation-a', 'verify-booking', 'verify-room_types-b', 'DAY', 500000, 500000, 'PENDING', '2026-09-07T05:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO reservations (id, accommodation_id, booking_id, room_type_id, rate_plan, base_amount, room_total, status, expires_at, created_at, updated_at)
VALUES ('verify-booking-room-stay', 'verify-accommodation-a', 'verify-booking', 'verify-room_types-a', 'DAY', 500000, 500000, 'IN_HOUSE', '2026-09-07T05:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
-- Unified guest assignment must match BOTH booking and tenant, even when both bookings share a hotel.
INSERT INTO bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at)
SELECT 'verify-booking-other',accommodation_id,'BK0003',booker_guest_id,source,status,check_in_at,check_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at
FROM bookings WHERE id='verify-booking';
INSERT INTO reservations(id,accommodation_id,booking_id,status,starts_at,expires_at)
VALUES ('verify-pending','verify-accommodation-a','verify-booking','PENDING','2026-09-06T07:00:00Z','2026-09-07T05:00:00Z');
INSERT INTO guest_common(id,accommodation_id,booking_id,reservation_id,role,age_group,created_at,updated_at)
VALUES ('verify-person','verify-accommodation-a','verify-booking','verify-pending','MEMBER','ADULT',now(),now());
SELECT pg_temp.expect_error('23503', $case$UPDATE guest_common SET booking_id='verify-booking-other' WHERE id='verify-person'$case$);
SELECT pg_temp.expect_error('23514', $case$UPDATE guest_common SET booking_id=NULL WHERE id='verify-person'$case$);
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema()
    AND table_name IN ('booking_rooms','booking_occupants','guest_identities','guest_checkin_group_links','reservation_guest_links')), 'legacy join tables removed');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
    AND table_name='guests' AND column_name IN ('full_name','phone','email','note')), 'guest profile table contains no contact plaintext');

INSERT INTO folios (id, accommodation_id, booking_id, status, created_at, updated_at)
VALUES ('verify-folio', 'verify-accommodation-a', 'verify-booking', 'OPEN', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23514', $case$INSERT INTO folio_charges (id, accommodation_id, folio_id, type, description, quantity, unit_amount, amount, created_at, updated_at)
VALUES ('verify-discount-positive', 'verify-accommodation-a', 'verify-folio', 'DISCOUNT', 'test-only', 1, 1000, 1000, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO folio_charges (id, accommodation_id, folio_id, type, description, quantity, unit_amount, amount, created_at, updated_at)
VALUES ('verify-room-negative', 'verify-accommodation-a', 'verify-folio', 'ROOM', 'test-only', 1, -1000, -1000, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);

-- One open cash shift per accommodation; a closed shift records its variance.
INSERT INTO cash_shifts (id, accommodation_id, business_date, sequence, mode_at_open, status, opening_cash, opened_by_actor_type, opened_by_actor_id, opened_at, created_at, updated_at)
VALUES ('verify-shift', 'verify-accommodation-a', '2026-09-05', 1, 'DAILY', 'OPEN', 0, 'OWNER', 'verify-owner', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23505', $case$INSERT INTO cash_shifts (id, accommodation_id, business_date, sequence, mode_at_open, status, opening_cash, opened_by_actor_type, opened_by_actor_id, opened_at, created_at, updated_at)
VALUES ('verify-shift-2', 'verify-accommodation-a', '2026-09-05', 2, 'DAILY', 'OPEN', 0, 'OWNER', 'verify-owner', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$UPDATE cash_shifts SET status = 'CLOSED', closed_at = '2026-09-05T10:00:00Z', close_method = 'MANUAL',
    expected_cash = 100, counted_cash = 90, variance = 0 WHERE id = 'verify-shift'$case$);

-- Stock never goes negative and each movement explains its delta.
INSERT INTO catalog_items (id, accommodation_id, code, name, type, item_group, unit, price, created_at, updated_at)
VALUES ('verify-item', 'verify-accommodation-a', 'WATER', 'Water', 'GOODS', 'MINIBAR', 'bottle', 10000, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23514', $case$UPDATE catalog_items SET stock = -1 WHERE id = 'verify-item'$case$);
SELECT pg_temp.expect_error('23514', $case$INSERT INTO inventory_movements (id, accommodation_id, item_id, source, source_id, qty_delta, stock_before, stock_after, created_at)
VALUES ('verify-movement', 'verify-accommodation-a', 'verify-item', 'DOCUMENT', 'doc', -2, 1, -1, '2026-09-05T00:00:00Z');$case$);

-- An e-invoice total equals base plus VAT, and a booking keeps at most one active invoice.
INSERT INTO einvoices (id, accommodation_id, code, booking_id, issue_mode, status, buyer_name, serial, base_amount, vat_percent, vat_amount, total, created_at, updated_at)
VALUES ('verify-einvoice', 'verify-accommodation-a', 'EIV26-0001', 'verify-booking', 'MANUAL_DRAFT', 'DRAFT', 'Test Guest', '1C26TYY', 1000000, 8, 80000, 1080000, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');
SELECT pg_temp.expect_error('23505', $case$INSERT INTO einvoices (id, accommodation_id, code, booking_id, issue_mode, status, buyer_name, serial, base_amount, vat_percent, vat_amount, total, created_at, updated_at)
VALUES ('verify-einvoice-2', 'verify-accommodation-a', 'EIV26-0002', 'verify-booking', 'MANUAL_DRAFT', 'DRAFT', 'Test Guest', '1C26TYY', 1000000, 8, 80000, 1080000, '2026-09-05T00:00:00Z', '2026-09-05T00:00:00Z');$case$);
SELECT pg_temp.expect_error('23514', $case$UPDATE einvoices SET total = 1 WHERE id = 'verify-einvoice'$case$);

-- Cascades delete dependent communication rows.
DELETE FROM requests WHERE id = 'verify-request';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM communication_channels WHERE id = 'verify-channel'), 'request/channel cascade');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM communication_messages WHERE id = 'verify-message'), 'channel/message cascade');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM communication_message_attachments WHERE id = 'verify-message-attachment'), 'message/attachment cascade');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM voice_sessions WHERE id LIKE 'verify-voice%'), 'channel/voice cascade');
ROLLBACK;
