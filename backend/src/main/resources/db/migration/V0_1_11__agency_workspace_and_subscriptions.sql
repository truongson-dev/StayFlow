-- Agency organization foundation. Published V0_1_10 is immutable.
-- Personal login IDs are preserved. Legacy one-person Agencies receive an organization
-- with the same ID, so a later explicit scope migration does not rewrite actor history.

-- Independent read-only AI assistant. Private text is application-encrypted; no raw prompts in metadata.
INSERT INTO authorization_permissions(code,domain_code,name,description,staff_assignable,is_active,created_at,updated_at)
VALUES ('chatbot.chat.use','chatbot','Sử dụng trợ lý AI','Tra cứu theo quyền hiện tại trong một cơ sở',false,true,now(),now());

CREATE TABLE chatbot_conversations (
 id text PRIMARY KEY, accommodation_id text NOT NULL REFERENCES accommodations(id),
 owner_type text NOT NULL CHECK(owner_type IN ('OWNER','STAFF')), owner_id text NOT NULL,
 title_sealed bytea, safe_summary_sealed bytea, summary_through_seq bigint NOT NULL DEFAULT 0 CHECK(summary_through_seq >= 0),
 last_seq bigint NOT NULL DEFAULT 0 CHECK(last_seq >= summary_through_seq), revision bigint NOT NULL DEFAULT 0 CHECK(revision >= 0),
 masking_version integer NOT NULL DEFAULT 1 CHECK(masking_version > 0), summary_policy_version integer NOT NULL DEFAULT 1,
 summary_permission_keys text[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 UNIQUE(id,accommodation_id)
);
CREATE INDEX chatbot_conversations_owner ON chatbot_conversations(accommodation_id,owner_type,owner_id,updated_at DESC) WHERE deleted_at IS NULL;
CREATE TABLE chatbot_requests (
 id text PRIMARY KEY, accommodation_id text NOT NULL REFERENCES accommodations(id), actor_type text NOT NULL CHECK(actor_type IN ('OWNER','STAFF')), actor_id text NOT NULL,
 client_request_id text NOT NULL, conversation_id text, request_hmac bytea NOT NULL,
 state text NOT NULL CHECK(state IN ('PROCESSING','COMPLETED','FAILED')),
 lease_token text NOT NULL, lease_until timestamptz NOT NULL, response_message_id text,
 created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 UNIQUE(accommodation_id,actor_type,actor_id,client_request_id), UNIQUE(id,accommodation_id),
 FOREIGN KEY(conversation_id,accommodation_id) REFERENCES chatbot_conversations(id,accommodation_id),
 CHECK ((state='COMPLETED') = (response_message_id IS NOT NULL))
);
CREATE INDEX chatbot_requests_active ON chatbot_requests(conversation_id,lease_until) WHERE state='PROCESSING';
CREATE TABLE chatbot_messages (
 id text PRIMARY KEY, accommodation_id text NOT NULL, conversation_id text NOT NULL, request_id text NOT NULL,
 seq bigint NOT NULL CHECK(seq > 0), role text NOT NULL CHECK(role IN ('USER','ASSISTANT')),
 outcome text NOT NULL CHECK(outcome IN ('SUCCESS','CLARIFY','REJECT')),
 content_sealed bytea NOT NULL, safe_content_sealed bytea NOT NULL,
 masking_version integer NOT NULL DEFAULT 1, context_eligible boolean NOT NULL DEFAULT true,
 context_permission_keys text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(conversation_id,seq), UNIQUE(request_id,role), UNIQUE(id,accommodation_id),
 FOREIGN KEY(conversation_id,accommodation_id) REFERENCES chatbot_conversations(id,accommodation_id),
 FOREIGN KEY(request_id,accommodation_id) REFERENCES chatbot_requests(id,accommodation_id)
);
ALTER TABLE chatbot_requests ADD CONSTRAINT chatbot_request_response_fk FOREIGN KEY(response_message_id,accommodation_id) REFERENCES chatbot_messages(id,accommodation_id);
CREATE TABLE chatbot_private_bindings (
 id text PRIMARY KEY, accommodation_id text NOT NULL, conversation_id text NOT NULL, alias text NOT NULL,
 binding_type text NOT NULL DEFAULT 'PRIVATE_VALUE', entity_type text, entity_id_sealed bytea, display_value_sealed bytea NOT NULL,
 permission_code text, key_version integer NOT NULL DEFAULT 1, masking_version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days',
 UNIQUE(conversation_id,alias), FOREIGN KEY(conversation_id,accommodation_id) REFERENCES chatbot_conversations(id,accommodation_id)
);
CREATE TABLE chatbot_references (
 action_id text PRIMARY KEY, accommodation_id text NOT NULL, message_id text NOT NULL, source_key text NOT NULL,
 action_type text NOT NULL DEFAULT 'OPEN', target_type text NOT NULL, target_id_sealed bytea NOT NULL, label_sealed bytea NOT NULL,
 permission_code text NOT NULL, as_of timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days',
 UNIQUE(message_id,source_key), FOREIGN KEY(message_id,accommodation_id) REFERENCES chatbot_messages(id,accommodation_id)
);
CREATE TABLE chatbot_token_calls (
 id text PRIMARY KEY, accommodation_id text NOT NULL, actor_type text NOT NULL, actor_id text NOT NULL, request_id text NOT NULL,
 phase text NOT NULL CHECK(phase IN ('CLASSIFIER','COMPACT','AGENT')), provider text NOT NULL, model text NOT NULL,
 reserved_tokens bigint NOT NULL CHECK(reserved_tokens > 0), input_tokens bigint CHECK(input_tokens >= 0), output_tokens bigint CHECK(output_tokens >= 0),
 state text NOT NULL CHECK(state IN ('RESERVED','RECORDED','RELEASED','RECONCILE')),
 created_at timestamptz NOT NULL DEFAULT now(), finalized_at timestamptz,
 FOREIGN KEY(request_id,accommodation_id) REFERENCES chatbot_requests(id,accommodation_id),
 CHECK ((state='RECORDED') = (input_tokens IS NOT NULL AND output_tokens IS NOT NULL))
);
CREATE INDEX chatbot_token_calls_account_month ON chatbot_token_calls(actor_type,actor_id,created_at);

CREATE TABLE agency_organizations (
    id text PRIMARY KEY,
    name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 200),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL CHECK (updated_at >= created_at)
);
CREATE TABLE agency_memberships (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES agency_organizations(id) ON DELETE RESTRICT,
    account_id text NOT NULL REFERENCES agency_accounts(id) ON DELETE RESTRICT,
    is_administrator boolean NOT NULL DEFAULT false,
    joined_at timestamptz NOT NULL,
    ended_at timestamptz,
    UNIQUE (id, organization_id),
    CHECK (ended_at IS NULL OR ended_at >= joined_at)
);
-- This arbitrates simultaneous invitation acceptance across different organizations.
CREATE UNIQUE INDEX agency_memberships_one_current ON agency_memberships(account_id) WHERE ended_at IS NULL;
CREATE INDEX agency_memberships_roster ON agency_memberships(organization_id, joined_at, id) WHERE ended_at IS NULL;
INSERT INTO agency_organizations(id,name,is_active,created_at,updated_at)
SELECT id,name,is_active,created_at,updated_at FROM agency_accounts;
INSERT INTO agency_memberships(id,organization_id,account_id,is_administrator,joined_at)
SELECT 'legacy:' || id,id,id,true,created_at FROM agency_accounts;

CREATE TABLE agency_invitations (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES agency_organizations(id) ON DELETE RESTRICT,
    email text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
    token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    invited_by_membership_id text NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    status text NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REVOKED')),
    accepted_by_account_id text REFERENCES agency_accounts(id) ON DELETE RESTRICT,
    FOREIGN KEY (invited_by_membership_id,organization_id) REFERENCES agency_memberships(id,organization_id) ON DELETE RESTRICT,
    CHECK ((status = 'ACCEPTED') = (accepted_by_account_id IS NOT NULL))
);
CREATE UNIQUE INDEX agency_invitations_pending_recipient ON agency_invitations(organization_id,email) WHERE status='PENDING';
-- Expired PENDING invitations must be revoked in the same transaction before replacement.
CREATE INDEX agency_invitations_expiry ON agency_invitations(expires_at) WHERE status='PENDING';

CREATE TABLE agency_client_assignments (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES agency_organizations(id) ON DELETE RESTRICT,
    membership_id text NOT NULL,
    accommodation_id text REFERENCES accommodations(id) ON DELETE RESTRICT,
    trial_request_id text REFERENCES support_trial_requests(id) ON DELETE RESTRICT,
    responsibility text NOT NULL CHECK (responsibility IN ('CONSULTING','CUSTOMER_CARE')),
    assigned_by_membership_id text NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz CHECK (ends_at >= starts_at),
    FOREIGN KEY (membership_id,organization_id) REFERENCES agency_memberships(id,organization_id) ON DELETE RESTRICT,
    FOREIGN KEY (assigned_by_membership_id,organization_id) REFERENCES agency_memberships(id,organization_id) ON DELETE RESTRICT,
    CHECK (num_nonnulls(accommodation_id,trial_request_id)=1)
);
CREATE UNIQUE INDEX agency_assignments_current_hotel ON agency_client_assignments(accommodation_id,responsibility)
    WHERE ends_at IS NULL AND accommodation_id IS NOT NULL;
CREATE UNIQUE INDEX agency_assignments_current_trial ON agency_client_assignments(trial_request_id,responsibility)
    WHERE ends_at IS NULL AND trial_request_id IS NOT NULL;
