-- 0.1.17 reception may transfer a balance to receivables. V0_1_2 kept this credit decision with managers and accountants
-- and left memberships alone. The owner moved it to the desk, so the template gains the permission and, deliberately, so
-- does every receptionist at work today: an explicit grant is the only thing that gives a working Staff a new permission.

INSERT INTO authorization_role_template_permissions(role_code, permission_code) VALUES
 ('receptionist', 'billing.folio.transfer_receivable')
ON CONFLICT DO NOTHING;

-- Someone took this permission away from a person once (a revoke, or roles replaced), and that decision stands.
-- A suspended Staff is not widened; whoever holds it already needs no change. Each snapshot is read here, before any write.
CREATE TEMP TABLE transfer_receivable_grants ON COMMIT DROP AS
SELECT access.staff_id,
       access.accommodation_id,
       access.revision + 1 AS revision,
       jsonb_build_object(
           'role_codes',
           (SELECT jsonb_agg(role.role_code ORDER BY role.role_code)
            FROM authorization_staff_roles role WHERE role.staff_id = access.staff_id),
           'permission_codes',
           coalesce((SELECT jsonb_agg(granted.permission_code ORDER BY granted.permission_code)
                     FROM authorization_staff_permissions granted WHERE granted.staff_id = access.staff_id), '[]'::jsonb),
           'delegatable_permission_codes',
           coalesce((SELECT jsonb_agg(delegated.permission_code ORDER BY delegated.permission_code)
                     FROM authorization_staff_delegations delegated WHERE delegated.staff_id = access.staff_id), '[]'::jsonb)
       ) AS before_state
FROM authorization_staff_access access
JOIN accommodation_staffs staff ON staff.id = access.staff_id AND staff.accommodation_id = access.accommodation_id
WHERE staff.is_active
  AND EXISTS (SELECT 1 FROM authorization_staff_roles role
              WHERE role.staff_id = access.staff_id AND role.role_code = 'receptionist')
  AND NOT EXISTS (SELECT 1 FROM authorization_staff_permissions held
                  WHERE held.staff_id = access.staff_id AND held.permission_code = 'billing.folio.transfer_receivable')
  AND NOT EXISTS (SELECT 1 FROM authorization_changes change
                  WHERE change.target_staff_id = access.staff_id
                    AND change.before_state->'permission_codes' ? 'billing.folio.transfer_receivable'
                    AND NOT change.after_state->'permission_codes' ? 'billing.folio.transfer_receivable')
FOR UPDATE OF access;

INSERT INTO authorization_staff_permissions(staff_id, accommodation_id, permission_code)
SELECT staff_id, accommodation_id, 'billing.folio.transfer_receivable' FROM transfer_receivable_grants;

UPDATE authorization_staff_access access
SET revision = granted.revision, updated_at = CURRENT_TIMESTAMP
FROM transfer_receivable_grants granted
WHERE access.staff_id = granted.staff_id;

-- The compatibility array follows, as V0_1_15 keeps it; runtime authority stays in authorization_staff_permissions.
UPDATE accommodation_staffs staff
SET permission_codes = array_append(staff.permission_codes, 'billing.folio.transfer_receivable')
FROM transfer_receivable_grants granted
WHERE staff.id = granted.staff_id
  AND NOT 'billing.folio.transfer_receivable' = ANY(staff.permission_codes);

-- History names a release migration, not a person: nobody chose this grant for this Staff.
INSERT INTO authorization_changes(id, accommodation_id, target_staff_id, actor_type, actor_id, action, before_state,
                                  after_state, revision, occurred_at)
SELECT granted.staff_id || '-v0-1-17-transfer-receivable', granted.accommodation_id, granted.staff_id,
       'SYSTEM', 'migration:V0_1_17', 'GRANT_PERMISSIONS', granted.before_state,
       jsonb_set(granted.before_state, '{permission_codes}',
                 (SELECT jsonb_agg(code ORDER BY code)
                  FROM (SELECT jsonb_array_elements_text(granted.before_state->'permission_codes') AS code
                        UNION ALL SELECT 'billing.folio.transfer_receivable') codes)),
       granted.revision, CURRENT_TIMESTAMP
FROM transfer_receivable_grants granted;
