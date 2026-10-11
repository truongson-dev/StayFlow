package com.diid.stayflow.authorization

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.sql.Connection
import java.sql.DriverManager
import java.sql.SQLException
import java.util.UUID

/** Real v0.0.0 baseline and v0.1.0 upgrade contracts in isolated schemas; never migrates the shared public schema. */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("migration")
class AuthorizationMigrationTest {
    private val url = System.getenv("AUTH_TEST_DATABASE_URL")
    private val user = System.getenv("AUTH_TEST_DATABASE_USERNAME")
    private val password = System.getenv("AUTH_TEST_DATABASE_PASSWORD")
    private val schema = "authz_migration_" + UUID.randomUUID().toString().replace("-", "")
    private lateinit var connection: Connection

    @BeforeEach fun createSchema() {
        connection = DriverManager.getConnection(url, user, password)
        connection.createStatement().use { it.execute("create schema $schema") }
        connection.createStatement().use { it.execute("set search_path to $schema") }
    }

    @AfterEach fun removeSchema() {
        if (::connection.isInitialized) {
            connection.use { c ->
                c.createStatement().use { it.execute("drop schema if exists $schema cascade") }
            }
        }
    }

    private fun migrate(target: String = "0.1.0"): Int =
        Flyway
            .configure()
            .dataSource(url, user, password)
            .schemas(schema)
            .defaultSchema(schema)
            .createSchemas(false)
            .locations("classpath:db/migration")
            .target(target)
            .load()
            .migrate()
            .migrationsExecuted

    private fun assertHistory() {
        assertEquals(
            "0.0.0,0.1.0",
            text(
                "select string_agg(version, ',' order by installed_rank) from flyway_schema_history where version is not null and success",
            ),
        )
        assertEquals(2L, count("select count(*) from flyway_schema_history where version is not null"))
        assertEquals(-1362809792L, count("select checksum from flyway_schema_history where version='0.0.0'"))
    }

    private fun execute(
        sql: String,
        vararg values: Any?,
    ) = connection.prepareStatement(sql).use { statement ->
        values.forEachIndexed { index, value -> statement.setObject(index + 1, value) }
        statement.executeUpdate()
    }

    private fun count(sql: String): Long =
        connection.createStatement().use { statement ->
            statement.executeQuery(sql).use { rows ->
                assertTrue(rows.next())
                rows.getLong(1)
            }
        }

    private fun text(sql: String): String =
        connection.createStatement().use { statement ->
            statement.executeQuery(sql).use { rows ->
                assertTrue(rows.next())
                rows.getString(1)
            }
        }

    private fun tableSnapshot(
        table: String,
        orderBy: String,
    ): String = text("select coalesce(json_agg(r order by $orderBy)::text, '[]') from $table r")

    private fun rejected(
        state: String,
        sql: String,
        vararg values: Any?,
    ) {
        val failure = assertThrows(SQLException::class.java) { execute(sql, *values) }
        assertEquals(state, failure.sqlState)
    }

    private fun seedStaff() {
        execute(
            """insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at)
            values ('owner','owner@example.test','test-credential','Owner',now(),now())""",
        )
        execute(
            """insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at)
            values ('hotel','owner','Hotel','H','hotel','active',now(),now())""",
        )
        execute(
            """insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at)
            values ('staff','hotel','staff@example.test','Staff',now(),now())""",
        )
    }

    private fun seedAccess() {
        seedStaff()
        execute(
            """insert into authorization_staff_access(staff_id,accommodation_id,created_at,updated_at)
            values ('staff','hotel',now(),now())""",
        )
    }

    private fun assertCatalog() {
        assertEquals(110L, count("select count(*) from authorization_permissions"))
        assertEquals(4L, count("select count(*) from authorization_permissions where not staff_assignable"))
        assertEquals(
            "authorization.delegation.update,property.accommodation.create,property.accommodation.resume,property.accommodation.suspend",
            text("select string_agg(code, ',' order by code) from authorization_permissions where not staff_assignable"),
        )
        assertEquals(5L, count("select count(*) from authorization_role_templates"))
        assertEquals(106L, count("select count(*) from authorization_role_template_permissions where role_code = 'manager'"))
        assertEquals(57L, count("select count(*) from authorization_role_template_permissions where role_code = 'receptionist'"))
        assertEquals(22L, count("select count(*) from authorization_role_template_permissions where role_code = 'housekeeper'"))
        assertEquals(48L, count("select count(*) from authorization_role_template_permissions where role_code = 'accountant'"))
        assertEquals(29L, count("select count(*) from authorization_role_template_permissions where role_code = 'storekeeper'"))
        assertEquals(0L, count("select count(*) from authorization_permissions where not is_active"))
        assertEquals(
            "reservation.qr.generate,reservation.reservation.read,reservation.reservation.update",
            text(
                "select string_agg(code, ',' order by code) from authorization_permissions where " +
                    "domain_code='reservation' and staff_assignable",
            ),
        )
    }