CREATE INDEX agency_assignments_member ON agency_client_assignments(membership_id) WHERE ends_at IS NULL;

CREATE TABLE agency_activity_events (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES agency_organizations(id) ON DELETE RESTRICT,
    actor_account_id text NOT NULL REFERENCES agency_accounts(id) ON DELETE RESTRICT,
    action text NOT NULL CHECK (length(action) BETWEEN 1 AND 100),
    target_id text NOT NULL,
    occurred_at timestamptz NOT NULL
);
CREATE INDEX agency_activity_cursor ON agency_activity_events(organization_id,occurred_at DESC,id DESC);
CREATE FUNCTION reject_agency_activity_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Agency activity history is append-only'; END $$;
CREATE TRIGGER agency_activity_append_only BEFORE UPDATE OR DELETE ON agency_activity_events
FOR EACH ROW EXECUTE FUNCTION reject_agency_activity_rewrite();

-- Organization ownership outlives its founding account. Authorship remains a personal account ID.
ALTER TABLE accommodations DROP CONSTRAINT accommodations_agency_id_fkey;
ALTER TABLE accommodations ADD CONSTRAINT accommodations_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES agency_organizations(id);
ALTER TABLE support_tickets DROP CONSTRAINT support_tickets_agency_id_fkey;
ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES agency_organizations(id);
ALTER TABLE support_trial_requests DROP CONSTRAINT support_trial_requests_claimed_by_agency_id_fkey;
ALTER TABLE support_trial_requests ADD CONSTRAINT support_trial_requests_claimed_by_agency_id_fkey FOREIGN KEY (claimed_by_agency_id) REFERENCES agency_organizations(id);
ALTER TABLE support_tickets DROP CONSTRAINT support_tickets_scope_check;
ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_scope_check CHECK (
    (sender_type IN ('OWNER','STAFF') AND accommodation_id IS NOT NULL AND agency_id IS NULL AND category IN ('BUG','TECHNICAL','USAGE','FEEDBACK','OTHER'))
    OR (sender_type='AGENCY' AND accommodation_id IS NULL AND agency_id IS NOT NULL AND handling_party='ADMIN' AND category IN ('BUG','FEEDBACK','SUGGESTION','SUPPORT'))
);

-- StayFlow plan catalog, isolated from guest folios. Limits apply across all properties in one Owner subscription.
CREATE TABLE subscription_plans (
    code text PRIMARY KEY CHECK (code ~ '^[A-Z][A-Z0-9_]{1,39}$')
);
CREATE TABLE subscription_plan_versions (
    id text PRIMARY KEY,
    plan_code text NOT NULL REFERENCES subscription_plans(code),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    property_limit integer CHECK (property_limit BETWEEN 1 AND 100000),
    room_limit integer CHECK (room_limit BETWEEN 1 AND 100000),
    staff_limit integer CHECK (staff_limit BETWEEN 1 AND 100000),
    is_current boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (num_nonnulls(property_limit,room_limit,staff_limit) IN (0,3))
);
CREATE UNIQUE INDEX subscription_plan_current ON subscription_plan_versions(plan_code) WHERE is_current;
CREATE TABLE subscription_plan_prices (
    plan_version_id text NOT NULL REFERENCES subscription_plan_versions(id),
    months integer NOT NULL CHECK (months IN (1,3,6,12)),
    amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 100000000000),
    PRIMARY KEY (plan_version_id,months),
    UNIQUE (plan_version_id,months,amount)
);
-- Bank accounts and payment confirmation are managed outside StayFlow; only QR configuration is stored.
CREATE TABLE subscription_payment_qrs (
    scope text PRIMARY KEY,
    agency_id text REFERENCES agency_organizations(id) ON DELETE RESTRICT,
    label text NOT NULL CHECK (label=btrim(label) AND length(label) BETWEEN 1 AND 120),
    image_png bytea NOT NULL CHECK (octet_length(image_png) BETWEEN 1 AND 1048576),
    revision text NOT NULL CHECK (revision ~ '^[0-9a-f-]{36}$'),
    updated_at timestamptz NOT NULL,
    CHECK ((agency_id IS NULL AND scope='company') OR (agency_id IS NOT NULL AND scope='agency:' || agency_id))
);
INSERT INTO subscription_plans(code) VALUES ('STARTER'),('PRO'),('BUSINESS'),('ENTERPRISE');
INSERT INTO subscription_plan_versions(id,plan_code,name,property_limit,room_limit,staff_limit) VALUES
 ('starter-v1','STARTER','Starter',1,20,5),('pro-v1','PRO','Pro',1,50,20),('business-v1','BUSINESS','Business',2,100,50),
 ('enterprise-v1','ENTERPRISE','Enterprise',NULL,NULL,NULL);
-- Exact pricing currently published by the landing calculator, rounded to the nearest 1,000 VND.
INSERT INTO subscription_plan_prices(plan_version_id,months,amount)
SELECT p.id,d.months,(round(p.monthly*d.months*(1-d.discount)/1000)*1000)::bigint
FROM (VALUES ('starter-v1',299000::numeric),('pro-v1',399000::numeric),('business-v1',590000::numeric)) p(id,monthly)
CROSS JOIN (VALUES (1,0::numeric),(3,0.05::numeric),(6,0.10::numeric),(12,0.17::numeric)) d(months,discount);

-- Editable plans and entitlement snapshots. Active subscriptions resolve the current version immediately.
ALTER TABLE subscription_plan_versions ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=500);
ALTER TABLE subscription_plan_versions ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision>0);
ALTER TABLE subscription_plan_versions ADD COLUMN available boolean NOT NULL DEFAULT true;
ALTER TABLE subscription_plan_versions ADD COLUMN created_by text REFERENCES admins(id);
CREATE UNIQUE INDEX subscription_plan_revision ON subscription_plan_versions(plan_code,revision);
CREATE TABLE subscription_plan_entitlements (
    plan_version_id text NOT NULL REFERENCES subscription_plan_versions(id),
    permission_code text NOT NULL REFERENCES authorization_permissions(code),
    PRIMARY KEY(plan_version_id,permission_code)
);
-- Existing plans must be configured explicitly before assignment; do not invent paid feature grants from marketing copy.
CREATE TABLE owner_subscriptions (
    id text PRIMARY KEY,
    owner_id text NOT NULL REFERENCES accommodation_owner(id),
    plan_code text NOT NULL REFERENCES subscription_plans(code),
    revision text NOT NULL,
    contract_property_limit integer CHECK(contract_property_limit BETWEEN 1 AND 100000),
    contract_room_limit integer CHECK(contract_room_limit BETWEEN 1 AND 100000),
    contract_staff_limit integer CHECK(contract_staff_limit BETWEEN 1 AND 100000),
    updated_by text NOT NULL REFERENCES admins(id),
    updated_at timestamptz NOT NULL,
    CHECK(num_nonnulls(contract_property_limit,contract_room_limit,contract_staff_limit) IN (0,3))
);
CREATE TABLE subscription_properties (
    accommodation_id text PRIMARY KEY REFERENCES accommodations(id),
    subscription_id text NOT NULL REFERENCES owner_subscriptions(id)
);
CREATE INDEX subscription_properties_group ON subscription_properties(subscription_id);
CREATE INDEX owner_subscriptions_owner ON owner_subscriptions(owner_id);
CREATE TABLE subscription_assignment_history (
    id text PRIMARY KEY,
    subscription_id text NOT NULL REFERENCES owner_subscriptions(id),
    actor_id text NOT NULL REFERENCES admins(id),
    snapshot jsonb NOT NULL,
    occurred_at timestamptz NOT NULL
);

-- Agency roles identify the initial permission preset. Individual Authorization grants remain editable.
ALTER TABLE agency_memberships ADD COLUMN role_code text;
UPDATE agency_memberships SET role_code=CASE WHEN is_administrator THEN 'ADMINISTRATOR' ELSE 'CUSTOMER_CARE' END;
ALTER TABLE agency_memberships ALTER COLUMN role_code SET NOT NULL;
ALTER TABLE agency_memberships ALTER COLUMN role_code SET DEFAULT 'CUSTOMER_CARE';
ALTER TABLE agency_memberships ADD CONSTRAINT agency_membership_role CHECK (
    role_code IN ('ADMINISTRATOR','CONSULTANT','CUSTOMER_CARE') AND is_administrator=(role_code='ADMINISTRATOR')
);

