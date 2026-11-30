-- Tai khoan va khach san cho trang index: doc tu DB sau khi seed, khong doc hash.
-- Cot (tab):
--   HOTEL  | ma | ten | PMS (StayFlow hoac rong = PMS goc StayFlow, con lai = PMS ngoai) | so phong
--   ADMIN/AGENCY/OWNER/STAFF | email | ten | vai tro | khach san (ma) | ma khach san, cach nhau boi dau cach
-- Bo tenant `stayflow-demo-*`: tai khoan App Store review (backend/README.md,
-- "Apple review demo tenant"), nhan vien cua no khong dang nhap duoc.
-- Chi tai khoan dang hoat dong; thu tu on dinh de index khong nhay.
SELECT kind, a, b, c, d, e FROM (
  SELECT 0 AS rank, 'HOTEL' AS kind, h.id AS a, h.name AS b, coalesce(h.pms_profile_id, '') AS c,
         (SELECT count(*) FROM rooms r WHERE r.accommodation_id = h.id)::text AS d, '' AS e
  FROM accommodations h
  WHERE h.deleted_at IS NULL AND h.id NOT LIKE 'stayflow-demo-%'
  UNION ALL
  SELECT 1, 'OWNER', o.email, o.name, '',
         coalesce(string_agg(h.name || ' (' || h.id || ')', ', ' ORDER BY h.name), ''),
         coalesce(string_agg(h.id, ' ' ORDER BY h.name), '')
  FROM accommodation_owner o
  LEFT JOIN accommodations h ON h.owner_id = o.id AND h.deleted_at IS NULL
  WHERE o.is_active AND o.id NOT LIKE 'stayflow-demo-%'
  GROUP BY o.email, o.name
  UNION ALL
  SELECT 2, 'STAFF', s.email, s.name,
         coalesce((SELECT string_agg(t.name, ', ' ORDER BY t.name)
                   FROM authorization_staff_roles r
                   JOIN authorization_role_templates t ON t.code = r.role_code
                   WHERE r.staff_id = s.id AND r.accommodation_id = s.accommodation_id),
                  array_to_string(s.role_codes, ', ')),
         h.name || ' (' || h.id || ')', h.id
  FROM accommodation_staffs s
  JOIN accommodations h ON h.id = s.accommodation_id AND h.deleted_at IS NULL
  WHERE s.is_active AND h.id NOT LIKE 'stayflow-demo-%'
  UNION ALL
  SELECT 3, 'AGENCY', g.email, g.name, '',
         coalesce(string_agg(h.name || ' (' || h.id || ')', ', ' ORDER BY h.name), ''),
         coalesce(string_agg(h.id, ' ' ORDER BY h.name), '')
  FROM agency_accounts g
  LEFT JOIN accommodations h ON h.agency_id = g.id AND h.deleted_at IS NULL
  WHERE g.is_active
  GROUP BY g.email, g.name
  UNION ALL
  SELECT 4, 'ADMIN', a.email, a.name, a.role, '', ''
  FROM admins a WHERE a.is_active
) rows
ORDER BY rank, CASE WHEN kind = 'HOTEL' THEN a ELSE d END, c, a;