    private val emptySnapshot = """{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}"""
    private val historyInsert = """insert into authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
        values (?,'hotel','staff','OWNER','owner','baseline-contract-test',?::jsonb,?::jsonb,?,now())"""

    @Test fun `fresh database applies both versions and installs the final schema and catalog`() {
        assertEquals(2, migrate())
        assertCatalog()
        assertHistory()
        assertEquals(
            85L,
            count(
                "select count(*) from information_schema.tables where table_schema='$schema' and " +
                    "table_type='BASE TABLE' and table_name<>'flyway_schema_history'",
            ),
        )
        assertEquals(145L, count("select count(*) from pg_constraint where contype='f' and connamespace='$schema'::regnamespace"))
        for (table in listOf(
            "authorization_staff_access",
            "authorization_staff_roles",
            "authorization_staff_permissions",
            "authorization_staff_delegations",
            "authorization_changes",
        )) {
            assertEquals(0L, count("select count(*) from $table"))
        }
    }

    @Test fun `upgrade grants the operational read catalog to templates without implicit staff grants`() {
        migrate()
        seedAccess()
        execute("insert into authorization_staff_roles values ('staff','hotel','housekeeper')")
        execute("insert into authorization_staff_permissions values ('staff','hotel','task.task.claim')")
        val operational = "('authorization','communication','configuration','property','reservation','staff','task')"

        fun reads(
            role: String,
            domains: String,
        ) = count(
            "select count(*) from authorization_permissions p where p.is_active and p.staff_assignable and p.code like '%.read' " +
                "and p.domain_code in $domains and not exists (select 1 from authorization_role_template_permissions t " +
                "where t.role_code='$role' and t.permission_code=p.code)",
        )
        for (role in listOf("manager", "receptionist", "housekeeper")) assertEquals(0L, reads(role, operational))
        // Accountant and storekeeper never join task pools, so they hold every operational read except Task.
        val withoutTask = "('authorization','communication','configuration','property','reservation','staff')"
        for (role in listOf("accountant", "storekeeper")) {
            assertEquals(0L, reads(role, withoutTask))
            assertEquals(
                0L,
                count(
                    "select count(*) from authorization_role_template_permissions where role_code='$role' and permission_code like 'task.%'",
                ),
            )
        }
        // Money, guest data and stock reads follow each role's duties instead of the shared catalog.
        assertEquals(
            0L,
            count(
                "select count(*) from authorization_role_template_permissions where role_code='housekeeper' " +
                    "and permission_code similar to '(guest|pricing|billing|finance|inventory|einvoice)\\.%'",
            ),
        )
        assertEquals(0, migrate())
        assertEquals("task.task.claim", text("select permission_code from authorization_staff_permissions where staff_id='staff'"))
        assertEquals(0L, count("select revision from authorization_staff_access where staff_id='staff'"))
    }

    @Test fun `role templates and compatibility arrays never create implicit staff grants`() {
        migrate()
        seedStaff()
        assertEquals("{}", text("select role_codes::text from accommodation_staffs where id='staff'"))
        assertEquals("{}", text("select permission_codes::text from accommodation_staffs where id='staff'"))
        execute(
            "update accommodation_staffs set role_codes=ARRAY['manager'], permission_codes=ARRAY['property.room.read'] where id='staff'",
        )
        assertEquals(0L, count("select count(*) from authorization_staff_access"))
        execute(
            "insert into authorization_staff_access(staff_id,accommodation_id,created_at,updated_at) values ('staff','hotel',now(),now())",
        )
        execute("insert into authorization_staff_roles values ('staff','hotel','manager')")
        assertEquals(0L, count("select count(*) from authorization_staff_permissions"))
        execute("insert into authorization_staff_permissions values ('staff','hotel','property.room.read')")
        assertEquals("property.room.read", text("select permission_code from authorization_staff_permissions where staff_id='staff'"))
        assertEquals(0L, count("select count(*) from authorization_staff_delegations"))
        assertEquals(0L, count("select count(*) from authorization_changes"))
        assertEquals(0L, count("select revision from authorization_staff_access where staff_id='staff'"))
    }

    @Test fun `membership catalog references reject unknown codes and restrict referenced catalog deletion`() {
        migrate()
        seedAccess()
        rejected("23503", "insert into authorization_staff_roles values ('staff','hotel','unknown-role')")
        rejected("23503", "insert into authorization_staff_permissions values ('staff','hotel','unknown.permission')")
        rejected("23503", "insert into authorization_staff_delegations values ('staff','hotel','unknown.permission')")
        execute("insert into authorization_staff_roles values ('staff','hotel','housekeeper')")
        rejected("23503", "delete from authorization_role_templates where code='housekeeper'")
        execute("insert into authorization_staff_permissions values ('staff','hotel','property.room.read')")
        rejected("23503", "delete from authorization_permissions where code='property.room.read'")
        assertEquals(1L, count("select count(*) from authorization_staff_permissions"))
    }