-- Role presets reuse Authorization's editable templates and per-person grants.
-- They are copied only for new access records, never re-applied at login or on a role change.
INSERT INTO admin_permission_templates(code,name,description,created_at,updated_at) VALUES
 ('AGENCY_ADMINISTRATOR','Quản trị Agency','Quản lý đội ngũ, khách hàng và phân quyền trong Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('AGENCY_CONSULTANT','Tư vấn','Tư vấn, tiếp nhận dùng thử và quản lý khách hàng được giao',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('AGENCY_CUSTOMER_CARE','Chăm sóc khách hàng','Hỗ trợ và chăm sóc khách hàng được giao',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_template_permissions
SELECT 'AGENCY_ADMINISTRATOR',code FROM admin_permissions WHERE code LIKE 'admin.client.%' OR code LIKE 'admin.ticket.%' OR code LIKE 'admin.trial.%'
 OR code IN ('admin.permission.read','admin.access.read','admin.access.update','admin.access.history','admin.template.read');
INSERT INTO admin_permission_template_permissions
SELECT 'AGENCY_CONSULTANT',code FROM admin_permissions WHERE code LIKE 'admin.trial.%'
 OR code IN ('admin.client.read','admin.client.create','admin.client.update','admin.permission.read','admin.template.read');
INSERT INTO admin_permission_template_permissions
SELECT 'AGENCY_CUSTOMER_CARE',code FROM admin_permissions WHERE code LIKE 'admin.ticket.%'
 OR code IN ('admin.client.read','admin.permission.read','admin.template.read');
-- Existing founding administrators keep their functional grants and gain the new team's administration surface.
INSERT INTO admin_account_permissions(account_id,permission_code)
SELECT a.account_id,p.code FROM admin_account_access a
JOIN agency_memberships m ON m.account_id=a.agency_id AND m.ended_at IS NULL AND m.is_administrator
CROSS JOIN admin_permissions p WHERE p.code IN ('admin.access.read','admin.access.update','admin.access.history')
ON CONFLICT DO NOTHING;

-- Customer allocation is distinct from editing personal permission grants.
INSERT INTO admin_permissions(code,domain_code,name,created_at,updated_at)
VALUES ('admin.client.assign','Khách hàng','Phân công tư vấn và chăm sóc khách hàng',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_template_permissions(template_code,permission_code)
VALUES ('AGENCY_ADMINISTRATOR','admin.client.assign');
INSERT INTO admin_account_permissions(account_id,permission_code)
SELECT a.account_id,'admin.client.assign' FROM admin_account_access a JOIN agency_memberships m ON m.account_id=a.agency_id
WHERE m.ended_at IS NULL AND m.is_administrator ON CONFLICT DO NOTHING;

-- Agency invitation onboarding: bind replay to the exact membership and bound password attempts.
ALTER TABLE agency_invitations
    ADD COLUMN role_code text NOT NULL DEFAULT 'CUSTOMER_CARE' CHECK(role_code IN ('ADMINISTRATOR','CONSULTANT','CUSTOMER_CARE')),
    ADD COLUMN accepted_membership_id text REFERENCES agency_memberships(id),
    ADD COLUMN failed_attempts integer NOT NULL DEFAULT 0 CHECK(failed_attempts BETWEEN 0 AND 5),
    ADD CONSTRAINT agency_invitation_acceptance_membership CHECK((status='ACCEPTED')=(accepted_membership_id IS NOT NULL));

-- Organization contact details are independent from personal sign-in accounts.
ALTER TABLE agency_organizations ADD COLUMN email text, ADD COLUMN phone text;
UPDATE agency_organizations o SET email=a.email,phone=a.phone FROM agency_accounts a WHERE a.id=o.id;
ALTER TABLE agency_organizations ALTER COLUMN email SET NOT NULL;
ALTER TABLE agency_organizations ADD CONSTRAINT agency_organization_contact CHECK (
    email=lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254 AND
    (phone IS NULL OR (phone=btrim(phone) AND char_length(phone) BETWEEN 1 AND 50))
);

-- Keep retained inbox rows bound to the employment that received them.
ALTER TABLE agency_notifications ADD COLUMN membership_id text REFERENCES agency_memberships(id) ON DELETE RESTRICT;
UPDATE agency_notifications n SET membership_id=m.id FROM agency_memberships m
WHERE m.account_id=n.agency_id AND m.ended_at IS NULL;
-- Legacy recipients without a current membership are intentionally invisible.
CREATE INDEX agency_notifications_membership_inbox ON agency_notifications(agency_id,membership_id,created_at DESC,id DESC);

-- Prevent accidental delivery under another person's membership even if an adapter is miswired.
ALTER TABLE agency_memberships ADD CONSTRAINT agency_membership_recipient_unique UNIQUE(id,account_id);
ALTER TABLE agency_notifications ADD CONSTRAINT agency_notification_recipient_membership
 FOREIGN KEY(membership_id,agency_id) REFERENCES agency_memberships(id,account_id) ON DELETE RESTRICT;

-- Internal support notes are scoped to the author's organization, not the hotel's future Agency.
ALTER TABLE support_ticket_messages
    ADD COLUMN audience text NOT NULL DEFAULT 'PUBLIC',
    ADD COLUMN agency_organization_id text REFERENCES agency_organizations(id),
    ADD CONSTRAINT support_message_audience_check CHECK (
        (audience = 'PUBLIC' AND agency_organization_id IS NULL) OR
        (audience = 'ADMIN' AND sender_type = 'ADMIN' AND agency_organization_id IS NULL) OR
        (audience = 'AGENCY' AND sender_type = 'AGENCY' AND agency_organization_id IS NOT NULL)
    );
CREATE INDEX support_message_visibility_idx
    ON support_ticket_messages(ticket_id, audience, agency_organization_id, created_at, id);

-- Agency administrators provision accounts directly; there is no invitation or existing-account enrollment flow.
DROP TABLE agency_invitations;

-- Agency organization chat belongs to Communication, separate from hotel/guest channel scopes.
ALTER TABLE agency_memberships ADD CONSTRAINT agency_membership_organization_identity UNIQUE (organization_id,id);
CREATE TABLE communication_agency_messages (
    id text PRIMARY KEY,
    organization_id text NOT NULL REFERENCES agency_organizations(id),
    sender_membership_id text NOT NULL,
    sender_name text NOT NULL CHECK (length(sender_name) BETWEEN 1 AND 200),
    body text CHECK (body IS NULL OR length(body) BETWEEN 1 AND 10000),
    client_message_id text NOT NULL CHECK (length(client_message_id) BETWEEN 1 AND 200),
    original_payload_hash text NOT NULL,
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    UNIQUE (organization_id,id),
    UNIQUE (organization_id,sender_membership_id,client_message_id),
    FOREIGN KEY (organization_id,sender_membership_id) REFERENCES agency_memberships(organization_id,id)
);
CREATE INDEX communication_agency_messages_page ON communication_agency_messages(organization_id,sequence DESC);
CREATE TABLE communication_agency_attachments (
    id text PRIMARY KEY,
    message_id text NOT NULL REFERENCES communication_agency_messages(id),
    media_type text NOT NULL,
    original_filename text,
    size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 26214400),
    storage_key text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL
);
CREATE INDEX communication_agency_attachments_message ON communication_agency_attachments(message_id);
CREATE TABLE communication_agency_mentions (
    organization_id text NOT NULL,
    message_id text NOT NULL,
    membership_id text NOT NULL,
    PRIMARY KEY(message_id,membership_id),
    FOREIGN KEY(organization_id,message_id) REFERENCES communication_agency_messages(organization_id,id),
    FOREIGN KEY(organization_id,membership_id) REFERENCES agency_memberships(organization_id,id)
);
CREATE TABLE communication_agency_reads (
    organization_id text NOT NULL,
    membership_id text PRIMARY KEY,
    last_sequence bigint NOT NULL CHECK(last_sequence > 0),
    updated_at timestamptz NOT NULL,
    FOREIGN KEY(organization_id,membership_id) REFERENCES agency_memberships(organization_id,id)
);
INSERT INTO admin_permissions(code,domain_code,name,created_at,updated_at) VALUES
 ('admin.communication.read','Trao đổi Agency','Xem trao đổi nội bộ Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.communication.send','Trao đổi Agency','Gửi tin nhắn nội bộ Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_template_permissions(template_code,permission_code)
SELECT t.code,p.code FROM admin_permission_templates t CROSS JOIN admin_permissions p
WHERE t.code IN ('AGENCY_ADMINISTRATOR','AGENCY_CONSULTANT','AGENCY_CUSTOMER_CARE') AND p.code LIKE 'admin.communication.%';
INSERT INTO admin_account_permissions(account_id,permission_code)
SELECT a.account_id,p.code FROM admin_account_access a JOIN agency_memberships m ON m.account_id=a.agency_id
CROSS JOIN admin_permissions p WHERE m.ended_at IS NULL AND p.code LIKE 'admin.communication.%'
ON CONFLICT DO NOTHING;

-- Read watermarks cannot reference another organization's message sequence.
ALTER TABLE communication_agency_messages ADD CONSTRAINT communication_agency_sequence_scope UNIQUE(organization_id,sequence);
ALTER TABLE communication_agency_reads ADD CONSTRAINT communication_agency_read_scope
 FOREIGN KEY(organization_id,last_sequence) REFERENCES communication_agency_messages(organization_id,sequence);

-- Commercial catalog composition: foundation, independent features/capacity options and discounted combos.
ALTER TABLE subscription_plan_versions ADD COLUMN kind text NOT NULL DEFAULT 'COMBO'
 CHECK(kind IN ('BASE','FEATURE','CAPACITY','COMBO'));
ALTER TABLE subscription_plan_versions DROP CONSTRAINT subscription_plan_versions_property_limit_check,
 DROP CONSTRAINT subscription_plan_versions_room_limit_check, DROP CONSTRAINT subscription_plan_versions_staff_limit_check;
ALTER TABLE subscription_plan_versions ADD CONSTRAINT subscription_catalog_limits CHECK (
 (kind='COMBO' AND num_nonnulls(property_limit,room_limit,staff_limit)=0) OR
 (property_limit BETWEEN CASE WHEN kind IN ('FEATURE','CAPACITY') THEN 0 ELSE 1 END AND 100000
 AND room_limit BETWEEN CASE WHEN kind IN ('FEATURE','CAPACITY') THEN 0 ELSE 1 END AND 100000
 AND staff_limit BETWEEN CASE WHEN kind IN ('FEATURE','CAPACITY') THEN 0 ELSE 1 END AND 100000
 AND num_nonnulls(property_limit,room_limit,staff_limit)=3));
ALTER TABLE subscription_plan_versions ADD CONSTRAINT subscription_catalog_base CHECK ((kind='BASE')=(plan_code='BASE'));
CREATE UNIQUE INDEX subscription_catalog_one_base ON subscription_plan_versions(kind) WHERE kind='BASE' AND is_current;
ALTER TABLE subscription_plan_prices DROP CONSTRAINT subscription_plan_prices_amount_check;
ALTER TABLE subscription_plan_prices ADD CONSTRAINT subscription_plan_prices_amount_check CHECK(amount BETWEEN 0 AND 100000000000);
CREATE TABLE subscription_plan_components (
 plan_version_id text NOT NULL REFERENCES subscription_plan_versions(id),
 component_code text NOT NULL REFERENCES subscription_plans(code),
 PRIMARY KEY(plan_version_id,component_code)
);
ALTER TABLE owner_subscriptions DROP CONSTRAINT owner_subscriptions_updated_by_fkey;
ALTER TABLE subscription_assignment_history DROP CONSTRAINT subscription_assignment_history_actor_id_fkey;
ALTER TABLE owner_subscriptions ADD COLUMN actor_type text NOT NULL DEFAULT 'ADMIN' CHECK(actor_type IN ('ADMIN','OWNER','AGENCY','SYSTEM')),
 ADD COLUMN configured boolean NOT NULL DEFAULT false,
 ADD COLUMN months integer NOT NULL DEFAULT 1 CHECK(months IN (1,3,6,12)),
 ADD COLUMN agreed_amount bigint CHECK(agreed_amount>=0);
CREATE TABLE subscription_selected_options (
 subscription_id text NOT NULL REFERENCES owner_subscriptions(id),
 option_code text NOT NULL REFERENCES subscription_plans(code),
 PRIMARY KEY(subscription_id,option_code)
);
-- The foundation and the clusters are for sale on their own; the T25 section below gives them provisional prices.
INSERT INTO subscription_plans(code) VALUES ('BASE'),('GUEST_OPERATIONS'),('SERVICES_STOCK'),('FINANCE_INVOICING'),('OPERATIONS_INSIGHTS');
INSERT INTO subscription_plan_versions(id,plan_code,name,kind,property_limit,room_limit,staff_limit,available,description) VALUES
 ('base-v1','BASE','Nền lưu trú','BASE',1,20,5,true,'Lưu trú, check-in/out, bill và các chức năng nền cần thiết.'),
 ('guest-operations-v1','GUEST_OPERATIONS','Phục vụ khách & điều phối','FEATURE',0,0,0,true,'Yêu cầu khách, điều phối nâng cao, trao đổi và bộ đàm.'),
 ('services-stock-v1','SERVICES_STOCK','Dịch vụ & kho','FEATURE',0,0,0,true,'Dịch vụ, minibar, giao đơn, hàng hóa và nhà cung cấp.'),
 ('finance-invoicing-v1','FINANCE_INVOICING','Tài chính & hóa đơn','FEATURE',0,0,0,true,'Quản trị thu chi, công nợ, chốt ngày và hóa đơn điện tử.'),
 ('operations-insights-v1','OPERATIONS_INSIGHTS','Phân tích vận hành','FEATURE',0,0,0,true,'Báo cáo quản trị, quy trình và điểm nghẽn.');
-- Base contains read/close-out rights needed to preserve existing work; actor grants are still enforced separately.
INSERT INTO subscription_plan_entitlements(plan_version_id,permission_code)
SELECT CASE
 WHEN code IN ('task.task.create','task.task.assign','communication.channel.manage','communication.voice.use') THEN 'guest-operations-v1'
 WHEN code IN ('inventory.supplier.manage','inventory.item.manage','inventory.document.create','inventory.service_order.create') THEN 'services-stock-v1'
 WHEN code IN ('finance.cash_entry.create','finance.cash_entry.void','finance.debt.create','finance.business_day.close','einvoice.invoice.create','einvoice.invoice.issue','einvoice.provider.manage','reporting.night_audit.read') THEN 'finance-invoicing-v1'
 WHEN code IN ('reporting.report.read','reporting.report.export','analytic.process.monitor','analytic.process.replay') THEN 'operations-insights-v1'
 ELSE 'base-v1' END,code FROM authorization_permissions WHERE is_active;

-- Client update notices: platform-global policy, optimistic edits and append-only publication history.
-- No policy is seeded: new notices must be explicitly published after Store availability is verified.
CREATE TABLE app_update_policies (
    platform varchar(16) PRIMARY KEY CHECK (platform IN ('ANDROID','IOS','EXTENSION','CONSOLE')),
    version varchar(30) NOT NULL,
    build varchar(100) NOT NULL,
    notes varchar(500) NOT NULL DEFAULT '',
    published boolean NOT NULL DEFAULT false,
    revision bigint NOT NULL CHECK (revision > 0),
    updated_at timestamptz NOT NULL
);
CREATE TABLE app_update_policy_history (
    platform varchar(16) NOT NULL REFERENCES app_update_policies(platform),
    revision bigint NOT NULL CHECK (revision > 0),
    version varchar(30) NOT NULL,
    build varchar(100) NOT NULL,
    notes varchar(500) NOT NULL,
    published boolean NOT NULL,
    actor_id varchar(100) NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY(platform,revision)
);

-- Per-account first-use guides. There is no hotel ownership or operational authority in these records.
CREATE TABLE auth_user_onboarding (
    subject_type varchar(16) NOT NULL CHECK (subject_type IN ('OWNER', 'STAFF', 'ADMIN', 'AGENCY')),
    subject_id varchar(128) NOT NULL,
    platform varchar(16) NOT NULL CHECK (platform IN ('CONSOLE', 'EXTENSION', 'MOBILE')),
    outcome varchar(16) NOT NULL CHECK (outcome IN ('COMPLETED', 'SKIPPED')),
    finished_at timestamptz NOT NULL,
    PRIMARY KEY (subject_type, subject_id, platform)
);

-- PMS automation phase 1: directed UI navigation, confirmed ref actions and scoped model decisions.
-- No extraction, PMS business writes or profile partitioning is introduced here.
CREATE TABLE pmsautomation_runs (
    id text PRIMARY KEY,
    scope_key text NOT NULL CHECK (scope_key ~ '^[0-9a-f]{64}$'),
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    actor_type text NOT NULL CHECK (actor_type IN ('OWNER','STAFF')),
    actor_id text NOT NULL,
    origin text NOT NULL,
    goal text NOT NULL CHECK (length(goal) BETWEEN 1 AND 1000),
    request_id text NOT NULL,
    model_calls integer NOT NULL DEFAULT 0 CHECK (model_calls >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    outcome text CHECK (outcome IN ('REACHED','EXHAUSTED','LIMIT','CANCELLED','UNAVAILABLE')),
    UNIQUE (scope_key, request_id)
);
CREATE INDEX pmsautomation_runs_actor ON pmsautomation_runs(accommodation_id,actor_type,actor_id,created_at);
CREATE TABLE pmsautomation_nodes (
    scope_key text NOT NULL CHECK (scope_key ~ '^[0-9a-f]{64}$'),
    state text NOT NULL CHECK (state ~ '^[0-9a-f]{64}$'),
    description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scope_key,state)
);
CREATE TABLE pmsautomation_edges (
    scope_key text NOT NULL,
    source text NOT NULL,
    target text NOT NULL,
    frame_id integer NOT NULL CHECK (frame_id >= 0),
    ref text NOT NULL CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scope_key,source,target),
    FOREIGN KEY (scope_key,source) REFERENCES pmsautomation_nodes(scope_key,state),
    FOREIGN KEY (scope_key,target) REFERENCES pmsautomation_nodes(scope_key,state),
    CHECK (source <> target)
);
CREATE TABLE pmsautomation_decisions (
    id text PRIMARY KEY,
    run_id text NOT NULL REFERENCES pmsautomation_runs(id),
    request_id text NOT NULL,
    identity text NOT NULL CHECK (identity ~ '^[0-9a-f]{64}$'),
    kind text NOT NULL CHECK (kind IN ('EXPLORE','FRONTIER','GUARD','JUDGE','GOAL','RECOVER','DESCRIBE')),
    source text NOT NULL CHECK (source ~ '^[0-9a-f]{64}$'),
    target text CHECK (target ~ '^[0-9a-f]{64}$'),
    frame_id integer CHECK (frame_id >= 0),
    ref text CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','READY','FAILED')),
    answer text,
    probability double precision CHECK (probability BETWEEN 0 AND 1),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id,request_id),
    UNIQUE (id,run_id),
    CHECK ((status='READY') = (answer IS NOT NULL AND probability IS NOT NULL)),
    CHECK ((ref IS NULL) = (frame_id IS NULL)),
    CHECK (kind NOT IN ('GUARD','JUDGE') OR ref IS NOT NULL),
    CHECK (kind <> 'JUDGE' OR target IS NOT NULL)
);
CREATE TABLE pmsautomation_transitions (
    id text PRIMARY KEY,
    run_id text NOT NULL REFERENCES pmsautomation_runs(id),
    request_id text NOT NULL,
    identity text NOT NULL CHECK (identity ~ '^[0-9a-f]{64}$'),
    source text NOT NULL CHECK (source ~ '^[0-9a-f]{64}$'),
    target text NOT NULL CHECK (target ~ '^[0-9a-f]{64}$'),
    frame_id integer NOT NULL CHECK (frame_id >= 0),
    ref text NOT NULL CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    guard_id text NOT NULL UNIQUE,
    judge_id text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id,request_id),
    FOREIGN KEY (guard_id,run_id) REFERENCES pmsautomation_decisions(id,run_id),
    FOREIGN KEY (judge_id,run_id) REFERENCES pmsautomation_decisions(id,run_id),
    CHECK (source <> target)
);

