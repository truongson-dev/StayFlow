-- PMS navigation shared screen graph (Jev P1-P4), as an expand migration.
-- A graph belonged to one actor and keyed nodes by the exact page hash, so timers, counters and support widgets made
-- every visit a new node and each receptionist relearned the same PMS. Nodes are now screens (route + structural
-- skeleton) shared by every actor of one accommodation on one PMS origin; the exact page hash stays on decisions as
-- the execution guard. Learned targets moved from CSS-only descriptors (css-v1) to ranked semantic strategies that the
-- server rebuilds (target-v2); a record (room card, table row) keeps only its structure, never its room or guest text.
-- The new shape lives in its own pmsautomation_navigation_* tables beside the old pmsautomation_runs, _nodes, _edges,
-- _decisions and _transitions, which the previous backend keeps using unchanged while both run on this database.
-- Old learned data uses the retired keys and descriptors and is never read by the new backend; a later contract
-- release drops the old tables.

-- Reading recipes (Jev P4). Jev learns once per hotel and PMS origin how to read the catalog: per section the goal,
-- the screen its route starts from, the screen it arrives on, how that screen is read, and the learned edges between
-- them (copied, so a relearned edge does not change a confirmed recipe). A person who may onboard the PMS confirms a
-- draft by its hash; it then replaces the active recipe. A recipe run is bound to the active version it started with,
-- and the server answers its decisions from that recipe without a model. At most one draft and one active recipe
-- per scope; a replaced active recipe is retired, kept while runs refer to it.
CREATE TABLE pmsautomation_recipes (
    scope_key text NOT NULL CHECK (scope_key ~ '^[0-9a-f]{64}$'),
    version integer NOT NULL CHECK (version >= 1),
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    origin text NOT NULL CHECK (length(origin) <= 300),
    status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
    body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object' AND octet_length(body::text) <= 1000000),
    body_hash text NOT NULL CHECK (body_hash ~ '^[0-9a-f]{64}$'),
    learned_by_type text NOT NULL CHECK (learned_by_type IN ('OWNER','STAFF')),
    learned_by_id text NOT NULL,
    learned_at timestamptz NOT NULL DEFAULT now(),
    confirmed_by_type text CHECK (confirmed_by_type IN ('OWNER','STAFF')),
    confirmed_by_id text,
    confirmed_at timestamptz,
    PRIMARY KEY (scope_key, version),
    CHECK ((status = 'DRAFT') = (confirmed_at IS NULL)),
    CHECK ((confirmed_at IS NULL) = (confirmed_by_type IS NULL) AND (confirmed_at IS NULL) = (confirmed_by_id IS NULL))
);
CREATE UNIQUE INDEX pmsautomation_recipes_one_draft ON pmsautomation_recipes(scope_key) WHERE status = 'DRAFT';
CREATE UNIQUE INDEX pmsautomation_recipes_one_active ON pmsautomation_recipes(scope_key) WHERE status = 'ACTIVE';
CREATE INDEX pmsautomation_recipes_accommodation ON pmsautomation_recipes(accommodation_id);

-- Runs: the actor owns its run and its idempotency key; scope_key names the shared graph. `expect` is what the goal
-- screen shows (records, columns, labels a caller reads there); the goal check and the Judge weigh the observed screen
-- against it, and a free-text goal has none. A recipe run names the recipe version it reads by.
CREATE TABLE pmsautomation_navigation_runs (
    id text PRIMARY KEY,
    scope_key text NOT NULL CHECK (scope_key ~ '^[0-9a-f]{64}$'),
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    actor_type text NOT NULL CHECK (actor_type IN ('OWNER','STAFF')),
    actor_id text NOT NULL,
    origin text NOT NULL,
    goal text NOT NULL CHECK (length(goal) BETWEEN 1 AND 1000),
    expect jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(expect) = 'array' AND jsonb_array_length(expect) <= 12),
    request_id text NOT NULL,
    model_calls integer NOT NULL DEFAULT 0 CHECK (model_calls >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    outcome text CHECK (outcome IN ('REACHED','EXHAUSTED','LIMIT','CANCELLED','UNAVAILABLE')),
    recipe_version integer,
    CONSTRAINT pmsautomation_navigation_runs_actor_request UNIQUE (accommodation_id, actor_type, actor_id, request_id),
    CONSTRAINT pmsautomation_navigation_runs_recipe
        FOREIGN KEY (scope_key, recipe_version) REFERENCES pmsautomation_recipes(scope_key, version)
);
CREATE INDEX pmsautomation_navigation_runs_scope ON pmsautomation_navigation_runs(scope_key);
-- Retention: runs (with their decisions and transitions, indexed by run_id) are purged by age.
CREATE INDEX pmsautomation_navigation_runs_created ON pmsautomation_navigation_runs(created_at);

-- Screens of one shared graph.
CREATE TABLE pmsautomation_navigation_nodes (
    scope_key text NOT NULL CHECK (scope_key ~ '^[0-9a-f]{64}$'),
    screen text NOT NULL CHECK (screen ~ '^[0-9a-f]{64}$'),
    route text NOT NULL CHECK (length(route) <= 2000),
    skeleton jsonb NOT NULL CHECK (jsonb_typeof(skeleton) = 'array'),
    description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scope_key, screen)
);
-- Several controls may lead from one screen to another; each learned target is its own edge.
CREATE TABLE pmsautomation_navigation_edges (
    scope_key text NOT NULL,
    source text NOT NULL,
    target text NOT NULL,
    locator_key text NOT NULL CHECK (locator_key ~ '^[0-9a-f]{64}$'),
    action_kind text NOT NULL CHECK (action_kind IN ('CLICK','HOVER')),
    frame_id integer NOT NULL CHECK (frame_id >= 0),
    ref text NOT NULL CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    locator text NOT NULL CHECK (length(locator) BETWEEN 1 AND 16000),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scope_key, source, target, locator_key),
    FOREIGN KEY (scope_key, source) REFERENCES pmsautomation_navigation_nodes(scope_key, screen),
    FOREIGN KEY (scope_key, target) REFERENCES pmsautomation_navigation_nodes(scope_key, screen),
    CHECK (source <> target)
);