    @Test fun `accommodation lifecycle and access revisions enforce database constraints`() {
        migrate()
        seedAccess()
        rejected("23514", "update accommodations set status='unknown-status' where id='hotel'")
        execute("update accommodations set status='suspended' where id='hotel'")
        assertEquals("suspended", text("select status from accommodations where id='hotel'"))
        rejected("23514", "update authorization_staff_access set revision=-1 where staff_id='staff'")
        rejected("23514", historyInsert, "zero-revision", emptySnapshot, emptySnapshot, 0L)
        assertEquals(0L, count("select revision from authorization_staff_access where staff_id='staff'"))
    }

    @Test fun `access roots and all memberships are constrained to the staff accommodation`() {
        migrate()
        seedAccess()
        execute(
            """insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at)
            values ('other','owner','Other','O','hotel','active',now(),now())""",
        )
        rejected("23503", "update authorization_staff_access set accommodation_id='other' where staff_id='staff'")
        rejected("23503", "insert into authorization_staff_roles values ('staff','other','manager')")
        rejected("23503", "insert into authorization_staff_permissions values ('staff','other','property.floor.read')")
        rejected("23503", "insert into authorization_staff_delegations values ('staff','other','property.floor.read')")
        rejected(
            "23503",
            historyInsert.replace("?,'hotel','staff'", "?,'other','staff'"),
            "foreign-history",
            emptySnapshot,
            emptySnapshot,
            1L,
        )
        assertEquals("hotel", text("select accommodation_id from authorization_staff_access where staff_id='staff'"))
    }

    @Test fun `history requires complete snapshots unique revisions and append-only persistence`() {
        migrate()
        seedAccess()
        rejected("23514", historyInsert, "bad-before", "{}", emptySnapshot, 1L)
        rejected("23514", historyInsert, "bad-after", emptySnapshot, "{}", 1L)
        rejected(
            "23514",
            historyInsert,
            "bad-type",
            """{"role_codes":null,"permission_codes":[],"delegatable_permission_codes":[]}""",
            emptySnapshot,
            1L,
        )
        execute(historyInsert, "history", emptySnapshot, emptySnapshot, 1L)
        rejected("P0001", "update authorization_changes set action='changed' where id='history'")
        rejected("P0001", "delete from authorization_changes where id='history'")
        rejected("23505", historyInsert, "duplicate-revision", emptySnapshot, emptySnapshot, 1L)
        rejected("23503", "delete from accommodation_staffs where id='staff'")
        assertEquals(1L, count("select count(*) from authorization_changes"))
    }

    @Test fun `upgrade and rerun preserve explicit access catalog edits and audit`() {
        assertEquals(1, migrate("0.0.0"))
        seedAccess()
        execute("insert into authorization_staff_roles values ('staff','hotel','manager')")
        execute("insert into authorization_staff_permissions values ('staff','hotel','property.room.read')")
        execute("update authorization_staff_access set revision=1 where staff_id='staff'")
        execute(historyInsert, "history", emptySnapshot, emptySnapshot, 1L)
        execute("insert into authorization_staff_delegations values ('staff','hotel','property.room.read')")
        execute("update authorization_role_templates set name='Local manager label' where code='manager'")

        fun accessSnapshot() =
            mapOf(
                "roles" to tableSnapshot("authorization_staff_roles", "staff_id, accommodation_id, role_code"),
                "permissions" to tableSnapshot("authorization_staff_permissions", "staff_id, accommodation_id, permission_code"),
                "delegations" to tableSnapshot("authorization_staff_delegations", "staff_id, accommodation_id, permission_code"),
                "access" to tableSnapshot("authorization_staff_access", "staff_id"),
            )
        val beforeAccess = accessSnapshot()
        val beforeHistory = text("select row_to_json(c)::text from authorization_changes c where id='history'")
        assertEquals(1, migrate())
        assertEquals(beforeAccess, accessSnapshot())
        assertEquals(0, migrate())
        assertEquals(beforeAccess, accessSnapshot())
        assertCatalog()
        assertEquals("Local manager label", text("select name from authorization_role_templates where code='manager'"))
        assertEquals(beforeHistory, text("select row_to_json(c)::text from authorization_changes c where id='history'"))
        assertHistory()
    }