-- PMS navigation hover actions: retain the action kind in cache and verification evidence.
ALTER TABLE pmsautomation_edges ADD COLUMN action_kind text NOT NULL DEFAULT 'CLICK'
    CHECK (action_kind IN ('CLICK','HOVER'));
ALTER TABLE pmsautomation_transitions ADD COLUMN action_kind text NOT NULL DEFAULT 'CLICK'
    CHECK (action_kind IN ('CLICK','HOVER'));
ALTER TABLE pmsautomation_decisions ADD COLUMN action_kind text;
UPDATE pmsautomation_decisions SET action_kind='CLICK' WHERE ref IS NOT NULL;
ALTER TABLE pmsautomation_decisions ADD CONSTRAINT pmsautomation_decisions_action_kind
    CHECK ((ref IS NULL AND action_kind IS NULL) OR
           (ref IS NOT NULL AND action_kind IS NOT NULL AND action_kind IN ('CLICK','HOVER')));

-- PMS navigation semantic cache: retain the exact descriptor approved by Guard/Judge.
-- Null identifies historical ref-only actions, which semantic clients never replay.
ALTER TABLE pmsautomation_edges ADD COLUMN locator text CHECK (length(locator) BETWEEN 1 AND 16000);
ALTER TABLE pmsautomation_decisions ADD COLUMN locator text CHECK (length(locator) BETWEEN 1 AND 16000);
ALTER TABLE pmsautomation_transitions ADD COLUMN locator text CHECK (length(locator) BETWEEN 1 AND 16000);