-- Decisions keep the exact page hashes (source/target) and the screens they were taken on. A learning run also asks
-- which offered column, label or control shows one field of a reading recipe (FIELD).
-- Action tickets (Jev P2): a Guard YES returns a random ticket; only its hash and expiry are stored. A Judge must
-- present the live ticket of the Guard that approved the same action on the same page, and records that Guard; only
-- that Guard's judged transition can be learned.
CREATE TABLE pmsautomation_navigation_decisions (
    id text PRIMARY KEY,
    run_id text NOT NULL REFERENCES pmsautomation_navigation_runs(id),
    request_id text NOT NULL,
    identity text NOT NULL CHECK (identity ~ '^[0-9a-f]{64}$'),
    kind text NOT NULL CHECK (kind IN ('EXPLORE','FRONTIER','GUARD','JUDGE','GOAL','RECOVER','DESCRIBE','FIELD')),
    source text NOT NULL CHECK (source ~ '^[0-9a-f]{64}$'),
    target text CHECK (target ~ '^[0-9a-f]{64}$'),
    source_screen text NOT NULL CHECK (source_screen ~ '^[0-9a-f]{64}$'),
    target_screen text CHECK (target_screen ~ '^[0-9a-f]{64}$'),
    frame_id integer CHECK (frame_id >= 0),
    ref text CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    action_kind text,
    locator text CHECK (length(locator) BETWEEN 1 AND 16000),
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','READY','FAILED')),
    answer text,
    probability double precision CHECK (probability BETWEEN 0 AND 1),
    ticket_hash text CHECK (ticket_hash ~ '^[0-9a-f]{64}$'),
    ticket_expires_at timestamptz,
    guard_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id, request_id),
    UNIQUE (id, run_id),
    CHECK ((status = 'READY') = (answer IS NOT NULL AND probability IS NOT NULL)),
    CHECK ((ref IS NULL) = (frame_id IS NULL)),
    CHECK (kind NOT IN ('GUARD','JUDGE') OR ref IS NOT NULL),
    CHECK (kind <> 'JUDGE' OR target IS NOT NULL),
    CHECK ((target IS NULL) = (target_screen IS NULL)),
    CONSTRAINT pmsautomation_navigation_decisions_action_kind
        CHECK ((ref IS NULL AND action_kind IS NULL) OR (ref IS NOT NULL AND action_kind IN ('CLICK','HOVER'))),
    CONSTRAINT pmsautomation_navigation_decisions_ticket
        CHECK ((ticket_hash IS NULL) = (ticket_expires_at IS NULL) AND (ticket_hash IS NULL OR kind = 'GUARD')),
    CONSTRAINT pmsautomation_navigation_decisions_guard CHECK ((kind = 'JUDGE') = (guard_id IS NOT NULL)),
    CONSTRAINT pmsautomation_navigation_decisions_guard_run
        FOREIGN KEY (guard_id, run_id) REFERENCES pmsautomation_navigation_decisions(id, run_id)
);
CREATE UNIQUE INDEX pmsautomation_navigation_decisions_ticket_hash ON pmsautomation_navigation_decisions(ticket_hash)
    WHERE ticket_hash IS NOT NULL;
CREATE INDEX pmsautomation_navigation_decisions_guard ON pmsautomation_navigation_decisions(guard_id)
    WHERE guard_id IS NOT NULL;

-- Transitions record learned screen edges; a learned transition always carries its target descriptor.
CREATE TABLE pmsautomation_navigation_transitions (
    id text PRIMARY KEY,
    run_id text NOT NULL REFERENCES pmsautomation_navigation_runs(id),
    request_id text NOT NULL,
    identity text NOT NULL CHECK (identity ~ '^[0-9a-f]{64}$'),
    source text NOT NULL CHECK (source ~ '^[0-9a-f]{64}$'),
    target text NOT NULL CHECK (target ~ '^[0-9a-f]{64}$'),
    action_kind text NOT NULL DEFAULT 'CLICK' CHECK (action_kind IN ('CLICK','HOVER')),
    frame_id integer NOT NULL CHECK (frame_id >= 0),
    ref text NOT NULL CHECK (ref ~ '^(f[0-9]+)?e[0-9]+$'),
    locator text NOT NULL CHECK (length(locator) BETWEEN 1 AND 16000),
    guard_id text NOT NULL UNIQUE,
    judge_id text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id, request_id),
    FOREIGN KEY (guard_id, run_id) REFERENCES pmsautomation_navigation_decisions(id, run_id),
    FOREIGN KEY (judge_id, run_id) REFERENCES pmsautomation_navigation_decisions(id, run_id),
    CHECK (source <> target)
);
COMMENT ON COLUMN pmsautomation_navigation_transitions.source IS 'Source screen of the learned edge.';
COMMENT ON COLUMN pmsautomation_navigation_transitions.target IS 'Target screen of the learned edge.';