    @Test fun `upgrade preserves baseline Admin and Agency platform authorization`() {
        assertEquals(1, migrate("0.0.0"))
        assertEquals(1L, count("select count(*) from flyway_schema_history"))
        assertEquals(1L, count("select count(*) from information_schema.tables where table_schema='$schema' and table_name='admins'"))
        assertEquals(0L, count("select count(*) from information_schema.tables where table_schema='$schema' and table_name='diops_users'"))
        assertEquals(
            "admins_email_unique,admins_pkey",
            text("select string_agg(conname, ',' order by conname) from pg_constraint where conrelid='$schema.admins'::regclass"),
        )
        assertEquals(
            2L,
            count(
                "select count(*) from information_schema.columns where table_schema='$schema' and " +
                    "table_name='auth_refresh_sessions' and column_name in " +
                    "('revoke_permissions_verified_at','room_activation_verified_at') and " +
                    "data_type='timestamp with time zone' and is_nullable='YES'",
            ),
        )
        seedStaff()
        execute(
            "insert into admins(id,name,email,password_hash,role,created_at,updated_at) " +
                "values('admin','Admin','admin@test','hash','ADMIN',now(),now())",
        )
        execute(
            "insert into agency_accounts(id,name,email,password_hash,created_at,updated_at) " +
                "values('agency','Agency','agency@test','agency-hash',now(),now())",
        )
        rejected(
            "23514",
            "insert into support_tickets(id,code,accommodation_id,sender_type,sender_id,category," +
                "content,status,handling_party,created_at,updated_at) values('t','T','hotel','STAFF'," +
                "'staff','BUG','Content','OPEN','DIOPS',now(),now())",
        )
        execute(
            "insert into support_tickets(id,code,accommodation_id,sender_type,sender_id,category," +
                "content,status,handling_party,created_at,updated_at) values('t','T','hotel','STAFF'," +
                "'staff','BUG','Content','OPEN','ADMIN',now(),now())",
        )
        rejected(
            "23514",
            "insert into support_ticket_messages(id,ticket_id,sender_type,sender_id,content," +
                "created_at) values('m','t','DIOPS','admin','Message',now())",
        )
        execute(
            "insert into support_ticket_messages(id,ticket_id,sender_type,sender_id,content," +
                "created_at) values('m','t','ADMIN','admin','Message',now())",
        )
        assertEquals(21L, count("select count(*) from admin_permissions where is_active"))
        assertEquals(
            "AGENCY_READ_ONLY:5,AGENCY_STANDARD:13,AGENCY_SUPPORT:10",
            text(
                "select string_agg(template_code||':'||n, ',' order by template_code) from (select " +
                    "template_code, count(*) n from admin_permission_template_permissions group by " +
                    "template_code) t",
            ),
        )
        assertEquals(3L, count("select count(*) from admin_permission_templates where is_active and revision=0"))
        assertEquals(0L, count("select count(*) from admin_account_access"))
        execute("insert into admin_account_access(account_id,admin_id,created_at,updated_at) values('admin:admin','admin',now(),now())")
        execute("insert into admin_account_access(account_id,agency_id,created_at,updated_at) values('agency:agency','agency',now(),now())")
        rejected(
            "23514",
            "insert into admin_account_access(account_id,admin_id,agency_id,created_at," +
                "updated_at) values('both','admin','agency',now(),now())",
        )
        rejected("23503", "insert into admin_account_permissions values('agency:agency','unknown.permission')")
        execute("insert into admin_account_permissions values('agency:agency','admin.client.read')")
        rejected("23503", "delete from admins where id='admin'")
        execute(
            "insert into admin_access_changes(id,actor_account_id,target_account_id,action," +
                "before_state,after_state,revision,occurred_at) values('change','admin:admin'," +
                "'agency:agency','grant','[]','[\"admin.client.read\"]',1,now())",
        )
        rejected("P0001", "update admin_access_changes set action='changed' where id='change'")
        rejected("P0001", "delete from admin_access_changes where id='change'")
        rejected(
            "23505",
            "insert into admin_access_changes(id,actor_account_id,target_account_id,action," +
                "before_state,after_state,revision,occurred_at) values('dup','admin:admin'," +
                "'agency:agency','grant','[]','[]',1,now())",
        )

        fun accessSnapshot() =
            mapOf(
                "permissions" to tableSnapshot("admin_account_permissions", "account_id, permission_code"),
                "access" to tableSnapshot("admin_account_access", "account_id"),
            )
        val beforeAccess = accessSnapshot()
        val beforeHistory = text("select row_to_json(c)::text from admin_access_changes c where id='change'")
        assertEquals(1, migrate())
        assertEquals(beforeAccess, accessSnapshot())
        assertEquals(beforeHistory, text("select row_to_json(c)::text from admin_access_changes c where id='change'"))
        assertEquals(0, migrate())
        assertEquals(beforeAccess, accessSnapshot())
        assertHistory()
    }
}