-- Owner decision 2026-10-28: an accommodation without a chosen PMS runs StayFlow as its native PMS.
-- NULL stops being a mode: every existing NULL becomes StayFlow, new rows default to it and NULL is refused.
-- Only another profile (KiotViet, KhachSanSo) is external. updated_at is kept: no person changed the hotel.
UPDATE accommodations SET pms_profile_id = 'StayFlow' WHERE pms_profile_id IS NULL;
ALTER TABLE accommodations ALTER COLUMN pms_profile_id SET DEFAULT 'StayFlow';
ALTER TABLE accommodations ALTER COLUMN pms_profile_id SET NOT NULL;
COMMENT ON COLUMN accommodations.pms_profile_id IS 'StayFlow runs booking and billing natively; any other profile names an external PMS.';

-- Start accounting tracking for the converted hotels as V0_1_5 did for native ones and as switching to StayFlow does.
-- An older open cash shift anchors the cutover date until it is reconciled; historical ledger rows are untouched.
INSERT INTO finance_business_days(id, accommodation_id, business_date, opened_at)
SELECT gen_random_uuid()::text, a.id,
       LEAST(d.business_date, COALESCE(s.oldest_open_date, d.business_date)), CURRENT_TIMESTAMP
FROM accommodations a
LEFT JOIN business_policies p ON p.accommodation_id=a.id AND p.key='finance.cash_shift_mode'
CROSS JOIN LATERAL (SELECT CURRENT_TIMESTAMP AT TIME ZONE a.time_zone AS local_now) t
CROSS JOIN LATERAL (
    SELECT CASE WHEN t.local_now::time < COALESCE((p.value->>'businessDayClosesAt')::time, '06:00'::time)
                THEN t.local_now::date - 1 ELSE t.local_now::date END AS business_date
) d
LEFT JOIN LATERAL (
    SELECT MIN(business_date) AS oldest_open_date FROM cash_shifts
    WHERE accommodation_id=a.id AND status='OPEN'
) s ON true
WHERE a.pms_profile_id='StayFlow' AND a.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM finance_business_days existing WHERE existing.accommodation_id=a.id);

-- Owner decision T4i 2026-10-29: guests no longer set do-not-disturb; stayover cleaning always follows the schedule.
-- A cleaning still paused by an earlier guest request keeps its bounded deferred_until and resumes through the
-- deadline worker. Staff deferral (requests.deferred_*) is unchanged; booking history keeps its old entries.
ALTER TABLE reservations DROP CONSTRAINT reservations_dnd_occupied_ck;
ALTER TABLE reservations DROP COLUMN do_not_disturb_until;

-- Decision T11: a stay row records what it is when it is created, never inferred from its shape or the hotel's mode.
-- BOOKING: a booking's room. WALK_IN: a desk arrival StayFlow prices on its own folio. EXTERNAL: a desk arrival at an
-- external PMS hotel, money-free. GUEST_QR: a staff Guest QR registration, money-free and never checked in.
-- Existing rows take the kind their shape always meant; before T11 no money-free stay was ever checked in.
ALTER TABLE reservations ADD COLUMN stay_kind text;
UPDATE reservations SET stay_kind = CASE
    WHEN booking_id IS NOT NULL THEN 'BOOKING'
    WHEN rate_plan IS NOT NULL THEN 'WALK_IN'
    WHEN checked_in_at IS NOT NULL THEN 'EXTERNAL'
    ELSE 'GUEST_QR' END;
-- A stay without a booking is checked out exactly when its checkout is finalized. Guest QR rows finalized after
-- V0_1_0 kept the default IN_HOUSE; their departure time is the checkout finalization.
UPDATE reservations SET
    status = CASE WHEN checkout_finalized_at IS NULL THEN 'IN_HOUSE' ELSE 'CHECKED_OUT' END,
    checked_out_at = CASE WHEN checkout_finalized_at IS NULL THEN NULL
                          ELSE COALESCE(checked_out_at, checkout_finalized_at) END
WHERE booking_id IS NULL
  AND (status IS DISTINCT FROM CASE WHEN checkout_finalized_at IS NULL THEN 'IN_HOUSE' ELSE 'CHECKED_OUT' END
       OR (checkout_finalized_at IS NULL) <> (checked_out_at IS NULL));
ALTER TABLE reservations
    ALTER COLUMN stay_kind SET NOT NULL,
    ADD CONSTRAINT reservations_stay_kind_check CHECK (stay_kind IN ('BOOKING','WALK_IN','EXTERNAL','GUEST_QR')),
    ADD CONSTRAINT reservations_stay_kind_booking_check CHECK ((stay_kind = 'BOOKING') = (booking_id IS NOT NULL)),
    -- A walk-in is registered, then priced and checked in by one update; a money-free stay never has a price.
    ADD CONSTRAINT reservations_stay_kind_price_check CHECK (
        stay_kind = 'BOOKING'
        OR (stay_kind = 'WALK_IN' AND (rate_plan IS NULL) = (checked_in_at IS NULL))
        OR (stay_kind IN ('EXTERNAL','GUEST_QR') AND rate_plan IS NULL AND base_amount = 0 AND room_total = 0
            AND priced_dates = '[]'::jsonb)),
    ADD CONSTRAINT reservations_stay_kind_guest_qr_check CHECK (stay_kind <> 'GUEST_QR' OR checked_in_at IS NULL),
    ADD CONSTRAINT reservations_stay_kind_status_check CHECK (
        stay_kind = 'BOOKING'
        OR (status IN ('IN_HOUSE','CHECKED_OUT')
            AND (status = 'CHECKED_OUT') = (checkout_finalized_at IS NOT NULL)
            AND (status = 'CHECKED_OUT') = (checked_out_at IS NOT NULL)));
CREATE FUNCTION reject_reservation_stay_kind_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'reservation stay kind is fixed at creation' USING ERRCODE='23514';
END $$;
CREATE TRIGGER reservations_stay_kind_fixed BEFORE UPDATE OF stay_kind ON reservations
    FOR EACH ROW WHEN (OLD.stay_kind IS DISTINCT FROM NEW.stay_kind)
    EXECUTE FUNCTION reject_reservation_stay_kind_change();
COMMENT ON COLUMN reservations.stay_kind IS 'BOOKING, WALK_IN (priced desk arrival), EXTERNAL (money-free desk arrival at an external PMS hotel) or GUEST_QR; fixed at creation.';

-- A money-free stay's checkout attempt has no accepted price to restore: NULL says so instead of an empty object.
ALTER TABLE reservation_checkout_intents ALTER COLUMN original_price DROP NOT NULL;

-- Voice join diagnostics: record why a voice session closed. A client reports a normal leave or the step of a join
-- that failed; the server records its own closures. Codes only, no user data. Sessions closed earlier keep NULL.
ALTER TABLE voice_sessions ADD COLUMN end_reason text;
ALTER TABLE voice_sessions ADD CONSTRAINT voice_sessions_end_reason_check
    CHECK (end_reason IS NULL OR (left_at IS NOT NULL AND end_reason IN (
        'LEFT', 'MICROPHONE_DENIED', 'BACKGROUND_ACCESS_DENIED', 'APP_INACTIVE', 'SERVICE_UNAVAILABLE',
        'AUDIO_SESSION_FAILED', 'CONNECT_FAILED', 'CONNECT_TIMEOUT', 'LEASE_INVALID', 'CLIENT_ERROR',
        'LEASE_EXPIRED', 'ACCESS_REVOKED', 'VOICE_CLOSED')));
COMMENT ON COLUMN voice_sessions.end_reason IS 'Why the session closed; NULL for sessions closed before 0.1.11.';

-- Hotel tickets reach the party that handles them. Admin handles a hotel ticket when the hotel has no Agency or
-- the Agency transferred it, so the Admin inbox now carries hotel tickets too: it names the hotel (NULL for a ticket
-- an Agency raised about itself, as before) and also reports a transfer to Admin and the hotel's replies. Rows written
-- earlier are Agency-ticket openings and stay valid.
ALTER TABLE admin_notifications ADD COLUMN accommodation_id text REFERENCES accommodations(id) ON DELETE RESTRICT;
ALTER TABLE admin_notifications DROP CONSTRAINT admin_notifications_kind_check;
ALTER TABLE admin_notifications ADD CONSTRAINT admin_notifications_kind_check
    CHECK (kind IN ('SUPPORT_TICKET_OPENED', 'SUPPORT_TICKET_TRANSFERRED', 'SUPPORT_TICKET_REPLIED'));
COMMENT ON COLUMN admin_notifications.accommodation_id IS 'Hotel of a hotel ticket; NULL when an Agency raised the ticket about itself.';
-- Most rows have no hotel, so the index covers only those that do; it serves the foreign key's checks on the hotel.
CREATE INDEX admin_notifications_accommodation ON admin_notifications(accommodation_id) WHERE accommodation_id IS NOT NULL;

-- The Owner hears the party handling their hotel's tickets. A public reply or a status change by the Agency or Admin
-- becomes an Owner console notice that names the ticket instead of a BPMN process, so the process becomes optional and
-- exactly one of the two sources is set per kind. These notices are bell only (push_status NOT_REQUESTED). Rows written
-- earlier are process-bottleneck notices and stay valid.
ALTER TABLE owner_notifications ALTER COLUMN process_id DROP NOT NULL;
ALTER TABLE owner_notifications ADD COLUMN ticket_id text REFERENCES support_tickets(id) ON DELETE RESTRICT;
ALTER TABLE owner_notifications DROP CONSTRAINT owner_notifications_kind_check;
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_kind_check
    CHECK (kind IN ('PROCESS_BOTTLENECK', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED'));
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_source_check CHECK (
    (kind = 'PROCESS_BOTTLENECK' AND process_id IS NOT NULL AND ticket_id IS NULL)
    OR (kind IN ('SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED') AND ticket_id IS NOT NULL AND process_id IS NULL));
COMMENT ON COLUMN owner_notifications.ticket_id IS 'Support ticket of a ticket notice; NULL for a process-bottleneck notice.';
-- Process-bottleneck notices have no ticket, so the index covers only ticket notices; it serves the foreign key's checks on the ticket.
CREATE INDEX owner_notifications_ticket ON owner_notifications(ticket_id) WHERE ticket_id IS NOT NULL;

-- Task reception routing explanation: snapshot the cause and waiting SLA on the existing timeline event.
-- Historical events remain valid; do not reconstruct a threshold from today's configuration.
ALTER TABLE request_activities
    ADD COLUMN routing_reason text,
    ADD COLUMN routing_threshold_minutes integer,
    ADD CONSTRAINT request_activities_routing_reason_check CHECK (
        routing_reason IS NULL OR
        (action = 'escalated' AND routing_reason IN ('overdue_unclaimed', 'no_staff_on_duty')) OR
        (action = 'release' AND routing_reason = 'release')
    ),
    ADD CONSTRAINT request_activities_routing_threshold_check CHECK (
        routing_threshold_minutes IS NULL OR
        (routing_reason IS NOT NULL AND routing_reason = 'overdue_unclaimed' AND routing_threshold_minutes > 0)
    );

-- Owner decision 2026-10-29 (T27): a subscription runs for its chosen months from the moment Admin applies or assigns
-- it, then locks its properties exactly like having no plan. Existing rows are backfilled from their last change:
-- starts_at = updated_at and expires_at = updated_at + months calendar months (Asia/Ho_Chi_Minh), the same rule the application uses.
-- expiry_reminded_for records the period end already announced, so the one-day reminder is sent once per period.
ALTER TABLE owner_subscriptions ADD COLUMN starts_at timestamptz,
 ADD COLUMN expires_at timestamptz,
 ADD COLUMN expiry_reminded_for timestamptz;
UPDATE owner_subscriptions SET starts_at = updated_at,
 expires_at = (updated_at AT TIME ZONE 'Asia/Ho_Chi_Minh' + make_interval(months => months)) AT TIME ZONE 'Asia/Ho_Chi_Minh';
ALTER TABLE owner_subscriptions ALTER COLUMN starts_at SET NOT NULL,
 ALTER COLUMN expires_at SET NOT NULL,
 ADD CONSTRAINT owner_subscriptions_term_check CHECK (expires_at > starts_at);
CREATE INDEX owner_subscriptions_expiry ON owner_subscriptions(expires_at, id);
COMMENT ON COLUMN owner_subscriptions.expires_at IS 'Every covered property is locked from this instant until Admin renews the subscription.';

-- The reminder reaches the Owner hotel inbox (with push) and the managing Agency console inbox. It names neither a
-- process nor a ticket: the hotel travels in params.
ALTER TABLE owner_notifications DROP CONSTRAINT owner_notifications_kind_check;
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_kind_check CHECK (kind IN (
 'PROCESS_BOTTLENECK', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED', 'SUBSCRIPTION_EXPIRING'
));
ALTER TABLE owner_notifications DROP CONSTRAINT owner_notifications_source_check;
ALTER TABLE owner_notifications ADD CONSTRAINT owner_notifications_source_check CHECK (
    (kind = 'PROCESS_BOTTLENECK' AND process_id IS NOT NULL AND ticket_id IS NULL)
    OR (kind IN ('SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED') AND ticket_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'SUBSCRIPTION_EXPIRING' AND process_id IS NULL AND ticket_id IS NULL));
ALTER TABLE agency_notifications DROP CONSTRAINT agency_notifications_kind_check;
ALTER TABLE agency_notifications ADD CONSTRAINT agency_notifications_kind_check CHECK (kind IN (
 'SUPPORT_TICKET_OPENED', 'SUPPORT_TICKET_TRANSFERRED', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED',
 'TRIAL_REQUEST_SUBMITTED', 'TRIAL_REQUEST_RELEASED', 'AGENCY_CLIENTS_TRANSFERRED', 'SUBSCRIPTION_EXPIRING'
));

-- Owner decision 2026-10-29 (T25): combos are compositions of the foundation and its clusters. Starter is the
-- foundation alone, Pro adds guest operations, Business and the contract Enterprise add every cluster. The AI assistant
-- and PMS synchronization leave the foundation and become their own clusters.
INSERT INTO subscription_plans(code) VALUES ('AI_ASSISTANT'),('PMS_SYNC');
INSERT INTO subscription_plan_versions(id,plan_code,name,kind,property_limit,room_limit,staff_limit,available,description) VALUES
 ('ai-assistant-v1','AI_ASSISTANT','Trợ lý AI','FEATURE',0,0,0,true,'Tra cứu nghiệp vụ bằng trợ lý AI theo quyền hiện tại.'),
 ('pms-sync-v1','PMS_SYNC','Đồng bộ PMS','FEATURE',0,0,0,true,'Kết nối PMS khác: nhập danh mục và đồng bộ trạng thái phòng.');
UPDATE subscription_plan_entitlements e SET plan_version_id = CASE
 WHEN e.permission_code = 'chatbot.chat.use' THEN 'ai-assistant-v1' ELSE 'pms-sync-v1' END
FROM subscription_plan_versions v
WHERE v.id = e.plan_version_id AND v.plan_code = 'BASE' AND v.is_current
  AND (e.permission_code = 'chatbot.chat.use' OR e.permission_code LIKE 'property.pms\_sync.%');
INSERT INTO subscription_plan_components(plan_version_id,component_code)
SELECT v.id,c.code FROM subscription_plan_versions v
JOIN (VALUES ('PRO','GUEST_OPERATIONS'),
             ('BUSINESS','GUEST_OPERATIONS'),('BUSINESS','SERVICES_STOCK'),('BUSINESS','FINANCE_INVOICING'),
             ('BUSINESS','OPERATIONS_INSIGHTS'),('BUSINESS','AI_ASSISTANT'),('BUSINESS','PMS_SYNC'),
             ('ENTERPRISE','GUEST_OPERATIONS'),('ENTERPRISE','SERVICES_STOCK'),('ENTERPRISE','FINANCE_INVOICING'),
             ('ENTERPRISE','OPERATIONS_INSIGHTS'),('ENTERPRISE','AI_ASSISTANT'),('ENTERPRISE','PMS_SYNC')) c(plan_code,code)
  ON c.plan_code = v.plan_code
WHERE v.is_current
ON CONFLICT DO NOTHING;
-- Provisional monthly prices of the foundation and every cluster (owner decision 2026-10-29, T25), with the same
-- 1/3/6/12-month discounts as the plans above, rounded to the nearest 1,000 VND. Admin changes them in the catalog editor.
INSERT INTO subscription_plan_prices(plan_version_id,months,amount)
SELECT p.id,d.months,(round(p.monthly*d.months*(1-d.discount)/1000)*1000)::bigint
FROM (VALUES ('base-v1',299000::numeric),('guest-operations-v1',100000::numeric),('services-stock-v1',49000::numeric),
             ('finance-invoicing-v1',69000::numeric),('operations-insights-v1',49000::numeric),
             ('ai-assistant-v1',99000::numeric),('pms-sync-v1',99000::numeric)) p(id,monthly)
CROSS JOIN (VALUES (1,0::numeric),(3,0.05::numeric),(6,0.10::numeric),(12,0.17::numeric)) d(months,discount);

-- An Owner's "Chốt gói" is a request, never a subscription change. It goes to the Agency managing every property in
-- it (every hotel has one), which collects the payment outside StayFlow and forwards or rejects it; only Admin activates
-- a forwarded request with the agreed amount, or rejects it. It renews the same plan (the new period follows the current
-- one) or replaces it (the old plan ends and the new one starts then, at the full price).
INSERT INTO admin_permissions(code,domain_code,name,created_at,updated_at)
VALUES ('admin.subscription.request','Khách hàng','Duyệt yêu cầu gói StayFlow',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_template_permissions(template_code,permission_code)
VALUES ('AGENCY_ADMINISTRATOR','admin.subscription.request');
INSERT INTO admin_account_permissions(account_id,permission_code)
SELECT a.account_id,'admin.subscription.request' FROM admin_account_access a JOIN agency_memberships m ON m.account_id=a.agency_id
WHERE m.ended_at IS NULL AND m.is_administrator ON CONFLICT DO NOTHING;
CREATE TABLE subscription_requests (
    id text PRIMARY KEY,
    owner_id text NOT NULL REFERENCES accommodation_owner(id),
    agency_id text NOT NULL REFERENCES agency_organizations(id),
    subscription_id text REFERENCES owner_subscriptions(id),
    subscription_revision text,
    operation text NOT NULL CHECK (operation IN ('RENEW','CHANGE')),
    plan_code text NOT NULL REFERENCES subscription_plans(code),
    months integer CHECK (months IN (1,3,6,12)),
    quoted_amount bigint NOT NULL CHECK (quoted_amount >= 0),
    status text NOT NULL CHECK (status IN ('PENDING_AGENCY','FORWARDED_TO_ADMIN','ACTIVATED','REJECTED','CANCELLED')),
    revision text NOT NULL,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    forwarded_by text,
    forwarded_at timestamptz,
    forward_note text CHECK (char_length(forward_note) BETWEEN 1 AND 500),
    decided_by text,
    decided_at timestamptz,
    reject_reason text CHECK (char_length(reject_reason) BETWEEN 1 AND 500),
    agreed_amount bigint CHECK (agreed_amount >= 0),
    CONSTRAINT subscription_requests_operation_months CHECK ((operation = 'RENEW') = (months IS NOT NULL)),
    CHECK ((subscription_id IS NULL) = (subscription_revision IS NULL)),
    CHECK (operation = 'RENEW' OR subscription_id IS NOT NULL),
    CHECK ((forwarded_by IS NULL) = (forwarded_at IS NULL)),
    CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CHECK ((status IN ('PENDING_AGENCY','FORWARDED_TO_ADMIN')) = (decided_at IS NULL)),
    CHECK (status NOT IN ('FORWARDED_TO_ADMIN','ACTIVATED') OR forwarded_at IS NOT NULL),
    CHECK ((status = 'ACTIVATED') = (agreed_amount IS NOT NULL)),
    CHECK ((status = 'REJECTED') = (reject_reason IS NOT NULL))
);
CREATE INDEX subscription_requests_owner ON subscription_requests(owner_id, created_at DESC);
CREATE INDEX subscription_requests_agency ON subscription_requests(agency_id, created_at DESC);
CREATE TABLE subscription_request_properties (
    request_id text NOT NULL REFERENCES subscription_requests(id),
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    is_open boolean NOT NULL,
    PRIMARY KEY (request_id, accommodation_id)
);
-- One open request per property: a second "Chốt gói" waits until the first is decided or withdrawn.
CREATE UNIQUE INDEX subscription_request_one_open ON subscription_request_properties(accommodation_id) WHERE is_open;
CREATE TABLE subscription_request_options (
    request_id text NOT NULL REFERENCES subscription_requests(id),
    option_code text NOT NULL REFERENCES subscription_plans(code),
    PRIMARY KEY (request_id, option_code)
);

-- Owner decision 2026-10-29 (T25 trial): every Owner gets one free 30-day trial with the Business scope. The TRIAL plan is
-- a contract-style combo (no limits of its own, no price, never for sale): each trial states its own limits, and its
-- 0 VND is the subscription's agreed_amount. owner_trials is the once-per-Owner ledger; its primary key is the backstop.
-- A paid plan replaces the trial at activation (SubscriptionTerm); no remaining trial days are carried over.
CREATE TABLE owner_trials (
    owner_id text PRIMARY KEY REFERENCES accommodation_owner(id),
    subscription_id text NOT NULL REFERENCES owner_subscriptions(id),
    granted_at timestamptz NOT NULL
);
INSERT INTO subscription_plans(code) VALUES ('TRIAL');
INSERT INTO subscription_plan_versions(id,plan_code,name,kind,property_limit,room_limit,staff_limit,available,description) VALUES
 ('trial-v1','TRIAL','Dùng thử','COMBO',NULL,NULL,NULL,false,'30 ngày dùng thử đầy đủ chức năng của gói Business, miễn phí, mỗi chủ cơ sở một lần.');
-- TRIAL scope is resolved from the current Business composition at read time, never copied here.

-- Production gets its first subscriptions here, so nobody may be locked out on release: every Owner with a live hotel
-- starts a trial now that covers all its live hotels. Its contract limits are the Business room and staff allowance,
-- raised to what the Owner already runs, and one property per live hotel it owns. An Owner with no live hotel gets
-- nothing and stays eligible for the trial on its first hotel. The statements are separate because the sub-statements
-- of one data-modifying CTE cannot see each other's rows.
INSERT INTO owner_subscriptions(id,owner_id,plan_code,revision,contract_property_limit,contract_room_limit,contract_staff_limit,
                                updated_by,updated_at,actor_type,configured,months,agreed_amount,starts_at,expires_at)
SELECT gen_random_uuid()::text,u.owner_id,'TRIAL',gen_random_uuid()::text,
       least(100000,u.properties),least(100000,greatest(100,u.rooms)),least(100000,greatest(50,u.staff)),
       'system',now(),'SYSTEM',true,1,0,now(),now() + interval '720 hours'
FROM (SELECT a.owner_id,count(*) AS properties,
             coalesce(sum((SELECT count(*) FROM rooms r WHERE r.accommodation_id=a.id AND r.is_active)),0) AS rooms,
             coalesce(sum((SELECT count(*) FROM accommodation_staffs s WHERE s.accommodation_id=a.id AND s.is_active)),0) AS staff
      FROM accommodations a WHERE a.deleted_at IS NULL GROUP BY a.owner_id) u;
INSERT INTO subscription_properties(accommodation_id,subscription_id)
SELECT a.id,s.id FROM accommodations a JOIN owner_subscriptions s ON s.owner_id=a.owner_id
WHERE a.deleted_at IS NULL AND s.plan_code='TRIAL';
INSERT INTO owner_trials(owner_id,subscription_id,granted_at)
SELECT owner_id,id,starts_at FROM owner_subscriptions WHERE plan_code='TRIAL';
INSERT INTO subscription_assignment_history(id,subscription_id,actor_id,snapshot,occurred_at)
SELECT gen_random_uuid()::text,s.id,s.updated_by,
       to_jsonb(s)||jsonb_build_object('accommodationIds',(SELECT jsonb_agg(accommodation_id ORDER BY accommodation_id)
                                                          FROM subscription_properties WHERE subscription_id=s.id),
                                       'optionCodes',(SELECT jsonb_agg(option_code ORDER BY option_code)
                                                      FROM subscription_selected_options WHERE subscription_id=s.id)),
       s.updated_at
FROM owner_subscriptions s WHERE s.plan_code='TRIAL';

-- Owner decision 2026-10-29 (Q38, final): a plan belongs to the Owner, not to a hotel. An Owner has exactly one
-- subscription, which covers its hotels up to the plan's property limit. This replaces the earlier text above that let an
-- Owner hold several subscriptions, that stacked a paid plan behind the trial, and that let a change keep the current
-- period. The backfill above already made one trial per Owner, so the constraint applies to every existing row.
-- The plain owner index is superseded by the unique one.
DROP INDEX owner_subscriptions_owner;
ALTER TABLE owner_subscriptions ADD CONSTRAINT owner_subscriptions_one_per_owner UNIQUE (owner_id);
-- A purchase either renews the same plan (new months follow the current period) or changes it (the old plan ends and the
-- new one starts at activation at its full price, a trial included). Both buy months, so months is never empty; operation
-- records which of the two the server derived. The request still names the subscription it saw, and a first purchase
-- (no subscription yet) is a RENEW with none.
ALTER TABLE subscription_requests DROP CONSTRAINT subscription_requests_operation_months;
ALTER TABLE subscription_requests ALTER COLUMN months SET NOT NULL;

-- GOI-review 2: an Owner's non-deleted hotels belong to one organization (NULL is a distinct assignment).
-- Refuse inconsistent history; never silently move existing customers. Deleted hotels retain their historic Agency.
DO $owner_agency$
BEGIN
    IF EXISTS (
        SELECT owner_id FROM accommodations WHERE deleted_at IS NULL GROUP BY owner_id
        HAVING count(DISTINCT agency_id) + CASE WHEN count(*) FILTER (WHERE agency_id IS NULL) > 0 THEN 1 ELSE 0 END > 1
    ) THEN
        RAISE EXCEPTION 'PROPERTY_OWNER_AGENCY_MISMATCH: non-deleted hotels of an Owner have different Agency organizations';
    END IF;
END;
$owner_agency$;

-- GOI-review 1: the sanctioned Apple review Owner has Business for ten years in its existing single plan slot.
-- The earlier trial backfill supplies the slot and coverage. Keep its once-only trial ledger, replace its scope/term,
-- and record the same ADMIN/configured assignment shape as Admin activation; months stays in the allowed catalog set.
DO $demo_business$
DECLARE
    previous_revision text;
    demo_subscription text;
BEGIN
    SELECT s.id,s.revision INTO demo_subscription,previous_revision
    FROM owner_subscriptions s JOIN accommodations a ON a.owner_id=s.owner_id
    WHERE s.owner_id='stayflow-demo-owner' AND a.id='stayflow-demo-hotel' AND a.code='STAYFLOWDEMO' AND a.deleted_at IS NULL;
    IF demo_subscription IS NULL THEN RETURN; END IF;

    UPDATE owner_subscriptions SET plan_code='BUSINESS',revision=gen_random_uuid()::text,
        contract_property_limit=NULL,contract_room_limit=NULL,contract_staff_limit=NULL,
        updated_by='migration:GOI-review-1',updated_at=now(),actor_type='ADMIN',configured=true,
        months=12,agreed_amount=0,starts_at=now(),expires_at=now()+interval '10 years',expiry_reminded_for=NULL
    WHERE id=demo_subscription;
    DELETE FROM subscription_selected_options WHERE subscription_id=demo_subscription;
    INSERT INTO subscription_assignment_history(id,subscription_id,actor_id,snapshot,occurred_at)
    SELECT gen_random_uuid()::text,s.id,s.updated_by,
           to_jsonb(s)||jsonb_build_object('previousRevision',previous_revision,
               'accommodationIds',(SELECT jsonb_agg(accommodation_id ORDER BY accommodation_id)
                                   FROM subscription_properties WHERE subscription_id=s.id),
               'optionCodes',(SELECT jsonb_agg(option_code ORDER BY option_code)
                              FROM subscription_selected_options WHERE subscription_id=s.id)),s.updated_at
    FROM owner_subscriptions s WHERE s.id=demo_subscription;
END;
$demo_business$;

-- Unified login identity: one email is one login (one password, one OTP) that may hold several roles.
-- Owner, Staff and Agency stay separate accounts and sessions; they link to the identity that owns the credential.
-- The identity email is the normalized email shared by every account linked to it. Admin keeps its own credential.
LOCK TABLE accommodation_owner, auth_staff_credentials, agency_accounts IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE auth_login_identities (
    id text PRIMARY KEY,
    email text NOT NULL,
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT auth_login_identities_email_key UNIQUE (email),
    CONSTRAINT auth_login_identities_email_check CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
    CONSTRAINT auth_login_identities_hash_check CHECK (btrim(password_hash) <> '')
);

-- Existing accounts that shared an email now share one identity. Their passwords may differ; the identity keeps the
-- password of the account changed most recently (greatest updated_at), then Owner before Staff before Agency, then the
-- lowest account id. Owner and Agency have no dedicated password timestamp, so updated_at is the closest recorded signal.
CREATE TEMPORARY TABLE login_identity_accounts ON COMMIT DROP AS
SELECT 'OWNER' AS kind, 1 AS rank, o.id AS subject_id, lower(btrim(o.email)) AS email, o.password_hash,
       o.created_at, o.updated_at
FROM accommodation_owner o
UNION ALL
SELECT 'STAFF', 2, s.id, lower(btrim(s.email)), c.password_hash, c.created_at, c.updated_at
FROM auth_staff_credentials c
JOIN accommodation_staffs s ON s.id = c.staff_id AND s.accommodation_id = c.accommodation_id
UNION ALL
SELECT 'AGENCY', 3, a.id, lower(btrim(a.email)), a.password_hash, a.created_at, a.updated_at
FROM agency_accounts a;

DO $$
DECLARE
    differing integer;
BEGIN
    SELECT count(*) INTO differing FROM (
        SELECT email FROM login_identity_accounts GROUP BY email HAVING count(DISTINCT password_hash) > 1
    ) shared;
    IF differing > 0 THEN
        RAISE NOTICE '% login emails had different passwords across accounts; each keeps the most recently changed one', differing;
    END IF;
END $$;

INSERT INTO auth_login_identities(id, email, password_hash, created_at, updated_at)
SELECT gen_random_uuid()::text, email, password_hash, created_at, updated_at
FROM (
    SELECT DISTINCT ON (email) email, password_hash, updated_at,
           min(created_at) OVER (PARTITION BY email) AS created_at
    FROM login_identity_accounts
    ORDER BY email, updated_at DESC, rank, subject_id
) winners;

ALTER TABLE accommodation_owner ADD COLUMN login_identity_id text;
UPDATE accommodation_owner o SET login_identity_id = i.id
FROM auth_login_identities i WHERE i.email = lower(btrim(o.email));
ALTER TABLE accommodation_owner
    ALTER COLUMN login_identity_id SET NOT NULL,
    ADD CONSTRAINT accommodation_owner_login_identity_fk FOREIGN KEY (login_identity_id)
        REFERENCES auth_login_identities(id) ON DELETE RESTRICT,
    ADD CONSTRAINT accommodation_owner_login_identity_key UNIQUE (login_identity_id),
    DROP COLUMN password_hash;

ALTER TABLE auth_staff_credentials ADD COLUMN login_identity_id text;
UPDATE auth_staff_credentials c SET login_identity_id = i.id
FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email))
WHERE s.id = c.staff_id AND s.accommodation_id = c.accommodation_id;
ALTER TABLE auth_staff_credentials
    ALTER COLUMN login_identity_id SET NOT NULL,
    ADD CONSTRAINT auth_staff_credentials_login_identity_fk FOREIGN KEY (login_identity_id)
        REFERENCES auth_login_identities(id) ON DELETE RESTRICT,
    ADD CONSTRAINT auth_staff_credentials_login_identity_key UNIQUE (login_identity_id),
    DROP COLUMN password_hash;

-- Authentication owns the Agency credential link; the Agency context keeps profile, status and membership only.
CREATE TABLE auth_agency_credentials (
    agency_account_id text PRIMARY KEY REFERENCES agency_accounts(id) ON DELETE RESTRICT,
    login_identity_id text NOT NULL REFERENCES auth_login_identities(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT auth_agency_credentials_login_identity_key UNIQUE (login_identity_id)
);
INSERT INTO auth_agency_credentials(agency_account_id, login_identity_id, created_at, updated_at)
SELECT a.id, i.id, a.created_at, a.updated_at
FROM agency_accounts a JOIN auth_login_identities i ON i.email = lower(btrim(a.email));
ALTER TABLE agency_accounts DROP COLUMN password_hash;
COMMENT ON TABLE auth_login_identities IS 'One normalized email, one password; Owner, Staff and Agency accounts link to it (0.1.11).';

-- Section: login identity lock order across Authentication, Staff and Agency.
-- Lock the COMPLETE email set before identity rows, then organization/profile rows, then registry/session rows.
-- Sort the actual advisory keys (not email strings), including possible hash collisions.
CREATE FUNCTION lock_login_identity_emails(emails text[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    email_key integer;
BEGIN
    FOR email_key IN SELECT DISTINCT hashtext(lower(btrim(e))) FROM unnest(emails) e
        WHERE e IS NOT NULL ORDER BY 1
    LOOP
        PERFORM pg_advisory_xact_lock(hashtext('login-identity'), email_key);
    END LOOP;
    PERFORM id FROM auth_login_identities WHERE email = ANY (
        ARRAY(SELECT lower(btrim(e)) FROM unnest(emails) e)
    ) ORDER BY id FOR UPDATE;
END $$;

-- INSERT has no existing profile row lock yet. UPDATE/DELETE callers must acquire the complete set
-- BEFORE issuing DML: a row trigger cannot safely acquire a missing lock after PostgreSQL locks OLD.
CREATE FUNCTION lock_new_hotel_login_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM lock_login_identity_emails(ARRAY[NEW.email]);
    RETURN NEW;
END $$;
CREATE TRIGGER accommodation_owner_login_email_lock BEFORE INSERT ON accommodation_owner
FOR EACH ROW EXECUTE FUNCTION lock_new_hotel_login_email();
CREATE TRIGGER accommodation_staffs_login_email_lock BEFORE INSERT ON accommodation_staffs
FOR EACH ROW EXECUTE FUNCTION lock_new_hotel_login_email();

CREATE OR REPLACE FUNCTION synchronize_hotel_login_email() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    kind text := CASE TG_TABLE_NAME WHEN 'accommodation_owner' THEN 'OWNER' ELSE 'STAFF' END;
    emails text[];
    email_key integer;
BEGIN
    IF TG_OP = 'UPDATE' AND lower(btrim(OLD.email)) = lower(btrim(NEW.email)) AND OLD.id = NEW.id THEN
        RETURN NULL;
    END IF;
    emails := CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW.email]
        WHEN 'DELETE' THEN ARRAY[OLD.email] ELSE ARRAY[OLD.email, NEW.email] END;
    FOR email_key IN SELECT DISTINCT hashtext(lower(btrim(e))) FROM unnest(emails) e LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted
                AND mode = 'ExclusiveLock' AND objsubid = 2
                AND classid::bigint = (hashtext('login-identity')::bigint & 4294967295)
                AND objid::bigint = (email_key::bigint & 4294967295)
        ) THEN
            RAISE EXCEPTION 'Lock login emails before modifying hotel profiles' USING ERRCODE = '55000';
        END IF;
    END LOOP;
    IF TG_OP IN ('DELETE', 'UPDATE') THEN
        DELETE FROM hotel_login_emails WHERE subject_type = kind AND subject_id = OLD.id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        INSERT INTO hotel_login_emails(email, subject_type, subject_id)
        VALUES (lower(btrim(NEW.email)), kind, NEW.id);
    END IF;
    RETURN NULL;
END $$;
