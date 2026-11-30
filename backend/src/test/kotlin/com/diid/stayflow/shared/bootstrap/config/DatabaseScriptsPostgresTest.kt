package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.model.AgencyResponsibility
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.configuration.domain.model.CashShiftModeValue
import com.diid.stayflow.finance.domain.model.CashShiftSettings
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.subscription.adapter.outbound.persistence.JdbcSubscriptionRepository
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import org.flywaydb.core.Flyway
import org.flywaydb.core.api.FlywayException
import org.flywaydb.core.api.MigrationVersion
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.api.io.TempDir
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.sql.SQLException
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.io.path.listDirectoryEntries
import com.diid.stayflow.finance.domain.model.CashShiftMode as FinanceCashShiftMode

/** Real Flyway upgrades from immutable production history; only synthetic data and disposable schemas. */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("migration")
class DatabaseScriptsPostgresTest {
    @TempDir lateinit var temporary: Path

    private val migrations = Path.of("src/main/resources/db/migration")
    private val baseline = "V0_0_0__create_schema_and_seed_reference_data.sql"
    private val upgrade = "V0_1_0__add_native_pms_and_unify_booking_guests.sql"
    private val schemaContract = Path.of("src/test/resources/db/verify_v0_1_0_schema_contract.sql")
    private val devSeed = Path.of("src/main/resources/db/seeds/V0_1_17__seed_dev_test_data.sql")
    private val devSeedAssertions = Path.of("src/test/resources/db/verify_v0_1_0_dev_seed.sql")
    private val oldData = Path.of("src/test/resources/db/seed_v0_0_0_upgrade.sql")
    private val billingData = Path.of("src/test/resources/db/seed_v0_1_0_upgrade.sql")

    /** The development seed targets the newest schema, so every seed test migrates up to it (Flyway's own "latest"). */
    private val latestSchema = "latest"

    /** Every Flyway version in the migration folder, oldest first: what a database migrated to the latest schema holds. */
    private val shippedVersions: List<String> =
        migrations
            .listDirectoryEntries("V*.sql")
            .map { Regex("""^V(\d+(?:_\d+)*)__.*\.sql$""").matchEntire(it.fileName.toString())!!.groupValues[1].replace('_', '.') }
            .sortedBy { MigrationVersion.fromVersion(it) }

    @Test fun `Admin request notice upgrade preserves Support history and enforces its distinct target`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.33").migrate()
            val owner = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, DEMO_HOTEL)
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                    "('notice-admin','Admin','notice-admin@example.test','hash','test-only',now(),now())",
            )
            jdbc.update(
                "insert into support_tickets(id,code,accommodation_id,sender_type,sender_id,category,content,status," +
                    "handling_party,created_at,updated_at) values ('notice-ticket','TK26-0099',?,'OWNER',?,'BUG','test'," +
                    "'OPEN','ADMIN',now(),now())",
                DEMO_HOTEL,
                owner,
            )
            jdbc.update(
                "insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,created_at,read_at) values " +
                    "('old-notice','notice-admin','old-event','SUPPORT_TICKET_OPENED','Title','Body','notice-ticket',now(),now())",
            )
            val oldColumns = columns(jdbc, "admin_notifications")
            val oldRows = rows(jdbc, "admin_notifications", oldColumns)
            flyway(source, schema, "0.1.34").migrate()
            assertEquals(oldRows, rows(jdbc, "admin_notifications", oldColumns))
            jdbc.update(
                "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) values " +
                    "('notice-agency','Agency','notice-agency@example.test',true,now(),now())",
            )
            jdbc.update(
                "insert into subscription_requests(id,owner_id,agency_id,operation,plan_code,months,quoted_amount,status," +
                    "revision,created_by,created_at,updated_at) values " +
                    "('notice-request',?,'notice-agency','RENEW','PRO',3,100000,'PENDING_AGENCY','r1','fixture',now(),now())",
                owner,
            )

            fun insert(
                kind: String,
                ticket: String?,
                request: String?,
            ) = jdbc.update(
                "insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,subscription_request_id,created_at) " +
                    "values (?,'notice-admin',?,?,'Title','Body',?,?,now())",
                UUID.randomUUID().toString(),
                UUID.randomUUID().toString(),
                kind,
                ticket,
                request,
            )
            assertEquals(1, insert("SUBSCRIPTION_REQUEST_FORWARDED", null, "notice-request"))
            assertEquals(1, insert("SUPPORT_TICKET_REPLIED", "notice-ticket", null))
            for ((kind, ticket, request) in listOf(
                Triple("SUBSCRIPTION_REQUEST_FORWARDED", null, null),
                Triple("SUBSCRIPTION_REQUEST_FORWARDED", "notice-ticket", "notice-request"),
                Triple("SUBSCRIPTION_REQUEST_FORWARDED", null, "missing-request"),
                Triple("SUPPORT_TICKET_OPENED", null, "notice-request"),
                Triple("SUPPORT_TICKET_OPENED", "notice-ticket", "notice-request"),
            )) {
                assertThrows(DataIntegrityViolationException::class.java) { insert(kind, ticket, request) }
            }
            flyway(source, schema, "0.1.34").validate()
        }

    @Test fun `Admin upgrade restores forwarded history for active Admins while preserving a later decision and read state`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.33").migrate()
            val owner = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, DEMO_HOTEL)
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,is_active,created_at,updated_at) values " +
                    "('restore-active','Active','restore-active@example.test','hash','test-only',true,now(),now())," +
                    "('restore-inactive','Inactive','restore-inactive@example.test','hash','test-only',false,now(),now())",
            )
            jdbc.update(
                "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) values " +
                    "('restore-agency','Agency Name','restore-agency@example.test',true,now(),now())",
            )
            jdbc.update(
                "insert into subscription_requests(id,owner_id,agency_id,operation,plan_code,months,quoted_amount,status," +
                    "revision,created_by,created_at,updated_at,forwarded_by,forwarded_at,decided_by,decided_at,reject_reason) values " +
                    "('restore-forwarded',?,'restore-agency','RENEW','PRO',3,100000,'REJECTED','r1',?," +
                    "now()-interval '1 day',now(),'member',now()-interval '1 hour','admin',now(),'Declined')",
                owner,
                owner,
            )
            jdbc.update(
                "insert into subscription_request_properties(request_id,accommodation_id,is_open) values ('restore-forwarded',?,false)",
                DEMO_HOTEL,
            )
            jdbc.update(
                "insert into subscription_requests(id,owner_id,agency_id,operation,plan_code,months,quoted_amount,status," +
                    "revision,created_by,created_at,updated_at,decided_by,decided_at) values " +
                    "('restore-cancelled',?,'restore-agency','RENEW','PRO',3,100000,'CANCELLED','r2',?,now(),now(),?,now())",
                owner,
                owner,
                owner,
            )
            jdbc.update(
                "insert into subscription_request_properties(request_id,accommodation_id,is_open) values ('restore-cancelled',?,false)",
                DEMO_HOTEL,
            )
            val before = jdbc.queryForMap("select status,revision,forwarded_at from subscription_requests where id='restore-forwarded'")
            flyway(source, schema, "0.1.34").migrate()
            assertEquals(
                before,
                jdbc.queryForMap("select status,revision,forwarded_at from subscription_requests where id='restore-forwarded'"),
            )
            val inbox =
                com.diid.stayflow.notification.adapter.outbound.persistence
                    .JdbcAdminNotificationRepository(jdbc)
            val notice = inbox.page("restore-active", true, null, 10).single()
            assertEquals("restore-forwarded", notice.subscriptionRequestId)
            assertEquals("subscription-request:restore-forwarded:forwarded", notice.eventId)
            assertEquals("Agency Name", notice.params["agencyName"])
            assertEquals(3, (notice.params["months"] as Number).toInt())
            assertEquals(before["forwarded_at"], java.sql.Timestamp.from(notice.createdAt))
            assertEquals(0L, inbox.unreadCount("restore-inactive"))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from admin_notifications where subscription_request_id='restore-cancelled'",
                    Int::class.java,
                ),
            )
            assertTrue(inbox.markRead("restore-active", notice.id, Instant.now()))
            assertFalse(
                inbox.enqueue(
                    com.diid.stayflow.notification.domain.model.AdminNotification.enqueue(
                        "duplicate",
                        "restore-active",
                        notice.eventId,
                        notice.kind,
                        "Duplicate",
                        "Duplicate",
                        null,
                        null,
                        Instant.now(),
                        subscriptionRequestId = "restore-forwarded",
                    ),
                ),
            )
            assertEquals(0L, inbox.unreadCount("restore-active"))
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from admin_notifications where admin_id='restore-active'", Int::class.java),
            )
        }

    @Test fun `combo discount metadata starts empty and accepts only a discounted term below 100 percent`() =
        withDatabase { source, schema, jdbc ->
            // The column comes with the 0.1.32 price revision; the revision test pins the amounts it publishes.
            flyway(source, schema, latestSchema).migrate()
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from subscription_plan_prices where discount_bps is not null", Int::class.java),
            )
            assertEquals(
                1,
                jdbc.update("update subscription_plan_prices set discount_bps=500 where plan_version_id='pro-v1' and months=3"),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_plan_prices set discount_bps=10000 where plan_version_id='pro-v1' and months=3")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_plan_prices set discount_bps=500 where plan_version_id='pro-v1' and months=1")
            }
        }

    @Test fun `catalog revision bundles management features at approved prices for new and existing Starter and Pro`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.31").migrate()
            // Include an Admin-edited non-round price and an unavailable item: both remain valid catalog entries.
            jdbc.update("update subscription_plan_prices set amount=852123 where plan_version_id='base-v1' and months=3")
            jdbc.update("update subscription_plan_versions set available=false where plan_code='AI_ASSISTANT' and is_current")
            jdbc.update(
                "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) values ('price-revision-agency','Agency','price-revision@example.test',true,now(),now())",
            )
            jdbc.update(
                "update owner_subscriptions set plan_code='STARTER',agreed_amount=299000,contract_property_limit=null,contract_room_limit=null,contract_staff_limit=null where id=(select id from owner_subscriptions order by id limit 1)",
            )
            jdbc.update(
                """insert into subscription_requests
                (id,owner_id,agency_id,operation,plan_code,months,quoted_amount,status,revision,created_by,created_at,updated_at)
                select 'price-revision-request',o.id,a.id,'RENEW','STARTER',3,852000,'PENDING_AGENCY','before','fixture',now(),now()
                from accommodation_owner o cross join agency_organizations a limit 1""",
            )
            assertEquals(1, jdbc.queryForObject("select count(*) from subscription_requests", Int::class.java))
            val retainedTables = listOf("owner_subscriptions", "subscription_assignment_history", "subscription_requests", "owner_trials")
            val retained = retainedTables.associateWith { jdbc.queryForList("select * from $it order by 1") }
            assertTrue(retained.getValue("owner_subscriptions").any { it["agreed_amount"] == 299000L })
            val repository = JdbcSubscriptionRepository(jdbc)
            val oldCatalog =
                requireNotNull(
                    TransactionTemplate(DataSourceTransactionManager(source)).execute { transaction ->
                        // The current reader expects discount metadata. Roll back the temporary column before migrating.
                        jdbc.execute("alter table subscription_plan_prices add column discount_bps integer")
                        transaction.setRollbackOnly()
                        repository.catalog()
                    },
                )
            val existing = repository.subscriptions(null).first { it.planCode == "STARTER" }
            val previous = jdbc.queryForList("select * from subscription_plan_versions where is_current order by plan_code")
            val prices = jdbc.queryForList("select * from subscription_plan_prices order by plan_version_id,months")
            flyway(source, schema, latestSchema).migrate()
            retainedTables.forEach { assertEquals(retained[it], jdbc.queryForList("select * from $it order by 1"), it) }
            previous.forEach { old ->
                val oldId = old.getValue("id")
                val code = old.getValue("plan_code")
                val current = jdbc.queryForMap("select * from subscription_plan_versions where plan_code=? and is_current", code)
                if (code == "TRIAL") {
                    assertEquals(old, current)
                } else {
                    assertFalse(oldId == current.getValue("id"))
                    assertEquals((old.getValue("revision") as Int) + 1, current["revision"])
                    val preserved = listOf("plan_code", "name", "kind", "property_limit", "room_limit", "staff_limit", "available")
                    preserved.forEach { assertEquals(old[it], current[it], "$code:$it") }
                    assertEquals(
                        old + ("is_current" to false),
                        jdbc.queryForMap("select * from subscription_plan_versions where id=?", oldId),
                    )
                    listOf("entitlements" to "permission_code", "components" to "component_code").forEach { (table, column) ->
                        val sql = "select $column from subscription_plan_$table where plan_version_id=? order by $column"
                        val oldValues = jdbc.queryForList(sql, String::class.java, oldId).toSet()
                        val added =
                            if (table == "components" && code in setOf("STARTER", "PRO")) {
                                setOf("PMS_SYNC", "SERVICES_STOCK", "FINANCE_INVOICING")
                            } else {
                                emptySet()
                            }
                        assertEquals(
                            oldValues + added,
                            jdbc.queryForList(sql, String::class.java, current.getValue("id")).toSet(),
                            "$code:$table",
                        )
                    }
                    prices.filter { it["plan_version_id"] == oldId }.forEach { price ->
                        val amount = price.getValue("amount") as Long
                        val approved =
                            when (code) {
                                "STARTER" -> mapOf(1 to 349000L, 3 to 995000L, 6 to 1885000L, 12 to 3476000L)
                                "PRO" -> mapOf(1 to 649000L, 3 to 1850000L, 6 to 3505000L, 12 to 6464000L)
                                else -> emptyMap()
                            }
                        assertEquals(
                            approved[price.getValue("months") as Int] ?: amount * 2,
                            jdbc.queryForObject(
                                "select amount from subscription_plan_prices where plan_version_id=? and months=?",
                                Long::class.java,
                                current.getValue("id"),
                                price.getValue("months"),
                            ),
                        )
                        assertEquals(
                            amount,
                            jdbc.queryForObject(
                                "select amount from subscription_plan_prices where plan_version_id=? and months=?",
                                Long::class.java,
                                oldId,
                                price.getValue("months"),
                            ),
                        )
                    }
                }
            }
            mapOf(
                "STARTER" to listOf(349000L, 995000L, 1885000L, 3476000L),
                "PRO" to listOf(649000L, 1850000L, 3505000L, 6464000L),
                "BUSINESS" to listOf(1180000L, 3364000L, 6372000L, 11752000L),
            ).forEach { (code, expected) ->
                assertEquals(
                    expected,
                    jdbc.queryForList(
                        "select p.amount from subscription_plan_prices p join subscription_plan_versions v on v.id=p.plan_version_id where v.plan_code=? and v.is_current order by p.months",
                        Long::class.java,
                        code,
                    ),
                )
            }
            val catalog = repository.catalog()
            val pmsPermissions = catalog.single { it.code == "PMS_SYNC" }.permissionCodes
            assertEquals(setOf("property.pms_sync.onboard", "property.pms_sync.realtime"), pmsPermissions)
            val included = setOf("PMS_SYNC", "SERVICES_STOCK", "FINANCE_INVOICING")
            val includedPermissions = catalog.filter { it.code in included }.flatMap { it.permissionCodes }.toSet()
            assertTrue(
                includedPermissions.containsAll(
                    setOf(
                        "inventory.item.manage",
                        "finance.debt.create",
                        "finance.business_day.close",
                        "einvoice.provider.manage",
                        "einvoice.invoice.issue",
                    ),
                ),
            )
            mapOf("STARTER" to 349000L, "PRO" to 649000L).forEach { (code, monthly) ->
                // Existing whole-plan and configured subscriptions gain the included features without rewriting paid agreements.
                listOf(false, true).forEach { configured ->
                    val subscription =
                        existing.copy(
                            planCode = code,
                            configured = configured,
                            optionCodes = emptySet(),
                            optionQuantities = emptyMap(),
                        )
                    val before = SubscriptionSelections.effective(oldCatalog, subscription).permissionCodes
                    assertTrue(before.intersect(pmsPermissions).isEmpty())
                    assertEquals(before + includedPermissions, SubscriptionSelections.effective(catalog, subscription).permissionCodes)
                }
                // A new selection bundles all management features at the published price, with no separate option charge.
                val plan = catalog.single { it.code == code }
                val quote = SubscriptionSelections.quote(catalog, code, plan.componentCodes.toList(), 1)
                assertEquals(code, quote.planCode)
                assertEquals(monthly, quote.amount)
                assertEquals(listOf(code), quote.lines.map { it.code })
                assertTrue(quote.permissionCodes.containsAll(includedPermissions))
                assertFalse("chatbot.chat.use" in quote.permissionCodes)
                assertFalse("analytic.process.monitor" in quote.permissionCodes)
                assertFalse("reporting.analytics.read" in quote.permissionCodes)
            }
            assertEquals(0, flyway(source, schema, latestSchema).migrate().migrationsExecuted)
            flyway(source, schema, latestSchema).validate()
        }

    @Test fun `capacity catalog upgrades production with monthly prices term discounts and quantity constraints`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            val subscriptions = jdbc.queryForList("select * from owner_subscriptions order by id")
            flyway(source, schema, "0.1.12").migrate()
            assertEquals(subscriptions, jdbc.queryForList("select * from owner_subscriptions order by id"))
            val expected =
                mapOf(
                    "CAPACITY_PROPERTY" to listOf(149000L, 425000L, 805000L, 1484000L),
                    "CAPACITY_ROOMS" to listOf(49000L, 140000L, 265000L, 488000L),
                    "CAPACITY_STAFF" to listOf(29000L, 83000L, 157000L, 289000L),
                )
            expected.forEach { (code, prices) ->
                assertEquals(
                    prices,
                    jdbc.queryForList(
                        "select p.amount from subscription_plan_prices p join subscription_plan_versions v on v.id=p.plan_version_id where v.plan_code=? and v.is_current order by p.months",
                        Long::class.java,
                        code,
                    ),
                )
                assertEquals(
                    "CAPACITY",
                    jdbc.queryForObject(
                        "select kind from subscription_plan_versions where plan_code=? and is_current",
                        String::class.java,
                        code,
                    ),
                )
            }
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from subscription_plan_entitlements e join subscription_plan_versions v on v.id=e.plan_version_id where v.kind='CAPACITY'",
                    Int::class.java,
                ),
            )
            val subscription = jdbc.queryForObject("select id from owner_subscriptions limit 1", String::class.java)!!
            jdbc.update(
                "insert into subscription_selected_options(subscription_id,option_code,quantity) values (?,'CAPACITY_ROOMS',3)",
                subscription,
            )
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select quantity from subscription_selected_options where subscription_id=? and option_code='CAPACITY_ROOMS'",
                    Int::class.java,
                    subscription,
                ),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_selected_options set quantity=0 where subscription_id=?", subscription)
            }
            flyway(source, schema, "0.1.12").validate()
        }

    @Test fun `plans that ended before the lock notice existed are marked announced and live plans are not`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            val ids = jdbc.queryForList("select id from owner_subscriptions order by id", String::class.java)
            assertTrue(ids.isNotEmpty())
            jdbc.update(
                "update owner_subscriptions set starts_at=now()-interval '90 days', expires_at=now()-interval '1 day' where id=?",
                ids.first(),
            )
            flyway(source, schema, "0.1.13").migrate()
            val rows =
                jdbc
                    .queryForList(
                        "select id,expires_at,expiry_locked_notified_for from owner_subscriptions",
                    ).associateBy { it["id"] }
            assertEquals(rows.getValue(ids.first())["expires_at"], rows.getValue(ids.first())["expiry_locked_notified_for"])
            ids.drop(1).forEach { assertEquals(null, rows.getValue(it)["expiry_locked_notified_for"], it) }
        }

    @Test fun `debt contact upgrade leaves earlier debts without a contact and bounds what a debt may keep`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.13").migrate()

            fun debt(id: String) =
                jdbc.update(
                    "insert into debts(id,accommodation_id,code,kind,party_name,total,status,created_at,updated_at) " +
                        "values (?,?,?,'AR','Earlier debtor',100000,'OPEN',now(),now())",
                    id,
                    DEMO_HOTEL,
                    id,
                )
            debt("earlier-debt")
            val original = columns(jdbc, "debts")
            val earlier = rows(jdbc, "debts", original)
            assertEquals(1, flyway(source, schema, "0.1.14").migrate().migrationsExecuted)
            assertTrue(columns(jdbc, "debts").containsAll(listOf("contact_name", "contact_phone", "contact_email")))
            val migrated =
                jdbc.queryForMap(
                    "select contact_name,contact_phone,contact_email,party_name,total from debts where id='earlier-debt'",
                )
            assertEquals(listOf(null, null, null), listOf("contact_name", "contact_phone", "contact_email").map { migrated[it] })
            assertEquals("Earlier debtor", migrated["party_name"])
            assertEquals(earlier, rows(jdbc, "debts", original))
            debt("with-contact")
            jdbc.update(
                "update debts set contact_name='Chị Lan',contact_phone='0905 123 456',contact_email='ketoan@abc.vn' where id='with-contact'",
            )
            for ((column, tooLong) in listOf("contact_name" to 161, "contact_phone" to 41, "contact_email" to 255)) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update debts set $column=? where id='with-contact'", "x".repeat(tooLong))
                }
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update debts set $column='' where id='with-contact'")
                }
            }
            flyway(source, schema, "0.1.14").validate()
        }

    @Test fun `task routing snapshots preserve old events and constrain reception causes`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            val before = columns(jdbc, "request_activities")
            val history = rows(jdbc, "request_activities", before)
            assertTrue(history.isNotEmpty())
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(history, rows(jdbc, "request_activities", before))
            assertEquals(0, jdbc.queryForObject("select count(routing_reason) from request_activities", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(routing_threshold_minutes) from request_activities", Int::class.java))
            val id = jdbc.queryForObject("select id from request_activities limit 1", String::class.java)
            jdbc.update(
                "update request_activities set action='escalated',routing_reason='overdue_unclaimed',routing_threshold_minutes=17 where id=?",
                id,
            )
            for (change in listOf(
                "routing_reason='unknown'",
                "routing_reason='no_staff_on_duty'",
                "routing_reason=null",
                "routing_threshold_minutes=0",
                "action='claim'",
            )) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update request_activities set $change where id=?", id)
                }
            }
            jdbc.update("update request_activities set routing_reason='no_staff_on_duty',routing_threshold_minutes=null where id=?", id)
            jdbc.update("update request_activities set action='release',routing_reason='release' where id=?", id)
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `Owner organization migration rejects distinct agencies and null mixed with an agency`() {
        for (other in listOf("org-b", null)) {
            withDatabase { source, schema, jdbc ->
                flyway(source, schema, "0.1.10").migrate()
                seedOwnerAgencyPair(jdbc, other, false)
                val failure = assertThrows(FlywayException::class.java) { flyway(source, schema, "0.1.11").migrate() }
                assertTrue(
                    generateSequence<Throwable>(failure) { it.cause }.any {
                        it.message.orEmpty().contains("PROPERTY_OWNER_AGENCY_MISMATCH")
                    },
                )
                assertEquals(
                    "org-a",
                    jdbc.queryForObject("select agency_id from accommodations where id='agency-hotel-a'", String::class.java),
                )
                assertEquals(other, jdbc.queryForMap("select agency_id from accommodations where id='agency-hotel-b'")["agency_id"])
            }
        }
    }

    @Test fun `Owner organization migration ignores a deleted hotel and preserves its historic agency`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            seedOwnerAgencyPair(jdbc, "org-b", true)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals("org-b", jdbc.queryForObject("select agency_id from accommodations where id='agency-hotel-b'", String::class.java))
        }

    @Test fun `development seed rolls back a split assignment and never assigns a deleted fixture`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, latestSchema).migrate()
            jdbc.run(devSeed)
            jdbc.update("update accommodations set agency_id=null where id='dev-hotel-a'")
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values ('unassigned-sibling','dev-owner-a','Sibling','SIBLING','hotel','active',now(),now())",
            )
            val failure = assertThrows(org.springframework.dao.DataAccessException::class.java) { jdbc.run(devSeed) }
            assertTrue(
                generateSequence<Throwable>(failure) { it.cause }.any {
                    it.message.orEmpty().contains("PROPERTY_OWNER_AGENCY_MISMATCH")
                },
            )
            assertEquals(null, jdbc.queryForMap("select agency_id from accommodations where id='dev-hotel-a'")["agency_id"])
            jdbc.update("update accommodations set deleted_at=now() where id='dev-hotel-a'")
            jdbc.run(devSeed)
            assertEquals(null, jdbc.queryForMap("select agency_id from accommodations where id='dev-hotel-a'")["agency_id"])
        }

    private fun seedOwnerAgencyPair(
        jdbc: JdbcTemplate,
        other: String?,
        deleted: Boolean,
    ) {
        for (id in listOf("org-a", "org-b")) {
            jdbc.update(
                "insert into agency_accounts(id,name,email,password_hash,is_active,created_at,updated_at) " +
                    "values (?,? ,?,'fixture-not-login',true,now(),now())",
                id,
                id,
                "$id@example.test",
            )
        }
        jdbc.update(
            "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                "values ('agency-owner','agency-owner@example.test','fixture-not-login','Owner',now(),now())",
        )
        for ((id, agency) in listOf("agency-hotel-a" to "org-a", "agency-hotel-b" to other)) {
            jdbc.update(
                "insert into accommodations(id,owner_id,agency_id,name,code,type,status,deleted_at,created_at,updated_at) " +
                    "values (?,'agency-owner',?,?,?,'hotel','active',case when ? then now() end,now(),now())",
                id,
                agency,
                id,
                id.uppercase(),
                deleted && id == "agency-hotel-b",
            )
        }
    }

    @Test fun `hotel registry rejects inverted email writes and accepts the ordered lock protocol`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            jdbc.update(
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) values ('lock-identity','lock-owner@example.test','fixture-hash',now(),now())",
            )
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) values ('lock-owner','lock-owner@example.test','lock-identity','Owner',now(),now())",
            )
            val failure =
                assertThrows(org.springframework.dao.UncategorizedDataAccessException::class.java) {
                    jdbc.update("update accommodation_owner set email='lock-changed@example.test' where id='lock-owner'")
                }
            assertEquals("55000", (failure.mostSpecificCause as SQLException).sqlState)
            assertEquals(
                "lock-owner@example.test",
                jdbc.queryForObject("select email from hotel_login_emails where subject_id='lock-owner'", String::class.java),
            )
            val transaction =
                org.springframework.transaction.support.TransactionTemplate(
                    org.springframework.jdbc.datasource
                        .DataSourceTransactionManager(source),
                )
            transaction.executeWithoutResult {
                jdbc.execute("select lock_login_identity_emails(ARRAY['lock-changed@example.test','lock-owner@example.test'])")
                jdbc.update("update accommodation_owner set email='lock-changed@example.test' where id='lock-owner'")
            }
            assertEquals(
                "lock-changed@example.test",
                jdbc.queryForObject("select email from hotel_login_emails where subject_id='lock-owner'", String::class.java),
            )
            transaction.executeWithoutResult {
                jdbc.execute("select lock_login_identity_emails(ARRAY['lock-changed@example.test'])")
                jdbc.update("delete from accommodation_owner where id='lock-owner'")
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from hotel_login_emails where subject_id='lock-owner'", Int::class.java))
        }

    @Test fun `PMS navigation upgrade creates independent directed graph and decision evidence tables`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            flyway(source, schema, "0.1.11").migrate()
            for (table in listOf(
                "pmsautomation_runs",
                "pmsautomation_nodes",
                "pmsautomation_edges",
                "pmsautomation_decisions",
                "pmsautomation_transitions",
            )) {
                assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM $table", Int::class.java))
            }
            val constraints =
                jdbc.queryForList(
                    "SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema=? AND table_name='pmsautomation_edges'",
                    String::class.java,
                    schema,
                )
            assertTrue(constraints.any { it?.contains("pkey") == true })
            assertTrue(constraints.size >= 4)
            for (table in listOf("pmsautomation_edges", "pmsautomation_decisions", "pmsautomation_transitions")) {
                assertTrue(columns(jdbc, table).contains("action_kind"))
                assertTrue(columns(jdbc, table).contains("locator"))
            }
        }

    @Test fun `0_1_30 adds the shared screen graph beside the old navigation tables, which keep working`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, versionBefore("0.1.30")).migrate()
            insertHotelWithProfile(jdbc, "graph-hotel", "EXTERNAL", "2026-11-01T00:00:00Z")
            val scope = "a".repeat(64)
            val page = "b".repeat(64)

            // What the previous backend writes: an old-shaped run, page node and decision.
            fun old(at: Int) {
                jdbc.update(
                    """INSERT INTO pmsautomation_runs(id, scope_key, accommodation_id, actor_type, actor_id, origin, goal,
                    request_id, expires_at) VALUES (?,?,'graph-hotel','STAFF','staff','https://pms.example.test','Rooms',?,
                    now() + interval '1 hour')""",
                    "run-$at",
                    scope,
                    "request-$at",
                )
                jdbc.update("INSERT INTO pmsautomation_nodes(scope_key, state) VALUES (?,?) ON CONFLICT DO NOTHING", scope, page)
                jdbc.update(
                    """INSERT INTO pmsautomation_decisions(id, run_id, request_id, identity, kind, source)
                    VALUES (?,?,'decision',?,'GOAL',?)""",
                    "decision-$at",
                    "run-$at",
                    "c".repeat(64),
                    page,
                )
            }
            old(1)
            assertEquals(1, flyway(source, schema, "0.1.30").migrate().migrationsExecuted)
            // Nothing the previous backend wrote is gone, and it still writes its own shape.
            old(2)
            assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM pmsautomation_decisions", Int::class.java))
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM pmsautomation_nodes", Int::class.java))
            assertFalse(columns(jdbc, "pmsautomation_decisions").contains("source_screen"))
            assertFalse(columns(jdbc, "pmsautomation_runs").contains("recipe_version"))
            // The new shape is its own: screens, decisions taken on a screen (FIELD among them) and recipe runs.
            assertTrue(columns(jdbc, "pmsautomation_navigation_nodes").containsAll(listOf("screen", "route", "skeleton")))
            assertTrue(columns(jdbc, "pmsautomation_navigation_decisions").containsAll(listOf("source_screen", "guard_id")))
            assertTrue(columns(jdbc, "pmsautomation_navigation_runs").containsAll(listOf("expect", "recipe_version")))
            jdbc.update(
                """INSERT INTO pmsautomation_navigation_runs(id, scope_key, accommodation_id, actor_type, actor_id, origin, goal,
                request_id, expires_at) VALUES ('run-new',?,'graph-hotel','STAFF','staff','https://pms.example.test','Rooms',
                'request-1', now() + interval '1 hour')""",
                scope,
            )
            jdbc.update(
                """INSERT INTO pmsautomation_navigation_decisions(id, run_id, request_id, identity, kind, source, source_screen)
                VALUES ('field','run-new','field',?,'FIELD',?,?)""",
                "c".repeat(64),
                page,
                "d".repeat(64),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    """INSERT INTO pmsautomation_navigation_decisions(id, run_id, request_id, identity, kind, source)
                    VALUES ('no-screen','run-new','no-screen',?,'GOAL',?)""",
                    "c".repeat(64),
                    page,
                )
            }
        }

    @Test fun `0_1_30 reading recipes keep one draft and one active recipe per scope and bind runs to a version`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, versionBefore("0.1.30")).migrate()
            assertEquals(1, flyway(source, schema, "0.1.30").migrate().migrationsExecuted)
            insertHotelWithProfile(jdbc, "recipe-hotel", "EXTERNAL", "2026-11-01T00:00:00Z")
            val scope = "a".repeat(64)

            fun recipe(
                version: Int,
                status: String,
            ) = jdbc.update(
                """INSERT INTO pmsautomation_recipes(scope_key, version, accommodation_id, origin, status, body, body_hash,
                learned_by_type, learned_by_id, confirmed_by_type, confirmed_by_id, confirmed_at)
                VALUES (?,?,'recipe-hotel','https://pms.example.test',?,'{}'::jsonb,?,'OWNER','owner',
                CASE WHEN ? THEN NULL ELSE 'OWNER' END, CASE WHEN ? THEN NULL ELSE 'owner' END, CASE WHEN ? THEN NULL ELSE now() END)""",
                scope,
                version,
                status,
                "b".repeat(64),
                status == "DRAFT",
                status == "DRAFT",
                status == "DRAFT",
            )
            recipe(1, "RETIRED")
            recipe(2, "ACTIVE")
            recipe(3, "DRAFT")
            assertThrows(DataIntegrityViolationException::class.java) { recipe(4, "DRAFT") }
            assertThrows(DataIntegrityViolationException::class.java) { recipe(4, "ACTIVE") }
            recipe(4, "RETIRED")
            // A draft is unconfirmed, and a confirmed recipe names who confirmed it.
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("UPDATE pmsautomation_recipes SET confirmed_at=NULL WHERE version=2")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("UPDATE pmsautomation_recipes SET status='ACTIVE' WHERE version=3")
            }

            // A run reads by a recipe version of its own scope only.
            fun run(version: Int) =
                jdbc.update(
                    """INSERT INTO pmsautomation_navigation_runs(id, scope_key, accommodation_id, actor_type, actor_id, origin,
                    goal, request_id, expires_at, recipe_version) VALUES (?,?,'recipe-hotel','OWNER','owner',
                    'https://pms.example.test','Rooms',?, now() + interval '1 hour',?)""",
                    "run-$version",
                    scope,
                    "request-$version",
                    version,
                )
            run(2)
            assertThrows(DataIntegrityViolationException::class.java) { run(9) }
        }

    @Test fun `0_1_31 keeps one PMS catalog sync record per hotel, empty until its next sync`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.30").migrate()
            insertHotelWithProfile(jdbc, "synced-hotel", "EXTERNAL", "2026-11-01T00:00:00Z")
            assertEquals(1, flyway(source, schema, "0.1.31").migrate().migrationsExecuted)
            // The previous backend inserts hotels without the columns; they stay empty.
            insertHotelWithProfile(jdbc, "later-hotel", "EXTERNAL", "2026-11-02T00:00:00Z")
            assertEquals(
                0,
                jdbc.queryForObject("SELECT count(*) FROM accommodations WHERE pms_catalog_synced_at IS NOT NULL", Int::class.java),
            )
            jdbc.update("UPDATE accommodations SET pms_catalog_synced_at=now(), pms_catalog_currency='VND' WHERE id='synced-hotel'")
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("UPDATE accommodations SET pms_catalog_currency=NULL WHERE id='synced-hotel'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("UPDATE accommodations SET pms_catalog_currency='USD' WHERE id='synced-hotel'")
            }
        }

    @Test fun `0_1_32 keeps a navigation run's interruptions in one nullable list, empty for earlier runs`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.31").migrate()
            insertHotelWithProfile(jdbc, "interrupted-hotel", "EXTERNAL", "2026-11-01T00:00:00Z")

            fun run(id: String) =
                jdbc.update(
                    """INSERT INTO pmsautomation_navigation_runs(id, scope_key, accommodation_id, actor_type, actor_id, origin,
                    goal, request_id, expires_at) VALUES (?,?,'interrupted-hotel','OWNER','owner',
                    'https://pms.example.test','Rooms',?, now() + interval '1 hour')""",
                    id,
                    "a".repeat(64),
                    "request-$id",
                )
            run("before")
            assertEquals(1, flyway(source, schema, "0.1.32").migrate().migrationsExecuted)
            // The previous backend inserts runs without the column.
            run("after")

            fun interruptions(id: String) =
                jdbc.queryForObject("SELECT interruptions::text FROM pmsautomation_navigation_runs WHERE id=?", String::class.java, id)
            assertNull(interruptions("before"))
            assertNull(interruptions("after"))
            jdbc.update(
                """UPDATE pmsautomation_navigation_runs SET interruptions='[{"kind":"EXECUTION_FAILED"}]'::jsonb WHERE id='after'""",
            )
            assertNotNull(interruptions("after"))
            for (bad in listOf("{}", "[]", "[" + List(51) { "{}" }.joinToString(",") + "]")) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("UPDATE pmsautomation_navigation_runs SET interruptions=?::jsonb WHERE id='before'", bad)
                }
            }
        }

    @Test fun `0_1_32 keeps the client step numbers a process case applied per person, each once and never negative`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.31").migrate()
            assertEquals(1, flyway(source, schema, "0.1.32").migrate().migrationsExecuted)

            fun applied(
                caseId: String,
                seq: Long,
                actor: String = "guest",
            ) = jdbc.update(
                "INSERT INTO process_case_client_steps(process_id, case_id, actor_id, client_seq, applied_at) VALUES ('p', ?, ?, ?, now())",
                caseId,
                actor,
                seq,
            )
            assertEquals(1, applied("case", 0))
            assertEquals(1, applied("case", 1))
            assertEquals(1, applied("other", 0))
            assertEquals(1, applied("case", 1, "desk"))
            assertThrows(DataIntegrityViolationException::class.java) { applied("case", 1) }
            assertThrows(DataIntegrityViolationException::class.java) { applied("case", -1) }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "INSERT INTO process_case_client_steps(process_id, case_id, actor_id, client_seq, applied_at) VALUES ('p', 'x', 'guest', 0, NULL)",
                )
            }
        }

    @Test fun `0_1_32 makes check-in version 2 the active model, keeps version 1 for its cases and is safe to rerun`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            flyway(source, schema, "0.1.31").migrate()

            fun models() =
                jdbc.queryForList(
                    "select version,is_active,md5(bpmn_file::text) digest from bpmn_processes where id='Process_CheckIn' order by version",
                )
            val before = models()
            assertEquals(listOf(1), before.map { it["version"] })
            assertEquals(listOf(true), before.map { it["is_active"] })
            jdbc.update(
                "insert into diflow_outbox(event_id,client_source,accommodation_id,schema_version,process_id,process_version,case_id," +
                    "sequence,element_id,element_instance_id,lifecycle,occurred_at,attempt_count,next_attempt_at,created_at,updated_at) " +
                    "values ('v1-case-start','stayflow','upgrade-hotel','0.1','Process_CheckIn',1,'v1-case',1," +
                    "'StartEvent_GuestArrives','i1','COMPLETE',now(),0,now(),now(),now())",
            )

            assertEquals(1, flyway(source, schema, "0.1.32").migrate().migrationsExecuted)
            val after = models()
            assertEquals(listOf(1, 2), after.map { it["version"] })
            // The one active version is 2; version 1 is kept byte for byte for the cases it already holds.
            assertEquals(listOf(false, true), after.map { it["is_active"] })
            assertEquals(before.single()["digest"], after.first()["digest"])
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from bpmn_processes where id='Process_CheckIn' and is_active", Int::class.java),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where process_id='Process_CheckIn' and process_version=1",
                    Int::class.java,
                ),
            )
            // Version 2 is the model as written: gateway conditions untouched by Flyway, the new elements in place.
            val v2 =
                jdbc.queryForObject(
                    "select bpmn_file::text from bpmn_processes where id='Process_CheckIn' and version=2",
                    String::class.java,
                )!!
            assertTrue(v2.contains("<bpmn:conditionExpression xsi:type=\"bpmn:tFormalExpression\">" + "$" + "{moreRooms}"))
            assertTrue(v2.contains("<bpmn:conditionExpression xsi:type=\"bpmn:tFormalExpression\">" + "$" + "{selfDeclared}"))
            listOf(
                "Gateway_MoreRooms",
                "Gateway_BackTarget",
                "Event_BackFromApprove",
                "Event_BackFromScan",
                "Event_GuestPresentedQR",
                "Task_InputAndAssignGuests",
            ).forEach { assertTrue(v2.contains("id=\"$it\""), it) }
            listOf("Task_ReceptionistInputInfo", "Task_GuestAccessPWA").forEach { assertFalse(v2.contains("id=\"$it\""), it) }
            // The checkout and guest service models move to version 2 the same way.
            assertEquals(
                listOf(
                    Triple("Process_Checkout", 1, false),
                    Triple("Process_Checkout", 2, true),
                    Triple("Process_GuestServiceRequest", 1, false),
                    Triple("Process_GuestServiceRequest", 2, true),
                ),
                jdbc
                    .queryForList(
                        "select id,version,is_active from bpmn_processes where id in ('Process_Checkout','Process_GuestServiceRequest') " +
                            "order by id,version",
                    ).map { Triple(it["id"] as String, it["version"] as Int, it["is_active"] as Boolean) },
            )
            // A rerun of this section by hand changes nothing: version 2 stays, version 1 stays inactive.
            val upgraded = snapshot(jdbc)
            jdbc.execute(
                Files
                    .readString(migrations.resolve("V0_1_32__pms_navigation_run_interruptions.sql"))
                    .let { it.substring(it.indexOf("-- 0.1.32 (check-in process version 2)")) },
            )
            assertEquals(upgraded, snapshot(jdbc))
            assertEquals(after, models())
        }

    @Test fun `0_1_32 names the kind of case a task reports into, filled both ways while the previous backend still runs`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            flyway(source, schema, "0.1.31").migrate()

            fun task(
                id: String,
                columns: String,
                values: List<Any?>,
                origin: String,
            ) = jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content,status,origin," +
                    "created_at,updated_at,$columns) " +
                    "values (?,'upgrade-hotel','upgrade-room','active','house-keeping','Synthetic','broadcasted',?,now(),now()," +
                    values.joinToString(",") { "?" } + ")",
                id,
                origin,
                *values.toTypedArray(),
            )

            fun event(
                process: String,
                version: Int,
                caseId: String,
            ) = jdbc.update(
                "insert into diflow_outbox(event_id,client_source,accommodation_id,schema_version,process_id,process_version,case_id," +
                    "sequence,element_id,element_instance_id,lifecycle,occurred_at,attempt_count,next_attempt_at,created_at,updated_at) " +
                    "values (?,'stayflow','upgrade-hotel','0.1',?,?,?,1,'e','i','COMPLETE',now(),0,now(),now(),now())",
                "event-$caseId",
                process,
                version,
                caseId,
            )

            fun identity(id: String) =
                jdbc.queryForMap("select case_kind,process_id,process_version,case_id from requests where id=?", id).values.toList()
            // The previous release's rows: process_id, version and case_id, no kind.
            task("before-own", "process_id,process_version,case_id", listOf("Process_StaffTask", 1, "before-own"), "checkout_finalized")
            task("before-co", "process_id,process_version,case_id", listOf("Process_Checkout", 1, "co-before"), "checkout_inspection")
            task("before-guest", "process_id,process_version,case_id", listOf("Process_GuestServiceRequest", 1, "gr-before"), "manual")
            assertEquals(1, flyway(source, schema, "0.1.32").migrate().migrationsExecuted)

            assertEquals(listOf("OWN_WORK", "Process_StaffTask", 1, "before-own"), identity("before-own"))
            assertEquals(listOf("CHECKOUT", "Process_Checkout", 1, "co-before"), identity("before-co"))
            assertEquals(listOf("GUEST_REQUEST", "Process_GuestServiceRequest", 1, "gr-before"), identity("before-guest"))
            // A task with no case stays without a kind.
            assertNull(jdbc.queryForObject("select case_kind from requests where id='upgrade-task'", String::class.java))

            // The new release writes the kind and the case; the trigger fills the process and the version of the case's first event.
            event("Process_Checkout", 2, "co-new")
            event("Process_GuestServiceRequest", 2, "gr-new")
            task("new-own", "case_kind,case_id", listOf("OWN_WORK", "new-own"), "room_status_changed")
            task("new-co", "case_kind,case_id", listOf("CHECKOUT", "co-new"), "checkout_inspection")
            task("new-guest", "case_kind,case_id", listOf("GUEST_REQUEST", "gr-new"), "manual")
            assertEquals(listOf("OWN_WORK", "Process_StaffTask", 1, "new-own"), identity("new-own"))
            assertEquals(listOf("CHECKOUT", "Process_Checkout", 2, "co-new"), identity("new-co"))
            assertEquals(listOf("GUEST_REQUEST", "Process_GuestServiceRequest", 2, "gr-new"), identity("new-guest"))
            // A checkout case opened but not yet drawn (no event) is read from its subject record.
            jdbc.update(
                "insert into process_case_subjects(process_id,subject_id,case_id,process_version,accommodation_id,opened_at) " +
                    "values ('Process_Checkout','room-x','co-opened',1,'upgrade-hotel',now())",
            )
            task("new-co-opened", "case_kind,case_id", listOf("CHECKOUT", "co-opened"), "checkout_inspection")
            assertEquals(listOf("CHECKOUT", "Process_Checkout", 1, "co-opened"), identity("new-co-opened"))

            // The previous release keeps writing only the process: the kind is filled for it.
            task("old-own", "process_id,process_version,case_id", listOf("Process_StaffTask", 1, "old-own"), "scheduled_housekeeping")
            task("old-guest", "process_id,process_version,case_id", listOf("Process_GuestServiceRequest", 2, "gr-old"), "manual")
            assertEquals("OWN_WORK", identity("old-own").first())
            assertEquals("GUEST_REQUEST", identity("old-guest").first())

            // What V0_1_5 and the table already held still holds.
            assertConstraintViolation("23514") { task("bad-kind", "case_kind,case_id", listOf("OTHER", "bad-kind"), "manual") }
            assertConstraintViolation("23514") { task("no-event", "case_kind,case_id", listOf("CHECKOUT", "never-recorded"), "manual") }
            assertConstraintViolation(
                "23514",
            ) { task("foreign-own", "case_kind,case_id", listOf("OWN_WORK", "another-id"), "room_status_changed") }
            assertConstraintViolation("23505") { task("second-guest", "case_kind,case_id", listOf("GUEST_REQUEST", "gr-new"), "manual") }
            assertConstraintViolation(
                "23514",
            ) { task("no-origin", "case_kind,case_id", listOf("GUEST_REQUEST", "gr-new"), "scheduled_housekeeping") }
        }

    @Test fun `onboarding decisions remain isolated and first writer wins under concurrency`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            val repository =
                com.diid.stayflow.authentication.adapter.outbound.persistence
                    .JdbcUserOnboarding(jdbc)
            assertFalse(repository.seen("STAFF", "guide-staff", "MOBILE"))
            val pool = Executors.newFixedThreadPool(4)
            val start = CountDownLatch(1)
            try {
                val jobs =
                    (1..8).map { i ->
                        pool.submit {
                            start.await(5, TimeUnit.SECONDS)
                            val outcome = if (i % 2 == 0) "COMPLETED" else "SKIPPED"
                            repository.finish(
                                "STAFF",
                                "guide-staff",
                                "MOBILE",
                                outcome,
                                java.time.Instant.EPOCH,
                            )
                        }
                    }
                start.countDown()
                jobs.forEach { it.get(10, TimeUnit.SECONDS) }
            } finally {
                pool.shutdownNow()
            }
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM auth_user_onboarding", Int::class.java))
            assertTrue(repository.seen("STAFF", "guide-staff", "MOBILE"))
            assertFalse(repository.seen("STAFF", "another-staff", "MOBILE"))
            assertFalse(repository.seen("OWNER", "guide-staff", "MOBILE"))
            assertFalse(repository.seen("STAFF", "guide-staff", "EXTENSION"))
            val before = jdbc.queryForMap("SELECT outcome, finished_at FROM auth_user_onboarding")
            repository.finish("STAFF", "guide-staff", "MOBILE", "COMPLETED", java.time.Instant.now())
            assertEquals(before, jdbc.queryForMap("SELECT outcome, finished_at FROM auth_user_onboarding"))
            for ((subject, platform, outcome) in listOf(
                Triple("GUEST", "MOBILE", "COMPLETED"),
                Triple("STAFF", "PWA", "COMPLETED"),
                Triple("STAFF", "MOBILE", "STARTED"),
            )) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    repository.finish(subject, "invalid-guide", platform, outcome, java.time.Instant.EPOCH)
                }
            }
        }

    @Test fun `cash book is indexed by hotel and entry time for the analytics range`() =
        withDatabase { source, schema, jdbc ->
            // 0.1.27 serves the free date and time range of the analytics page.
            flyway(source, schema, "0.1.27").migrate()
            assertEquals(
                "(accommodation_id, created_at)",
                jdbc
                    .queryForObject(
                        "select indexdef from pg_indexes where schemaname = current_schema() and indexname = 'cash_entries_created_at'",
                        String::class.java,
                    )!!
                    .substringAfter(" USING btree "),
            )
        }

    @Test fun `app update publication preserves audit and rejects stale writers`() =
        withDatabase { source, schema, jdbc ->
            // 0.1.24 adds the pipeline's destination (action_url) and the dotted-number build rule.
            flyway(source, schema, "0.1.24").migrate()
            val repository =
                com.diid.stayflow.configuration.adapter.outbound.persistence
                    .JdbcAppUpdatePolicies(jdbc)
            val transaction =
                org.springframework.transaction.support.TransactionTemplate(
                    org.springframework.jdbc.datasource
                        .DataSourceTransactionManager(source),
                )
            val policy =
                com.diid.stayflow.configuration.domain.model.AppUpdatePolicy(
                    com.diid.stayflow.configuration.domain.model.ClientPlatform.IOS,
                    "0.1.11",
                    "15",
                    "Test release",
                    true,
                    1,
                    java.time.Instant.parse("2026-10-27T00:00:00Z"),
                )
            transaction.execute { repository.save(policy, 0, "fixture-admin") }
            assertEquals(policy, repository.find(policy.platform))
            transaction.execute { repository.save(policy.copy(published = false, revision = 2), 1, "fixture-admin") }
            assertThrows(com.diid.stayflow.configuration.domain.exception.ConfigurationFailure::class.java) {
                transaction.execute { repository.save(policy.copy(revision = 2), 1, "stale-admin") }
            }
            assertFalse(repository.find(policy.platform)!!.published)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val writers =
                    (1..2).map { writer ->
                        pool.submit(
                            Callable {
                                start.await(5, TimeUnit.SECONDS)
                                try {
                                    transaction.execute { repository.save(policy.copy(revision = 3), 2, "writer-$writer") }
                                    true
                                } catch (_: com.diid.stayflow.configuration.domain.exception.ConfigurationFailure) {
                                    false
                                }
                            },
                        )
                    }
                start.countDown()
                assertEquals(1, writers.count { it.get(10, TimeUnit.SECONDS) })
                assertEquals(3L, repository.find(policy.platform)!!.revision)
            } finally {
                pool.shutdownNow()
            }

            assertEquals(3, jdbc.queryForObject("select count(*) from app_update_policy_history", Int::class.java))
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into app_update_policies(platform,version,build,notes,published,revision,updated_at) values ('INVALID','1.0.0','1','',true,1,now())",
                )
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into app_update_policies(platform,version,build,notes,published,revision,updated_at) values ('ANDROID','1.0.0','build-1','',true,1,now())",
                )
            }
            val shipped =
                policy.copy(
                    platform = com.diid.stayflow.configuration.domain.model.ClientPlatform.EXTENSION,
                    build = "0.1.12.3294",
                    actionUrl = "https://staging.example.test:14000/downloads/stayflow-extension-v0.1.12-rc.4.zip",
                )
            transaction.execute { repository.save(shipped, 0, "release-pipeline") }
            assertEquals(shipped, repository.find(shipped.platform))
            assertEquals(
                shipped.actionUrl,
                jdbc.queryForObject("select action_url from app_update_policy_history where platform='EXTENSION'", String::class.java),
            )
        }

    @Test fun `reservation folios preserve accounting history and support tenant scoped walk-ins without bookings`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.9").migrate()
            val folioColumns = columns(jdbc, "folios")
            val before = rows(jdbc, "folios", folioColumns)
            val chargeColumns = columns(jdbc, "folio_charges")
            val charges = rows(jdbc, "folio_charges", chargeColumns)
            val payments = rows(jdbc, "payments", columns(jdbc, "payments"))
            flyway(source, schema, "0.1.10").migrate()
            assertEquals(before, rows(jdbc, "folios", folioColumns))
            assertEquals(charges, rows(jdbc, "folio_charges", chargeColumns))
            assertEquals(payments, rows(jdbc, "payments", columns(jdbc, "payments")))
            assertEquals(
                "upgrade-folio",
                jdbc.queryForObject(
                    "select folio_id from folio_reservations where accommodation_id='upgrade-hotel' and reservation_id='upgrade-booking-room'",
                    String::class.java,
                ),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from folio_payment_allocations", Int::class.java))
            jdbc.update(
                "insert into reservations(id,accommodation_id,room_id,room_type_id,code,rate_plan,status," +
                    "starts_at,expires_at,checked_in_at) " +
                    "values ('native-stay','upgrade-hotel','upgrade-room','upgrade-type','NATIVE01','DAY','IN_HOUSE',now(),now()+interval '1 day',now())",
            )
            source.connection.use { connection ->
                connection.autoCommit = false
                connection.createStatement().use { sql ->
                    sql.executeUpdate(
                        "insert into folios(id,accommodation_id,primary_reservation_id,status,created_at,updated_at) " +
                            "values ('native-folio','upgrade-hotel','native-stay','OPEN',now(),now())",
                    )
                    sql.executeUpdate(
                        "insert into folio_reservations(accommodation_id,folio_id,reservation_id) " +
                            "values ('upgrade-hotel','native-folio','native-stay')",
                    )
                }
                connection.commit()
            }
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from folios where id='native-folio' and booking_id is null", Int::class.java),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into folio_reservations(accommodation_id,folio_id,reservation_id) " +
                        "values ('upgrade-hotel','upgrade-folio','native-stay')",
                )
            }
            source.connection.use { connection ->
                connection.autoCommit = false
                connection.createStatement().use { sql ->
                    sql.executeUpdate(
                        "insert into folios(id,accommodation_id,primary_reservation_id,status,created_at,updated_at) " +
                            "values ('orphan-folio','upgrade-hotel','active','OPEN',now(),now())",
                    )
                }
                assertThrows(SQLException::class.java) { connection.commit() }
                connection.rollback()
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from folios where id='orphan-folio'", Int::class.java))
            jdbc.update(
                "insert into folio_charge_allocations(accommodation_id,folio_id,charge_id,reservation_id,amount,vat_amount) " +
                    "select accommodation_id,folio_id,id,'upgrade-booking-room',amount,vat_amount from folio_charges where id='upgrade-charge-room'",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update folio_charge_allocations set amount=amount+1 where charge_id='upgrade-charge-room'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update folio_charge_allocations set amount=-1 where charge_id='upgrade-charge-room'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update folio_charges set amount=amount-1,unit_amount=unit_amount-1 where id='upgrade-charge-room'")
            }
        }

    @Test fun `native checkout intent schema isolates tenants retains accepted price and excludes conflicting terminal phases`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            val sql =
                "insert into reservation_checkout_intents(accommodation_id,reservation_id,requested_at,trigger_source," +
                    "inspection_required,original_price,inspection_task_id) values (?,?,now(),?,?,?::jsonb,?)"
            jdbc.update(sql, "upgrade-hotel", "active", "GUEST", true, "{\"baseAmount\":500000}", "upgrade-task")
            assertConstraintViolation("23505") {
                jdbc.update(sql, "upgrade-hotel", "active", "RECEPTION", false, "{}", null)
            }
            assertConstraintViolation("23503") {
                jdbc.update(sql, "empty-hotel", "active", "RECEPTION", false, "{}", null)
            }
            assertConstraintViolation("23503") {
                jdbc.update(sql, "upgrade-hotel", "expired", "GUEST", true, "{}", "missing-task")
            }
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                    "values ('foreign-inspection','empty-hotel','house_keeping','Synthetic inspection','broadcasted','manual',now(),now())",
            )
            assertConstraintViolation("23503") {
                jdbc.update(sql, "upgrade-hotel", "expired", "GUEST", true, "{}", "foreign-inspection")
            }
            assertConstraintViolation("23514") {
                jdbc.update(sql, "upgrade-hotel", "expired", "UNKNOWN", false, "{}", null)
            }
            assertConstraintViolation("23514") {
                jdbc.update(sql, "upgrade-hotel", "expired", "RECEPTION", false, "[]", null)
            }
            assertConstraintViolation("23514") {
                jdbc.update("update reservation_checkout_intents set reviewed_at=now(),review_version=1 where reservation_id='active'")
            }
            assertConstraintViolation("23514") {
                jdbc.update(
                    "update reservation_checkout_intents set review_note='  ',reviewed_at=now(),review_version=1 where reservation_id='active'",
                )
            }
            jdbc.update(
                "update reservation_checkout_intents set review_note='Không thu phí',reviewed_at=now(),review_version=1 where reservation_id='active'",
            )
            jdbc.update("update reservation_checkout_intents set finalized_at=now() where reservation_id='active'")
            assertConstraintViolation("23514") {
                jdbc.update("update reservation_checkout_intents set cancelled_at=now() where reservation_id='active'")
            }
            assertEquals(
                500000L,
                jdbc.queryForObject(
                    "select (original_price->>'baseAmount')::bigint from reservation_checkout_intents where reservation_id='active'",
                    Long::class.java,
                ),
            )
            jdbc.update(sql, "upgrade-hotel", "expired", "RECEPTION", false, "{}", null)
            jdbc.update("update reservation_checkout_intents set cancelled_at=now() where reservation_id='expired'")
            assertConstraintViolation("23514") {
                jdbc.update("update reservation_checkout_intents set finalized_at=now() where reservation_id='expired'")
            }
        }

    @Test fun `consumption origins backfill only proven room references and cannot follow a changing payer`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.9").migrate()
            val journalColumns = columns(jdbc, "billing_service_revenue_entries")
            val journal = rows(jdbc, "billing_service_revenue_entries", journalColumns)
            val invoiceColumns = columns(jdbc, "einvoices")
            val invoices = rows(jdbc, "einvoices", invoiceColumns)
            flyway(source, schema, "0.1.10").migrate()
            assertEquals(journal, rows(jdbc, "billing_service_revenue_entries", journalColumns))
            assertEquals(invoices, rows(jdbc, "einvoices", invoiceColumns))
            assertEquals(
                "upgrade-booking-room",
                jdbc.queryForObject("select origin_reservation_id from folio_charges where id='upgrade-charge-room'", String::class.java),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from billing_service_revenue_entries where origin_reservation_id is not null",
                    Int::class.java,
                ),
            )
            jdbc.update(
                "insert into folio_charge_allocations(accommodation_id,folio_id,charge_id,reservation_id,amount,vat_amount) " +
                    "values ('upgrade-hotel','upgrade-folio','upgrade-charge-room','upgrade-booking-room',250000,0)",
            )
            jdbc.update("update folio_charge_allocations set amount=100000 where charge_id='upgrade-charge-room'")
            assertConstraintViolation("23514") {
                jdbc.update("update folio_charges set origin_reservation_id='active' where id='upgrade-charge-room'")
            }
            assertConstraintViolation("23514") {
                jdbc.update("update folio_charges set origin_reservation_id=null where id='upgrade-charge-room'")
            }
            assertConstraintViolation("23514") {
                jdbc.update("update folio_charges set origin_reservation_id='active' where id='upgrade-charge-service'")
            }
            assertConstraintViolation("23514") {
                jdbc.update("update billing_service_revenue_entries set origin_reservation_id='active'")
            }
            jdbc.update(
                "insert into reservations(id,accommodation_id,status,starts_at,expires_at) " +
                    "values ('foreign-origin','empty-hotel','PENDING',now(),now()+interval '1 day')",
            )
            val chargeSql =
                "insert into folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount," +
                    "origin_reservation_id,created_at,updated_at) " +
                    "values (?,'upgrade-hotel','upgrade-folio','SERVICE','Synthetic service',1,100,100,?,now(),now())"
            assertConstraintViolation("23503") { jdbc.update(chargeSql, "foreign-service", "foreign-origin") }
            jdbc.update(chargeSql, "native-service", "active")
            val entrySql =
                "insert into billing_service_revenue_entries(id,accommodation_id,folio_id,charge_id,amount,vat_amount," +
                    "posted_at,origin_reservation_id) values (?,'upgrade-hotel','upgrade-folio','native-service',100,0,now(),?)"
            assertConstraintViolation("23503") { jdbc.update(entrySql, "foreign-entry", "foreign-origin") }
            jdbc.update(entrySql, "native-entry", "active")
            assertConstraintViolation("23514") {
                jdbc.update("update billing_service_revenue_entries set origin_reservation_id=null where id='native-entry'")
            }
            jdbc.update("update folio_charges set origin_reservation_id=origin_reservation_id where id='native-service'")
            assertEquals(
                "active",
                jdbc.queryForObject("select origin_reservation_id from folio_charges where id='native-service'", String::class.java),
            )
        }

    @Test fun `invoice financial scopes preserve historical documents and enforce one active document per account slice`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            assertEquals(
                "upgrade-folio",
                jdbc.queryForObject("select folio_id from einvoices where id='upgrade-einvoice'", String::class.java),
            )
            val sql =
                "insert into einvoices(id,accommodation_id,code,folio_id,settlement_reservation_id,issue_mode,status,buyer_name," +
                    "serial,base_amount,vat_percent,vat_amount,total,created_at,updated_at) " +
                    "values (?,?,?,?,?,'MANUAL_DRAFT','DRAFT','Synthetic buyer','1C26TYY',100,8,8,108,now(),now())"
            assertConstraintViolation("23505") {
                jdbc.update(sql, "duplicate-shared", "upgrade-hotel", "EIV-DUP", "upgrade-folio", null)
            }
            // A separate room can be invoiced alongside the shared remainder, even with no booking provenance.
            jdbc.update(sql, "separate", "upgrade-hotel", "EIV-SEP", "upgrade-folio", "upgrade-booking-room")
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from einvoices where id='separate' and booking_id is null", Int::class.java),
            )
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'scope-other-booking',accommodation_id,'BK26-0002',booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at from bookings where id='upgrade-booking'",
            )
            assertConstraintViolation("23503") {
                jdbc.update("update einvoices set booking_id='scope-other-booking' where id='separate'")
            }
            jdbc.update("update einvoices set booking_id='upgrade-booking' where id='separate'")
            jdbc.update(sql, "manual-unscoped", "upgrade-hotel", "EIV-MANUAL", null, null)
            jdbc.update("update einvoices set booking_id='scope-other-booking' where id='manual-unscoped'")
            assertConstraintViolation("23505") {
                jdbc.update(sql, "duplicate-separate", "upgrade-hotel", "EIV-DUP-SEP", "upgrade-folio", "upgrade-booking-room")
            }
            assertConstraintViolation("23503") {
                jdbc.update(sql, "foreign-folio", "empty-hotel", "EIV-FOREIGN", "upgrade-folio", "expired")
            }
            assertConstraintViolation("23503") {
                jdbc.update(sql, "nonmember", "upgrade-hotel", "EIV-NONMEMBER", "upgrade-folio", "active")
            }
            assertConstraintViolation("23514") {
                jdbc.update(sql, "missing-folio", "upgrade-hotel", "EIV-MISSING", null, "upgrade-booking-room")
            }
            jdbc.update("update einvoices set status='CANCELLED' where id='separate'")
            jdbc.update(sql, "replacement", "upgrade-hotel", "EIV-REPLACE", "upgrade-folio", "upgrade-booking-room")
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from einvoices where settlement_reservation_id is not null", Int::class.java),
            )
            assertEquals(0, flyway(source, schema, "0.1.10").migrate().migrationsExecuted)
        }

    @Test fun `reservation invoice queue keeps shared and room retries distinct without cross tenant or malformed scope jobs`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            val sql =
                "insert into reservation_invoice_jobs(accommodation_id,folio_id,settlement_key,settlement_reservation_id," +
                    "vat_percent,next_attempt_at,created_at) values (?,?,?,?,?,now(),now())"
            jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "shared", null, null)
            jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "reservation:upgrade-booking-room", "upgrade-booking-room", 8)
            assertConstraintViolation("23505") { jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "shared", null, null) }
            assertConstraintViolation("23503") { jdbc.update(sql, "empty-hotel", "upgrade-folio", "shared", null, null) }
            assertConstraintViolation("23503") {
                jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "reservation:active", "active", 8)
            }
            assertConstraintViolation("23514") { jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "custom", null, 8) }
            assertConstraintViolation("23514") {
                jdbc.update(sql, "upgrade-hotel", "upgrade-folio", "reservation:wrong", "upgrade-booking-room", 8)
            }
            assertConstraintViolation("23514") {
                jdbc.update("update reservation_invoice_jobs set vat_percent=101 where settlement_key='shared'")
            }
            assertConstraintViolation("23514") {
                jdbc.update("update reservation_invoice_jobs set attempts=-1 where settlement_key='shared'")
            }
            jdbc.update("update reservation_invoice_jobs set attempts=attempts+1,next_attempt_at=now()+interval '1 minute'")
            assertEquals(2, jdbc.queryForObject("select count(*) from reservation_invoice_jobs where attempts=1", Int::class.java))
        }

    @Test fun `concurrent charge shrink and allocation cannot commit a plan larger than the revised source`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            assertSourceShrinkSerializesAllocation(
                source,
                jdbc,
                "folio_charges",
                "upgrade-charge-room",
                "folio_charge_allocations",
                "charge_id",
            )
        }

    @Test fun `concurrent receipt shrink and allocation cannot commit funds larger than the revised receipt`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            jdbc.update(
                "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount," +
                    "method,status,created_at,updated_at) " +
                    "values ('allocation-cash','upgrade-hotel',current_date,'IN','ROOM_PAYMENT',100,'CASH','POSTED',now(),now())",
            )
            jdbc.update(
                "insert into payments(id,accommodation_id,folio_id,kind,method,amount,idempotency_key,request_fingerprint,cash_entry_id," +
                    "received_by_actor_type,received_by_actor_id,paid_at,created_at,updated_at) " +
                    "values ('allocation-payment','upgrade-hotel','upgrade-folio','PAYMENT','CASH',100,'allocation-key','fingerprint'," +
                    "'allocation-cash','OWNER','upgrade-owner',now(),now(),now())",
            )
            assertSourceShrinkSerializesAllocation(
                source,
                jdbc,
                "payments",
                "allocation-payment",
                "folio_payment_allocations",
                "payment_id",
            )
        }

    private fun assertSourceShrinkSerializesAllocation(
        source: DriverManagerDataSource,
        jdbc: JdbcTemplate,
        sourceTable: String,
        sourceId: String,
        allocationTable: String,
        sourceColumn: String,
    ) {
        val pool = Executors.newSingleThreadExecutor()
        val attempted = CountDownLatch(1)
        val allocationPid = AtomicInteger()
        try {
            source.connection.use { revising ->
                revising.autoCommit = false
                revising.createStatement().use { sql ->
                    sql.executeUpdate("update $sourceTable set amount=50 where id='$sourceId'")
                    // Validate the revised source while the competing allocation is still uncommitted.
                    // Without a common account lock both transactions could validate stale state and commit.
                    sql.execute("set constraints all immediate")
                }
                val competing =
                    pool.submit(
                        Callable<String?> {
                            source.connection.use { allocating ->
                                allocating.autoCommit = false
                                try {
                                    allocating.createStatement().use { sql ->
                                        sql.execute("set local lock_timeout='15s'")
                                        sql.executeQuery("select pg_backend_pid()").use { result ->
                                            result.next()
                                            allocationPid.set(result.getInt(1))
                                        }
                                        attempted.countDown()
                                        val vat = if (allocationTable == "folio_charge_allocations") ",vat_amount" else ""
                                        val tax = if (vat.isNotEmpty()) ",0" else ""
                                        sql.executeUpdate(
                                            "insert into $allocationTable(accommodation_id,folio_id,$sourceColumn," +
                                                "reservation_id,amount$vat) " +
                                                "values ('upgrade-hotel','upgrade-folio','$sourceId','upgrade-booking-room',80$tax)",
                                        )
                                        sql.execute("set constraints all immediate")
                                    }
                                    allocating.commit()
                                    null
                                } catch (failure: SQLException) {
                                    allocating.rollback()
                                    failure.sqlState
                                }
                            }
                        },
                    )
                assertTrue(attempted.await(10, TimeUnit.SECONDS), "Competing allocation did not start")
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
                var attemptedWrite = false
                while (System.nanoTime() < deadline) {
                    val waiting =
                        jdbc.queryForObject(
                            "select coalesce(wait_event_type='Lock',false) from pg_stat_activity where pid=?",
                            Boolean::class.java,
                            allocationPid.get(),
                        ) == true
                    if (waiting || competing.isDone) {
                        attemptedWrite = true
                        break
                    }
                    Thread.sleep(10)
                }
                assertTrue(attemptedWrite, "Competing allocation neither completed nor reached its database lock")
                revising.commit()
                assertEquals("23514", competing.get(20, TimeUnit.SECONDS), "Oversized allocation must roll back")
            }
            assertEquals(50L, jdbc.queryForObject("select amount from $sourceTable where id=?", Long::class.java, sourceId))
            assertEquals(0, jdbc.queryForObject("select count(*) from $allocationTable", Int::class.java))
        } finally {
            pool.shutdownNow()
            assertTrue(pool.awaitTermination(30, TimeUnit.SECONDS))
        }
    }

    @Test fun `0_1_15 upgrade names the room of every folio charge, refuses a charge without a room, drops the no-show policy`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            flyway(source, schema, "0.1.12").migrate()
            val insert =
                "insert into folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount," +
                    "ref_type,ref_id,created_at,updated_at) values (?,'upgrade-hotel','upgrade-folio',?,'Synthetic',1,100,100,?,?,now(),now())"
            jdbc.update(insert, "fill-service", "SERVICE", null, null)
            jdbc.update(insert, "fill-early", "SURCHARGE", "EARLY_CHECK_IN", "upgrade-booking-room")
            jdbc.update(insert, "fill-extra", "EXTRA", "ROOM_CHECKOUT_EXTRA", "upgrade-booking-room:1")
            jdbc.update(insert, "fill-fee", "CANCELLATION_FEE", "CANCELLATION", "upgrade-booking")
            val amounts = "select id,type,quantity,unit_amount,amount,ref_type,ref_id from folio_charges order by id"
            val before = jdbc.queryForList(amounts)
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values " +
                    "('upgrade-no-show','upgrade-hotel','booking.no_show','{\"charge\":\"FIRST_NIGHT\"}'::jsonb,now(),now())",
            )
            val waiveFee = "booking.booking.waive_fee"
            val waiveGrants = "select count(*) from authorization_role_template_permissions where permission_code=?"
            assertEquals(1, jdbc.queryForObject(waiveGrants, Int::class.java, waiveFee))
            assertTrue(
                jdbc.queryForObject("select count(*) from folio_charges where origin_reservation_id is null", Int::class.java)!! >= 4,
            )
            val sales =
                mapOf(
                    "sale-served" to Triple("SERVED", null, 8),
                    "sale-cancelled" to Triple("CANCELLED", null, 8),
                    "sale-open" to Triple("NEW", null, 8),
                    "sale-booked" to Triple("SERVED", "upgrade-booking", 8),
                )
            sales.entries.forEachIndexed { index, (id, sale) ->
                jdbc.update(
                    "insert into service_orders(id,accommodation_id,code,type,booking_id,customer_name,status,total,vat_percent," +
                        "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                        "values (?,'upgrade-hotel',?,'FNB',?,?,?,1000,?,'OWNER','upgrade-owner',now(),now())",
                    id,
                    "SO26-900$index",
                    sale.second,
                    "Walk-in".takeIf { sale.second == null },
                    sale.first,
                    sale.third,
                )
            }
            flyway(source, schema, "0.1.15").migrate()
            // A past desk sale keeps showing what it collected; one not served yet and a booking order keep their VAT rate.
            assertEquals(
                mapOf("sale-served" to null, "sale-cancelled" to null, "sale-open" to 8, "sale-booked" to 8),
                jdbc
                    .queryForList("select id,vat_percent from service_orders where id like 'sale-%'")
                    .associate { it["id"] to it["vat_percent"] },
            )
            assertEquals(before, jdbc.queryForList(amounts))
            assertEquals(0, jdbc.queryForObject("select count(*) from folio_charges where origin_reservation_id is null", Int::class.java))
            assertEquals(
                setOf("upgrade-booking-room"),
                jdbc
                    .queryForList("select origin_reservation_id from folio_charges where id like 'fill-%'", String::class.java)
                    .toSet(),
            )
            assertConstraintViolation("23502") {
                jdbc.update(insert, "no-room", "SERVICE", null, null)
            }
            // The origin stays immutable once the backfill is over.
            assertThrows(Exception::class.java) {
                jdbc.update("update folio_charges set origin_reservation_id='active' where id='fill-service'")
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from payments where reservation_id is not null", Int::class.java))
            // The no-show policy and the fee waiver are gone; the amounts of older lines above stay.
            assertEquals(0, jdbc.queryForObject("select count(*) from business_policies where key='booking.no_show'", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from authorization_permissions where code=?", Int::class.java, waiveFee))
            assertEquals(0, jdbc.queryForObject(waiveGrants, Int::class.java, waiveFee))
            // Redemptions and sale entries from before start from nothing given up and no VAT shown.
            for ((table, column) in listOf("voucher_redemptions" to "given_up_subtotal", "inventory_service_sale_entries" to "vat_delta")) {
                assertEquals(
                    mapOf("is_nullable" to "NO", "column_default" to "0"),
                    jdbc.queryForMap(
                        "select is_nullable,column_default from information_schema.columns " +
                            "where table_schema=? and table_name=? and column_name=?",
                        schema,
                        table,
                        column,
                    ),
                )
            }
            flyway(source, schema, "0.1.15").validate()
        }

    @Test fun `0_1_16 upgrade leaves a one-room folio exactly as it was and covers its room for both kinds of money`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            flyway(source, schema, "0.1.15").migrate()
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values " +
                    "('upgrade-deposit','upgrade-hotel','booking.deposit','{\"percent\":30}'::jsonb,now(),now())",
            )
            jdbc.update("update bookings set checked_in_at=now() where id='upgrade-booking'")
            val charges =
                "select id,folio_id,type,quantity,unit_amount,amount,vat_percent," +
                    "vat_amount,ref_type,ref_id,origin_reservation_id from folio_charges order by id"
            val folios = "select id,booking_id,status,closed_at from folios order by id"
            val receipts = "select id,folio_id,kind,amount,method from payments order by id"
            val beforeCharges = jdbc.queryForList(charges)
            val beforeFolios = jdbc.queryForList(folios)
            val beforeReceipts = jdbc.queryForList(receipts)
            assertTrue(beforeCharges.isNotEmpty())

            flyway(source, schema, "0.1.16").migrate()

            assertEquals(beforeCharges, jdbc.queryForList(charges))
            assertEquals(beforeFolios, jdbc.queryForList(folios))
            assertEquals(beforeReceipts, jdbc.queryForList(receipts))
            assertEquals(
                setOf("upgrade-charge-room" to "STAY", "upgrade-charge-service" to "SERVICE"),
                jdbc
                    .queryForList("select id,money_kind from folio_charges where id like 'upgrade-charge-%'")
                    .map { it["id"] to it["money_kind"] }
                    .toSet(),
            )
            assertEquals(
                listOf("SERVICE", "STAY"),
                jdbc.queryForList(
                    "select money_kind from folio_reservations where folio_id='upgrade-folio' and reservation_id='upgrade-booking-room' " +
                        "order by money_kind",
                    String::class.java,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from (select 1 from folio_reservations group by reservation_id,money_kind having count(*)>1) d",
                    Int::class.java,
                ),
            )
            assertEquals(
                true,
                jdbc.queryForObject("select folio_locked_at=checked_in_at from bookings where id='upgrade-booking'", Boolean::class.java),
            )
            assertEquals(
                true to 30,
                jdbc.queryForObject(
                    "select (value->>'enabled')::boolean as enabled,(value->>'percent')::int as percent from business_policies " +
                        "where id='upgrade-deposit'",
                ) { row, _ -> row.getBoolean("enabled") to row.getInt("percent") },
            )
            // A booking may now hold a second folio; a line still has to sit on the folio that covers its room.
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) " +
                    "values ('upgrade-second','upgrade-hotel','upgrade-booking','OPEN',now(),now())",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update folio_charges set folio_id='upgrade-second' where id='upgrade-charge-room'")
            }
            flyway(source, schema, "0.1.16").validate()
        }

    private fun seedReservationFinancialUpgrade(
        source: DriverManagerDataSource,
        schema: String,
        jdbc: JdbcTemplate,
    ) {
        flyway(source, schema, "0.0.0").migrate()
        jdbc.run(oldData)
        flyway(source, schema, "0.1.0").migrate()
        jdbc.run(billingData)
        flyway(source, schema, "0.1.10").migrate()
    }

    private fun assertConstraintViolation(
        sqlState: String,
        operation: () -> Unit,
    ) {
        val failure = assertThrows(DataIntegrityViolationException::class.java) { operation() }
        val sqlFailure = generateSequence<Throwable>(failure) { it.cause }.filterIsInstance<SQLException>().first()
        assertEquals(sqlState, sqlFailure.sqlState)
    }

    @Test fun `0_1_17 upgrade gives working receptionists the transfer, keeps a revocation and records each grant`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.16").migrate()
            val transfer = "billing.folio.transfer_receivable"

            fun staff(
                id: String,
                role: String,
                active: Boolean = true,
                permissions: List<String> = listOf("booking.booking.read"),
            ) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,permission_codes," +
                        "created_at,updated_at) values (?,?,?,?,?,?::text[],now(),now())",
                    id,
                    DEMO_HOTEL,
                    "$id@example.test",
                    id,
                    active,
                    permissions.joinToString(",", "{", "}"),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                        "values (?,?,3,now(),now())",
                    id,
                    DEMO_HOTEL,
                )
                jdbc.update("insert into authorization_staff_roles values (?,?,?)", id, DEMO_HOTEL, role)
                permissions.forEach {
                    jdbc.update("insert into authorization_staff_permissions values (?,?,?)", id, DEMO_HOTEL, it)
                }
            }

            fun history(
                target: String,
                revision: Int,
                action: String,
                held: Boolean,
            ) {
                fun state(codes: List<String>) =
                    """{"role_codes":["receptionist"],"permission_codes":""" +
                        codes.joinToString(",", "[", "]") { "\"$it\"" } + ""","delegatable_permission_codes":[]}"""
                jdbc.update(
                    "insert into authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action," +
                        "before_state,after_state,revision,occurred_at) " +
                        "values (?,?,?,'OWNER','owner',?,?::jsonb,?::jsonb,?,now())",
                    "$target-$revision",
                    DEMO_HOTEL,
                    target,
                    action,
                    state(if (held) listOf(transfer) else emptyList()),
                    state(if (held) emptyList() else listOf(transfer)),
                    revision,
                )
            }
            staff("desk", "receptionist")
            jdbc.update("insert into authorization_staff_roles values ('desk',?,'storekeeper')", DEMO_HOTEL)
            jdbc.update("insert into authorization_staff_delegations values ('desk',?,'booking.booking.read')", DEMO_HOTEL)
            staff("revoked", "receptionist", permissions = emptyList())
            history("revoked", 2, "GRANT_PERMISSIONS", held = false)
            history("revoked", 3, "REVOKE_PERMISSIONS", held = true)
            staff("replaced", "receptionist", permissions = emptyList())
            history("replaced", 3, "APPLY_ROLES", held = true)
            staff("suspended", "receptionist", active = false)
            staff("holder", "receptionist", permissions = listOf(transfer))
            staff("store", "storekeeper")

            fun untouched() =
                listOf(
                    "select staff_id,permission_code from authorization_staff_permissions where staff_id = any(?::text[]) order by 1,2",
                    "select staff_id,revision from authorization_staff_access where staff_id = any(?::text[]) order by 1",
                    "select id,revision from authorization_changes where target_staff_id = any(?::text[]) order by 1",
                    "select id,permission_codes::text from accommodation_staffs where id = any(?::text[]) order by 1",
                ).map { jdbc.queryForList(it, "{revoked,replaced,suspended,holder,store}") }
            val before = untouched()

            assertEquals(1, flyway(source, schema, "0.1.17").migrate().migrationsExecuted)

            assertEquals(before, untouched())
            assertEquals(
                listOf("accountant", "manager", "receptionist"),
                jdbc.queryForList(
                    "select role_code from authorization_role_template_permissions where permission_code=? order by role_code",
                    String::class.java,
                    transfer,
                ),
            )
            assertEquals(
                60,
                jdbc.queryForObject(
                    "select count(*) from authorization_role_template_permissions where role_code='receptionist'",
                    Int::class.java,
                ),
            )
            assertEquals(
                listOf(transfer, "booking.booking.read"),
                jdbc.queryForList(
                    "select permission_code from authorization_staff_permissions where staff_id='desk' order by permission_code",
                    String::class.java,
                ),
            )
            assertEquals(
                4,
                jdbc.queryForObject("select revision from authorization_staff_access where staff_id='desk'", Int::class.java),
            )
            assertEquals(
                "{booking.booking.read,$transfer}",
                jdbc.queryForObject("select permission_codes::text from accommodation_staffs where id='desk'", String::class.java),
            )
            assertEquals(
                listOf("booking.booking.read"),
                jdbc.queryForList(
                    "select permission_code from authorization_staff_delegations where staff_id='desk'",
                    String::class.java,
                ),
            )
            val change =
                jdbc.queryForMap(
                    "select actor_type,actor_id,action,revision,before_state::text as before,after_state::text as after " +
                        "from authorization_changes where target_staff_id='desk'",
                )
            assertEquals("SYSTEM", change["actor_type"])
            assertEquals("migration:V0_1_17", change["actor_id"])
            assertEquals("GRANT_PERMISSIONS", change["action"])
            assertEquals(4L, change["revision"])

            fun state(codes: String) =
                """{"role_codes": ["receptionist", "storekeeper"], "permission_codes": [$codes], """ +
                    """"delegatable_permission_codes": ["booking.booking.read"]}"""
            assertEquals(state("\"booking.booking.read\""), change["before"])
            assertEquals(state("\"$transfer\", \"booking.booking.read\""), change["after"])
        }

    @Test fun `0_1_18 upgrade lets the system author a payment and marks no existing debt as personal`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            flyway(source, schema, "0.1.17").migrate()
            payment(jdbc, "upgrade-folio", "system-payment", 100)
            jdbc.update(
                "insert into debts(id,accommodation_id,code,kind,party_name,total,status,created_at,updated_at) " +
                    "values ('upgrade-debt','upgrade-hotel','CN-1','AR','Acme',100,'OPEN',now(),now())",
            )
            val author = "update payments set received_by_actor_type=? where id='system-payment'"
            assertConstraintViolation("23514") { jdbc.update(author, "SYSTEM") }

            assertEquals(1, flyway(source, schema, "0.1.18").migrate().migrationsExecuted)

            jdbc.update(author, "SYSTEM")
            assertConstraintViolation("23514") { jdbc.update(author, "GUEST") }
            assertEquals(
                false,
                jdbc.queryForObject("select personal_contact from debts where id='upgrade-debt'", Boolean::class.java),
            )
        }

    @Test fun `0_1_19 upgrade queues guests of closed bookings and leaves out whoever still owes`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            flyway(source, schema, "0.1.18").migrate()
            closedGuest(jdbc, "cancelled")
            closedBooking(jdbc, "cancelled-booking", "cancelled")
            // The latest closure counts, across a cancel and a no-show.
            closedGuest(jdbc, "twice")
            closedBooking(jdbc, "twice-first", "twice", at = "2026-08-01T00:00:00Z")
            closedBooking(jdbc, "twice-last", "twice", "NO_SHOW")
            // Money paid over: the folio is open, yet nobody owes anything.
            closedGuest(jdbc, "overpaid")
            closedBooking(jdbc, "overpaid-booking", "overpaid", "NO_SHOW")
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) " +
                    "values ('overpaid-folio','upgrade-hotel','overpaid-booking','OPEN',now(),now())",
            )
            payment(jdbc, "overpaid-folio", "overpaid-payment", 300_000)
            // The seeded folio holds 510k of charges; with 10k paid it still owes, as the old no-show fees do.
            closedGuest(jdbc, "owing")
            jdbc.update(
                "update bookings set status='NO_SHOW',no_show_at=?::timestamptz,booker_guest_id='owing' where id='upgrade-booking'",
                CLOSED_AT,
            )
            payment(jdbc, "upgrade-folio", "owing-payment", 10_000)
            val moneyBefore = jdbc.queryForList("select id,amount,folio_id from payments order by id")
            // One owing booking keeps a profile out even beside a closed one.
            closedGuest(jdbc, "partly")
            closedBooking(jdbc, "partly-closed", "partly")
            linkProfile(jdbc, "partly-stay", "partly", "upgrade-booking")
            // A guest due back, one queued sooner or later, one already purged.
            closedGuest(jdbc, "returning")
            closedBooking(jdbc, "returning-closed", "returning")
            closedBooking(jdbc, "returning-live", "returning", "CONFIRMED")
            closedGuest(jdbc, "sooner", purgeAfter = "2026-09-01T02:00:00Z")
            closedBooking(jdbc, "sooner-booking", "sooner")
            closedGuest(jdbc, "later", purgeAfter = "2026-12-01T00:00:00Z")
            closedBooking(jdbc, "later-booking", "later")
            closedGuest(jdbc, "gone", purgedAt = "2026-09-02T00:00:00Z")
            closedBooking(jdbc, "gone-booking", "gone")
            // A person listed on a closed booking somebody else made.
            closedGuest(jdbc, "listed")
            linkProfile(jdbc, "listed-stay", "listed", "cancelled-booking")
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values " +
                    "('retention','upgrade-hotel','guest.identity_retention'," +
                    "'{\"purgeAfterCheckoutHours\":6,\"unusedDeclarationDays\":7}'::jsonb,now(),now())",
            )

            assertEquals(1, flyway(source, schema, "0.1.19").migrate().migrationsExecuted)

            val inSixHours = Instant.parse(CLOSED_AT).plus(Duration.ofHours(6))
            listOf("cancelled", "twice", "overpaid", "listed", "later").forEach { assertEquals(inSixHours, purgeDue(jdbc, it), it) }
            assertEquals(Instant.parse("2026-09-01T02:00:00Z"), purgeDue(jdbc, "sooner"))
            listOf("owing", "partly", "returning", "gone").forEach { assertNull(purgeDue(jdbc, it), it) }
            assertEquals(moneyBefore, jdbc.queryForList("select id,amount,folio_id from payments order by id"))
            assertEquals(0, jdbc.queryForObject("select count(*) from debts", Int::class.java))
            flyway(source, schema, "0.1.19").validate()
        }

    @Test fun `0_1_19 upgrade takes money moved between folios and the default hours`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            flyway(source, schema, "0.1.18").migrate()
            closedGuest(jdbc, "paid")
            jdbc.update(
                "update bookings set status='CANCELLED',cancelled_at=?::timestamptz,booker_guest_id='paid' where id='upgrade-booking'",
                CLOSED_AT,
            )
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) " +
                    "values ('upgrade-second','upgrade-hotel','upgrade-booking','OPEN',now(),now())",
            )
            // Every dong of the 510k charged on the first folio arrived through a transfer from the second.
            payment(jdbc, "upgrade-second", "moved-payment", 510_000)
            jdbc.update(
                "insert into folio_transfers(id,accommodation_id,booking_id,payment_id,from_folio_id,to_folio_id,amount,created_at) " +
                    "values ('moved','upgrade-hotel','upgrade-booking','moved-payment','upgrade-second','upgrade-folio',510000,now())",
            )

            flyway(source, schema, "0.1.19").migrate()

            assertEquals(Instant.parse(CLOSED_AT).plus(Duration.ofHours(24)), purgeDue(jdbc, "paid"))
        }

    private fun closedGuest(
        jdbc: JdbcTemplate,
        id: String,
        purgeAfter: String? = null,
        purgedAt: String? = null,
    ) {
        jdbc.update(
            "insert into guests(id,accommodation_id,code,source,created_at,updated_at) values (?,'upgrade-hotel',?,'DIRECT',now(),now())",
            id,
            "G-$id",
        )
        jdbc.update(
            "insert into guest_common(id,accommodation_id,guest_id,purge_after,purged_at,created_at,updated_at) " +
                "values (?,'upgrade-hotel',?,?::timestamptz,?::timestamptz,now(),now())",
            id,
            id,
            purgeAfter,
            purgedAt,
        )
    }

    private fun closedBooking(
        jdbc: JdbcTemplate,
        id: String,
        booker: String,
        status: String = "CANCELLED",
        at: String = CLOSED_AT,
    ) {
        jdbc.update(
            "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,cancelled_at," +
                "no_show_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                "values (?,'upgrade-hotel',?,?,'DIRECT',?,?::timestamptz,?::timestamptz+interval '1 day'," +
                "?::timestamptz,?::timestamptz,'OWNER','upgrade-owner',now(),now())",
            id,
            "BK-$id",
            booker,
            status,
            at,
            at,
            at.takeIf { status == "CANCELLED" },
            at.takeIf { status == "NO_SHOW" },
        )
    }

    private fun linkProfile(
        jdbc: JdbcTemplate,
        id: String,
        guest: String,
        booking: String,
    ) {
        jdbc.update(
            "insert into guest_common(id,accommodation_id,guest_id,booking_id,role,age_group,nationality,created_at,updated_at) " +
                "values (?,'upgrade-hotel',?,?,'MEMBER','ADULT','VN',now(),now())",
            id,
            guest,
            booking,
        )
    }

    private fun purgeDue(
        jdbc: JdbcTemplate,
        id: String,
    ) = jdbc.queryForObject("select purge_after from guest_common where id=?", Timestamp::class.java, id)?.toInstant()

    private fun payment(
        jdbc: JdbcTemplate,
        folio: String,
        id: String,
        amount: Long,
    ) {
        jdbc.update(
            "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount," +
                "method,status,created_at,updated_at) " +
                "values (?,'upgrade-hotel',current_date,'IN','ROOM_PAYMENT',?,'CASH','POSTED',now(),now())",
            id,
            amount,
        )
        jdbc.update(
            "insert into payments(id,accommodation_id,folio_id,kind,method,amount,idempotency_key,request_fingerprint," +
                "cash_entry_id,received_by_actor_type,received_by_actor_id,paid_at,created_at,updated_at) " +
                "values (?,'upgrade-hotel',?,'PAYMENT','CASH',?,?,'fingerprint',?,'OWNER','upgrade-owner',now(),now(),now())",
            id,
            folio,
            amount,
            id,
            id,
        )
    }

    @Test fun `0_1_21 upgrade turns the payable tick into paid later, invents no money and opens the payable reminders`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.20").migrate()
            jdbc.update(
                "insert into suppliers(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values ('upgrade-supplier','upgrade-hotel','NCC26-0001','Supplier',now(),now())",
            )
            for (
            (id, code, tick, due) in
            listOf(
                listOf("owed", "PN26-0002", true, "current_date + 5"),
                listOf("owed-undated", "PN26-0003", true, "null"),
                listOf("plain", "PN26-0004", false, "null"),
            )
            ) {
                jdbc.update(
                    "insert into inventory_documents(id,accommodation_id,code,type,status,store,supplier_id,document_date,create_ap," +
                        "due_date,total,created_by_actor_type,created_by_actor_id,created_at,updated_at) values " +
                        "(?,'upgrade-hotel',?,'IN','DRAFT','FRONT','upgrade-supplier',current_date,?,$due,30000,'OWNER','upgrade-owner',now(),now())",
                    id,
                    code,
                    tick,
                )
            }
            val cashBefore = jdbc.queryForObject("select count(*) from cash_entries", Int::class.java)

            assertEquals(1, flyway(source, schema, "0.1.21").migrate().migrationsExecuted)

            fun payment(id: String) =
                jdbc.queryForMap("select payment_mode,pay_method,due_date is not null as dated from inventory_documents where id=?", id)
            // The tick becomes paid later with its due date; every other receipt, posted ones included, stays empty.
            assertEquals(mapOf("payment_mode" to "LATER", "pay_method" to null, "dated" to true), payment("owed"))
            assertEquals(mapOf("payment_mode" to "LATER", "pay_method" to null, "dated" to false), payment("owed-undated"))
            assertEquals(mapOf("payment_mode" to null, "pay_method" to null, "dated" to false), payment("plain"))
            assertEquals(mapOf("payment_mode" to null, "pay_method" to null, "dated" to false), payment("upgrade-document"))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from information_schema.columns where table_schema=current_schema() and table_name='inventory_documents' and column_name='create_ap'",
                    Int::class.java,
                ),
            )
            assertEquals(cashBefore, jdbc.queryForObject("select count(*) from cash_entries", Int::class.java))

            // Paid on the spot names its method and no due date; paid later names a supplier and no method; money is needed for either.
            jdbc.update("update inventory_documents set payment_mode='PAID',pay_method='BANK_TRANSFER' where id='plain'")
            assertConstraintViolation("23514") { jdbc.update("update inventory_documents set due_date=current_date where id='plain'") }
            assertConstraintViolation("23514") { jdbc.update("update inventory_documents set pay_method=null where id='plain'") }
            assertConstraintViolation("23514") { jdbc.update("update inventory_documents set pay_method='BARTER' where id='plain'") }
            assertConstraintViolation("23514") { jdbc.update("update inventory_documents set payment_mode='LATER' where id='plain'") }
            assertConstraintViolation("23514") { jdbc.update("update inventory_documents set total=0 where id='plain'") }
            assertConstraintViolation("23514") {
                jdbc.update("update inventory_documents set payment_mode='LATER',pay_method=null where id='upgrade-document'")
            }
            assertConstraintViolation("23514") {
                jdbc.update("update inventory_documents set payment_mode=null where id='plain' and pay_method is not null")
            }
            jdbc.update("update inventory_documents set payment_mode=null,pay_method=null where id='plain'")

            // The cash line of a paid receipt is owned by the receipt; unknown owners stay refused.
            fun cash(
                id: String,
                refType: String,
            ) = jdbc.update(
                "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount,method,status,ref_type," +
                    "ref_id,created_at,updated_at) values (?,'upgrade-hotel',current_date,'OUT','SUPPLIER',30000,'CASH','POSTED',?," +
                    "'plain',now(),now())",
                id,
                refType,
            )
            cash("receipt-cash", "INVENTORY_DOCUMENT")
            assertConstraintViolation("23514") { cash("bogus-cash", "BOGUS") }

            // Payable reminders are remembered per debt and per stage; only open supplier payables with a due date are scanned.
            jdbc.update(
                "insert into debts(id,accommodation_id,code,kind,party_name,total,status,due_date,created_at,updated_at) " +
                    "values ('upgrade-debt','upgrade-hotel','AP26-0001','AP','Supplier',30000,'OPEN',current_date,now(),now())",
            )
            assertEquals(
                mapOf("due_soon_reminded_for" to null, "overdue_reminded_for" to null),
                jdbc.queryForMap("select due_soon_reminded_for,overdue_reminded_for from debts where id='upgrade-debt'"),
            )
            jdbc.update("update debts set due_soon_reminded_for=due_date,overdue_reminded_for=due_date where id='upgrade-debt'")
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from pg_indexes where schemaname=current_schema() and indexname='debts_payable_reminder'",
                    Int::class.java,
                ),
            )

            // The reminder reaches both inboxes without a task, channel, process or ticket.
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) " +
                    "values ('upgrade-staff','upgrade-hotel','upgrade-staff@test','Staff',now(),now())",
            )
            jdbc.update(
                "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,expires_at," +
                    "next_attempt_at,created_at) values ('debt-staff','upgrade-hotel',null,'upgrade-staff','debt-due:1','DEBT_DUE'," +
                    "'Title','Body',now(),now(),now())",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,expires_at," +
                        "next_attempt_at,created_at) values ('debt-task','upgrade-hotel','upgrade-task','upgrade-staff','debt-due:2'," +
                        "'DEBT_DUE','Title','Body',now(),now(),now())",
                )
            }
            val ownerNotice =
                "insert into owner_notifications(id,accommodation_id,owner_id,event_id,kind,title,body,expires_at," +
                    "next_attempt_at,created_at,process_id,ticket_id) values (?,'upgrade-hotel','upgrade-owner',?,?,'t','b'," +
                    "now()+interval '1 day',now(),now(),?,?)"
            jdbc.update(ownerNotice, "debt-owner", "debt-due:1", "DEBT_DUE", null, null)
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(ownerNotice, "debt-owner-process", "debt-due:2", "DEBT_DUE", "process", null)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(ownerNotice, "debt-owner-ticket", "debt-due:3", "DEBT_DUE", null, "ticket")
            }
            assertEquals(0, flyway(source, schema, "0.1.21").migrate().migrationsExecuted)
        }

    @Test fun `0_1_22 upgrade adds the analytics permission to the insights cluster only and indexes the period reads`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.21").migrate()
            val plans = "select count(*) from subscription_plan_entitlements where permission_code = 'reporting.analytics.read'"
            assertEquals(0, jdbc.queryForObject(plans, Int::class.java))
            val grantsBefore = jdbc.queryForObject("select count(*) from authorization_role_template_permissions", Int::class.java)

            assertEquals(1, flyway(source, schema, "0.1.22").migrate().migrationsExecuted)

            // Not staff-assignable: only the Owner and the manager hold it, with no template row or staff grant written.
            assertEquals(
                mapOf("domain_code" to "reporting", "staff_assignable" to false, "is_active" to true),
                jdbc.queryForMap(
                    "select domain_code, staff_assignable, is_active from authorization_permissions where code = 'reporting.analytics.read'",
                ),
            )
            assertEquals(
                grantsBefore,
                jdbc.queryForObject("select count(*) from authorization_role_template_permissions", Int::class.java),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from authorization_staff_permissions where permission_code = 'reporting.analytics.read'",
                    Int::class.java,
                ),
            )
            // Only the Operations insights cluster sells it: Business and Enterprise contain that cluster, Starter and Pro do not.
            assertEquals(
                listOf("OPERATIONS_INSIGHTS"),
                jdbc.queryForList(
                    "select v.plan_code from subscription_plan_entitlements e " +
                        "join subscription_plan_versions v on v.id = e.plan_version_id " +
                        "where e.permission_code = 'reporting.analytics.read'",
                    String::class.java,
                ),
            )
            assertEquals(
                listOf("BUSINESS", "ENTERPRISE"),
                jdbc.queryForList(
                    "select plan_version.plan_code from subscription_plan_components c " +
                        "join subscription_plan_versions plan_version on plan_version.id = c.plan_version_id " +
                        "where c.component_code = 'OPERATIONS_INSIGHTS' and plan_version.is_current order by plan_version.plan_code",
                    String::class.java,
                ),
            )
            assertEquals(
                listOf("guest_common_reservation", "reservations_desk_arrivals"),
                jdbc.queryForList(
                    "select indexname from pg_indexes where schemaname = current_schema() " +
                        "and indexname in ('guest_common_reservation', 'reservations_desk_arrivals') order by indexname",
                    String::class.java,
                ),
            )
            assertEquals(0, flyway(source, schema, "0.1.22").migrate().migrationsExecuted)
        }

    @Test fun `0_1_23 upgrade turns vendor profiles into the external mode and drops the catalog and the stay source`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.22").migrate()
            val at = "2026-10-01T00:00:00Z"
            val hotels = listOf("pms-native" to "StayFlow", "pms-kiotviet" to "KiotViet", "pms-khachsanso" to "KhachSanSo")
            hotels.forEach { (id, profile) -> insertHotelWithProfile(jdbc, id, profile, at) }
            insertRoom(jdbc, "pms-kiotviet")
            insertPmsStay(jdbc, "stay", "pms-kiotviet", "KiotViet")

            assertEquals(1, flyway(source, schema, "0.1.23").migrate().migrationsExecuted)

            assertEquals(
                listOf(
                    mapOf("id" to "pms-khachsanso", "pms_profile_id" to "EXTERNAL"),
                    mapOf("id" to "pms-kiotviet", "pms_profile_id" to "EXTERNAL"),
                    mapOf("id" to "pms-native", "pms_profile_id" to "StayFlow"),
                ),
                jdbc.queryForList("select id,pms_profile_id from accommodations where id like 'pms-%' order by id"),
            )
            // No person changed the hotels, so none of them looks edited.
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from accommodations where id like 'pms-%' and updated_at <> ?::timestamptz",
                    Int::class.java,
                    at,
                ),
            )
            assertNull(jdbc.queryForObject("select to_regclass('pms_profiles')::text", String::class.java))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from information_schema.columns where table_schema = current_schema() " +
                        "and table_name = 'reservation_pms_stays' and column_name = 'pms_source'",
                    Int::class.java,
                ),
            )
            // The provider stay survives and stays addressable by the identity the ingestion uses.
            assertEquals(
                listOf(mapOf("accommodation_id" to "pms-kiotviet", "pms_account_id" to "account", "pms_room_stay_id" to "line")),
                jdbc.queryForList("select accommodation_id,pms_account_id,pms_room_stay_id from reservation_pms_stays where id='stay'"),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into reservation_pms_stays(id,accommodation_id,pms_account_id,pms_booking_id,pms_room_stay_id," +
                        "room_id,created_at,updated_at) values ('duplicate','pms-kiotviet','account','booking','line','room',now(),now())",
                )
            }
            // Only the two modes exist: a vendor name, a mistyped mode, an empty value and NULL are refused.
            listOf("KiotViet", "stayflow", "external", "").forEach { mode ->
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update accommodations set pms_profile_id=? where id='pms-native'", mode)
                }
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update accommodations set pms_profile_id=null where id='pms-native'")
            }
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values ('new-default',?,'New','NEWD','hotel','active',now(),now())",
                DEMO_OWNER,
            )
            assertEquals(
                "StayFlow",
                jdbc.queryForObject("select pms_profile_id from accommodations where id='new-default'", String::class.java),
            )
            assertEquals(0, flyway(source, schema, "0.1.23").migrate().migrationsExecuted)
        }

    @Test fun `0_1_23 upgrade refuses to merge two stays that differed only by their source`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.22").migrate()
            insertHotelWithProfile(jdbc, "ext-hotel", "KiotViet", "2026-10-01T00:00:00Z")
            insertRoom(jdbc, "ext-hotel")
            insertPmsStay(jdbc, "one", "ext-hotel", "KiotViet")
            insertPmsStay(jdbc, "two", "ext-hotel", "KhachSanSo")

            assertThrows(FlywayException::class.java) { flyway(source, schema, "0.1.23").migrate() }

            // The failed migration rolled back whole: nothing was merged or guessed.
            assertEquals("0.1.22", history(jdbc).last())
            assertEquals(2, jdbc.queryForObject("select count(*) from reservation_pms_stays", Int::class.java))
            assertEquals(
                "KiotViet",
                jdbc.queryForObject("select pms_profile_id from accommodations where id='ext-hotel'", String::class.java),
            )
        }

    private fun insertHotelWithProfile(
        jdbc: JdbcTemplate,
        id: String,
        profile: String,
        at: String,
    ) {
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values (?,?,?,?,'hotel','active',?,?::timestamptz,?::timestamptz)",
            id,
            DEMO_OWNER,
            id,
            id,
            profile,
            at,
            at,
        )
    }

    /** Room `room` of the hotel, with the floor, status and type it needs, for tests that link PMS stays to a room. */
    private fun insertRoom(
        jdbc: JdbcTemplate,
        hotel: String,
    ) {
        jdbc.update(
            "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('floor',?,'F','Floor',now(),now())",
            hotel,
        )
        jdbc.update(
            "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('ready',?,'READY','Ready',now(),now())",
            hotel,
        )
        jdbc.update(
            "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                "created_at,updated_at) values ('type',?,'T','Type',1,0,2,0,now(),now())",
            hotel,
        )
        jdbc.update(
            "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                "values ('room',?,'R','type','floor','ready',now(),now())",
            hotel,
        )
    }

    /** A provider stay of the 0.1.22 schema, which still names its source; every one shares account, booking, line and room. */
    private fun insertPmsStay(
        jdbc: JdbcTemplate,
        id: String,
        hotel: String,
        pmsSource: String,
    ) {
        jdbc.update(
            "insert into reservation_pms_stays(id,accommodation_id,pms_source,pms_account_id,pms_booking_id,pms_room_stay_id," +
                "room_id,created_at,updated_at) values (?,?,?,'account','booking','line','room',now(),now())",
            id,
            hotel,
            pmsSource,
        )
    }

    @Test fun `0_1_20 upgrade adds the nullable guest anonymisation marker without touching existing rows`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.19").migrate()

            fun marker() =
                jdbc.queryForList(
                    "select data_type, is_nullable from information_schema.columns " +
                        "where table_schema=? and table_name='guest_common' and column_name='anonymised_at'",
                    schema,
                )
            assertEquals(emptyList<Map<String, Any?>>(), marker())

            assertEquals(1, flyway(source, schema, "0.1.20").migrate().migrationsExecuted)

            assertEquals(
                listOf(mapOf("data_type" to "timestamp with time zone", "is_nullable" to "YES")),
                marker(),
            )
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from guest_common where anonymised_at is not null", Int::class.java),
            )
        }

    @Test fun `verification scope upgrade retires unscoped action proofs and preserves account cooldowns`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.9").migrate()
            for (purpose in listOf("EMAIL_VERIFICATION", "PASSWORD_RESET", "PASSWORD_RESET_LINK", "ACTION_VERIFICATION")) {
                jdbc.update(
                    """insert into auth_challenges(id, subject_type, subject_id, purpose, secret_hash, action_digest,
                    expires_at, resend_available_at, created_at, updated_at)
                    values (?, 'OWNER', 'scope-fixture', ?, 'hash', 'binding', now()+interval '10 minutes',
                    now()+interval '1 minute', now(), now())""",
                    purpose,
                    purpose,
                )
            }
            val before = jdbc.queryForList("select * from auth_challenges where purpose <> 'ACTION_VERIFICATION' order by id")
            flyway(source, schema, "0.1.10").migrate()
            for (row in before) {
                val after = jdbc.queryForMap("select * from auth_challenges where id = ?", row["id"])
                assertEquals(row, after.filterKeys { it in row })
                assertEquals("account", after["scope_operation"])
                assertEquals("", after["scope_target_id"])
            }
            val legacy = jdbc.queryForMap("select * from auth_challenges where purpose = 'ACTION_VERIFICATION'")
            assertEquals("legacy.action", legacy["scope_operation"])
            assertEquals(legacy["id"], legacy["scope_target_id"])
            assertTrue(legacy["invalidated_at"] != null)
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "update auth_challenges set scope_operation = 'account', scope_target_id = '' where purpose='ACTION_VERIFICATION'",
                )
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "update auth_challenges set scope_operation = 'property.suspend', scope_target_id = 'hotel' where purpose='EMAIL_VERIFICATION'",
                )
            }
            jdbc.update(
                "update auth_challenges set scope_operation = 'property.accommodation.suspend', scope_target_id = 'hotel' where purpose='ACTION_VERIFICATION'",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update auth_challenges set scope_target_id = ' ' where purpose='ACTION_VERIFICATION'")
            }
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from pg_indexes where schemaname = current_schema() and indexname = 'auth_challenges_scope_latest'",
                    Int::class.java,
                ),
            )
            assertEquals(0, flyway(source, schema, "0.1.10").migrate().migrationsExecuted)
        }

    @Test fun `owner communication migration preserves history and enforces exclusive participant identities`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.9").migrate()
            val messageColumns = columns(jdbc, "communication_messages")
            val voiceColumns = columns(jdbc, "voice_sessions")
            val messages = rows(jdbc, "communication_messages", messageColumns)
            val sessions = rows(jdbc, "voice_sessions", voiceColumns)
            flyway(source, schema, "0.1.10").migrate()
            assertEquals(messages, rows(jdbc, "communication_messages", messageColumns))
            assertEquals(sessions, rows(jdbc, "voice_sessions", voiceColumns))
            val hotel = jdbc.queryForMap("select id, owner_id from accommodations limit 1")
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,name,created_at,updated_at) values ('owner-channel',?,'Internal',now(),now())",
                hotel["id"],
            )
            val messageSql =
                "insert into communication_messages(id,accommodation_id,channel_id,sender_owner_id,body," +
                    "client_message_id,created_at,updated_at) values (?,?,'owner-channel',?,'Hello',?,now(),now())"
            jdbc.update(messageSql, "owner-message", hotel["id"], hotel["owner_id"], "owner-client")
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(messageSql, "invalid-owner", hotel["id"], "missing-owner", "invalid-owner")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update communication_messages set sender_owner_id=null where id='owner-message'")
            }
            val voiceSql =
                "insert into voice_sessions(id,accommodation_id,channel_id,owner_id,joined_at,last_seen_at) " +
                    "values (?,?,'owner-channel',?,now(),now())"
            jdbc.update(voiceSql, "owner-voice", hotel["id"], hotel["owner_id"])
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(voiceSql, "duplicate-owner-voice", hotel["id"], hotel["owner_id"])
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update voice_sessions set owner_id=null where id='owner-voice'")
            }
        }

    @Test fun `booking creation replay migration preserves bookings and scopes references`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.8").migrate()
            val before = rows(jdbc, "bookings", columns(jdbc, "bookings"))
            flyway(source, schema, "0.1.9").migrate()
            assertEquals(before, rows(jdbc, "bookings", columns(jdbc, "bookings")))
            val booking = jdbc.queryForMap("select id, accommodation_id from bookings limit 1")
            val sql =
                "insert into booking_creation_requests(accommodation_id, actor_type, actor_id, " +
                    "idempotency_key, request_fingerprint, booking_id) values (?, 'STAFF', 'actor', ?, ?, ?)"
            jdbc.update(sql, booking["accommodation_id"], "key", "a".repeat(64), booking["id"])
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(sql, booking["accommodation_id"], "key", "a".repeat(64), booking["id"])
            }
            assertThrows(
                DataIntegrityViolationException::class.java,
            ) { jdbc.update(sql, "foreign-hotel", "key", "a".repeat(64), booking["id"]) }
        }

    @Test fun `booking contact migration preserves existing rows without guessing the staying guest`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.7").migrate()
            val originalColumns = columns(jdbc, "bookings")
            val before = rows(jdbc, "bookings", originalColumns)
            assertTrue(before.isNotEmpty())
            flyway(source, schema, "0.1.8").migrate()
            assertEquals(before, rows(jdbc, "bookings", originalColumns))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from bookings where booking_for_other or staying_guest_id is not null",
                    Int::class.java,
                ),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update bookings set booking_for_other = true")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update bookings set staying_guest_id = 'missing-guest'")
            }
        }

    @Test fun `payment namespaces migrate only linked guest cash receipts and retain client retry keys`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.8").migrate()
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) values " +
                    "('namespace-staff','upgrade-hotel','namespace@example.test','Synthetic',now(),now())",
            )
            for ((id, key) in listOf("linked" to "guest-cash:upgrade-order", "client" to "guest-cash:unlinked")) {
                jdbc.update(
                    "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount," +
                        "method,status,created_at,updated_at) " +
                        "values (?,'upgrade-hotel',current_date,'IN','ROOM_PAYMENT',10000,'CASH','POSTED',now(),now())",
                    id,
                )
                jdbc.update(
                    "insert into payments(id,accommodation_id,folio_id,kind,method,amount,idempotency_key,request_fingerprint," +
                        "cash_entry_id,reference,received_by_actor_type,received_by_actor_id,paid_at,created_at,updated_at) " +
                        "values (?,'upgrade-hotel','upgrade-folio','PAYMENT','CASH',10000,?,'fingerprint',?,'SO26-0001','OWNER','upgrade-owner',now(),now(),now())",
                    id,
                    key,
                    id,
                )
            }
            jdbc.update(
                "update service_orders set settlement='CASH',reservation_id='upgrade-booking-room',task_id='upgrade-task'," +
                    "status='SERVED',served_at=now(),cash_collected_by='namespace-staff',cash_amount=10000," +
                    "cash_collected_at=now(),cash_payment_id='linked',cash_received_at=now() where id='upgrade-order'",
            )
            flyway(source, schema, "0.1.9").migrate()
            assertEquals("INTERNAL", jdbc.queryForObject("select idempotency_source from payments where id='linked'", String::class.java))
            assertEquals("CLIENT", jdbc.queryForObject("select idempotency_source from payments where id='client'", String::class.java))
            // Same textual key is legal across sources, but never within one source.
            jdbc.update("update payments set idempotency_key='guest-cash:upgrade-order' where id='client'")
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update payments set idempotency_source='INTERNAL' where id='client'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update payments set idempotency_source='CALLER_CHOSEN' where id='client'")
            }
            assertEquals(20000L, jdbc.queryForObject("select sum(amount) from payments", Long::class.java))
        }

    @Test fun `financial replay and stocktake upgrade preserves rows and enforces tenant ownership`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.8").migrate()
            jdbc.update(
                "insert into debts(id,accommodation_id,code,kind,party_name,total,status,created_at,updated_at) " +
                    "values ('upgrade-debt','upgrade-hotel','AR26-0001','AR','Synthetic debtor',100000,'OPEN',now(),now())",
            )
            val originalColumns = tables(jdbc).filterNot { it == "flyway_schema_history" }.associateWith { columns(jdbc, it) }
            val before = originalColumns.mapValues { (table, columns) -> rows(jdbc, table, columns) }
            assertEquals(1, flyway(source, schema, "0.1.9").migrate().migrationsExecuted)
            val after = originalColumns.mapValues { (table, columns) -> rows(jdbc, table, columns) }
            assertEquals(before - "authorization_permissions", after - "authorization_permissions")
            val priorPermissions = before.getValue("authorization_permissions")
            val currentPermissions = after.getValue("authorization_permissions")
            assertTrue(currentPermissions.containsAll(priorPermissions))
            assertEquals(priorPermissions.size + 1, currentPermissions.size)
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from authorization_permissions where code='audit.event.read'", Int::class.java),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from hotel_audit_events", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from hotel_audit_event_links", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from debt_refunds", Int::class.java))
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select condeferrable and condeferred from pg_constraint " +
                        "where conrelid='debt_refunds'::regclass and conname='debt_refunds_payment_fk'",
                    Boolean::class.java,
                ),
            )
            // Zero-value closure is restricted to returned folio receivables, never ordinary debts.
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update debts set total=0,status='VOID' where id='upgrade-debt'")
            }
            jdbc.update(
                "update debts set total=0,settled=0,status='VOID',source_type='FOLIO_PAYMENT',source_id='returned-source' " +
                    "where id='upgrade-debt'",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update debts set status='OPEN' where id='upgrade-debt'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update debts set source_type=null,source_id=null where id='upgrade-debt'")
            }
            jdbc.update(
                "update debts set total=100000,status='OPEN',source_type=null,source_id=null where id='upgrade-debt'",
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from inventory_document_lines where stocktake_movement_count is not null",
                    Int::class.java,
                ),
            )
            jdbc.update("update inventory_document_lines set stocktake_movement_count=0 where id='upgrade-document-line'")
            jdbc.update("update inventory_document_lines set stocktake_movement_count=9223372036854775807 where id='upgrade-document-line'")
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update inventory_document_lines set stocktake_movement_count=-1 where id='upgrade-document-line'")
            }
            jdbc.update("update inventory_document_lines set stocktake_movement_count=null where id='upgrade-document-line'")
            for ((table, reference, id) in listOf(
                Triple("billing_adjustment_requests", "folio_id", "upgrade-folio"),
                Triple("finance_debt_creation_requests", "debt_id", "upgrade-debt"),
            )) {
                assertEquals(0, jdbc.queryForObject("select count(*) from $table", Int::class.java))
                val insert = "insert into $table(accommodation_id,idempotency_key,request_fingerprint,$reference) values (?,?,?,?)"
                jdbc.update(insert, "upgrade-hotel", "request-one", "a".repeat(64), id)
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update(insert, "upgrade-hotel", "request-one", "b".repeat(64), id)
                }
                // A valid foreign tenant cannot reference the first tenant's financial object.
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update(insert, DEMO_HOTEL, "request-two", "a".repeat(64), id)
                }
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update(insert, "upgrade-hotel", "request-three", "a".repeat(64), "missing")
                }
                val parent = if (reference == "folio_id") "folios" else "debts"
                assertThrows(DataIntegrityViolationException::class.java) { jdbc.update("delete from $parent where id=?", id) }
                assertEquals(1, jdbc.queryForObject("select count(*) from $table", Int::class.java))
            }
            assertEquals(0, flyway(source, schema, "0.1.9").migrate().migrationsExecuted)
            flyway(source, schema, "0.1.9").validate()
        }

    @Test fun `historical capacity and service revenue upgrade preserves surviving facts with tenant constraints`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.8").migrate()
            jdbc.update("update service_orders set status='SERVED',served_at=created_at where id='upgrade-order'")
            flyway(source, schema, "0.1.9").migrate()
            assertEquals(
                jdbc.queryForObject("select count(*) from rooms", Long::class.java),
                jdbc.queryForObject("select count(*) from room_capacity_history_coverage", Long::class.java),
            )
            assertEquals(
                jdbc.queryForObject("select count(*) from rooms where is_active", Long::class.java),
                jdbc.queryForObject("select count(*) from room_active_periods where ended_at is null", Long::class.java),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from room_active_periods p join room_capacity_history_coverage c on c.room_id=p.room_id " +
                        "where p.started_at <> c.known_from",
                    Int::class.java,
                ),
            )
            assertEquals(10000L, jdbc.queryForObject("select sum(amount) from billing_service_revenue_entries", Long::class.java))
            assertEquals(1L, jdbc.queryForObject("select sum(qty_delta) from inventory_service_sale_entries", Long::class.java))
            assertEquals(10000L, jdbc.queryForObject("select sum(revenue_delta) from inventory_service_sale_entries", Long::class.java))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from billing_service_revenue_entries e join folio_charges c on c.id=e.charge_id " +
                        "where e.posted_at <> c.created_at or e.amount <> c.amount or e.vat_amount <> c.vat_amount",
                    Int::class.java,
                ),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update billing_service_revenue_entries set accommodation_id=?", DEMO_HOTEL)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update inventory_service_sale_entries set accommodation_id=?", DEMO_HOTEL)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update room_active_periods set ended_at=started_at-interval '1 second'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into room_active_periods(id,accommodation_id,room_id,started_at) " +
                        "select 'duplicate:'||id,accommodation_id,room_id,started_at from room_active_periods limit 1",
                )
            }
            assertEquals(0, flyway(source, schema, "0.1.9").migrate().migrationsExecuted)
        }

    @Test fun `collected receivable refunds preserve backing and defer only the billing insert`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.9").migrate()
            jdbc.update(
                "insert into debts(id,accommodation_id,code,kind,party_name,total,settled,status,created_at,updated_at) " +
                    "values ('refund-debt','upgrade-hotel','AR26-0099','AR','Synthetic debtor',100000,100000,'SETTLED',now(),now())",
            )
            jdbc.update(
                "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount,method," +
                    "status,created_at,updated_at) " +
                    "values ('refund-cash','upgrade-hotel',current_date,'OUT','REFUND',10000,'BANK_TRANSFER','POSTED',now(),now())",
            )
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'refund-other-booking',accommodation_id,'BK26-0099',booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at from bookings where id='upgrade-booking'",
            )
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) " +
                    "values ('refund-other-folio','upgrade-hotel','refund-other-booking','OPEN',now(),now())",
            )
            val paymentColumns =
                "id,accommodation_id,folio_id,kind,method,amount,idempotency_key,request_fingerprint," +
                    "debt_id,cash_entry_id,source_payment_id,received_by_actor_type,received_by_actor_id,paid_at,created_at,updated_at"
            jdbc.update(
                "insert into payments($paymentColumns) values " +
                    "('refund-source','upgrade-hotel','upgrade-folio','PAYMENT','DIRECT_BILL',100000,'source-key','source-fingerprint'," +
                    "'refund-debt',null,null,'OWNER','upgrade-owner',now(),now(),now())",
            )
            val insertRefund =
                "insert into payments($paymentColumns) values " +
                    "('refund-payment','upgrade-hotel','upgrade-folio','REFUND','BANK_TRANSFER',10000,'refund-key','refund-fingerprint'," +
                    "'refund-debt','refund-cash','refund-source','OWNER','upgrade-owner',now(),now(),now())"
            val insertLedger =
                "insert into debt_refunds(id,accommodation_id,debt_id,billing_payment_id,amount,method,cash_entry_id,created_at) " +
                    "values (?,'upgrade-hotel','refund-debt',?,10000,'BANK_TRANSFER','refund-cash',now())"
            // This is the actual application ordering: Finance inserts first, Billing before commit.
            source.connection.use { connection ->
                connection.autoCommit = false
                connection.prepareStatement(insertLedger).use { statement ->
                    statement.setString(1, "refund-ledger")
                    statement.setString(2, "refund-payment")
                    statement.executeUpdate()
                }
                connection.createStatement().use { it.executeUpdate(insertRefund) }
                connection.commit()
            }
            assertEquals(1, jdbc.queryForObject("select count(*) from debt_refunds", Int::class.java))
            for (assignment in listOf(
                "source_payment_id=null",
                "source_payment_id=id",
                "source_payment_id='missing-source'",
                "folio_id='refund-other-folio'",
                "cash_entry_id=null",
                "debt_id=null",
                "kind='PAYMENT'",
                "method='DIRECT_BILL'",
            )) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update payments set $assignment where id='refund-payment'")
                }
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(insertLedger, "duplicate-ledger", "refund-payment")
            }
            for (assignment in listOf("accommodation_id='$DEMO_HOTEL'", "debt_id='missing-debt'", "cash_entry_id='missing-cash'")) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update debt_refunds set $assignment where id='refund-ledger'")
                }
            }
            // Deferred does not mean optional: an orphan is rejected at commit and leaves no row.
            source.connection.use { connection ->
                connection.autoCommit = false
                connection.prepareStatement(insertLedger).use { statement ->
                    statement.setString(1, "orphan-ledger")
                    statement.setString(2, "missing-payment")
                    statement.executeUpdate()
                }
                assertThrows(SQLException::class.java) { connection.commit() }
                connection.rollback()
            }
            assertEquals(1, jdbc.queryForObject("select count(*) from debt_refunds", Int::class.java))
        }

    @Test fun `invoice identity upgrade refuses existing duplicates without changing accounting rows`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.8").migrate()
            jdbc.update("update einvoices set invoice_no='00012', status='CANCELLED' where id='upgrade-einvoice'")
            jdbc.update(
                "insert into einvoices(id,accommodation_id,code,issue_mode,status,buyer_name,serial,invoice_no," +
                    "base_amount,vat_percent,vat_amount,total,created_at,updated_at) " +
                    "select 'duplicate-einvoice',accommodation_id,'EIV26-0002',issue_mode,status,buyer_name,lower(serial),'12'," +
                    "base_amount,vat_percent,vat_amount,total,created_at,updated_at from einvoices where id='upgrade-einvoice'",
            )
            val originalColumns = columns(jdbc, "einvoices")
            val before = rows(jdbc, "einvoices", originalColumns)
            assertThrows(FlywayException::class.java) { flyway(source, schema, "0.1.9").migrate() }
            assertEquals(before, rows(jdbc, "einvoices", originalColumns))
            assertEquals(2, before.size)
        }

    @Test fun `agency organization upgrade preserves login identities and enforces one current membership`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            jdbc.update(
                "insert into agency_accounts(id,name,email,password_hash,is_active,created_at,updated_at) " +
                    "values ('org-upgrade','Agency','org-upgrade@example.test','fixture-not-login',true,now(),now())",
            )
            jdbc.update(
                """insert into support_tickets(id,code,sender_type,sender_id,category,content,status,handling_party,created_at,updated_at,agency_id)
                values ('legacy-ticket','TK26-0001','AGENCY','org-upgrade','SUPPORT','Help','OPEN','ADMIN',now(),now(),'org-upgrade')""",
            )
            jdbc.update(
                """insert into support_ticket_messages(id,ticket_id,sender_type,sender_id,content,created_at)
                values ('legacy-message','legacy-ticket','AGENCY','org-upgrade','Original public reply',now())""",
            )
            // The credential leaves the account row for its login identity; every other column must survive untouched.
            val kept = columns(jdbc, "agency_accounts") - "password_hash"
            val accountsBefore = rows(jdbc, "agency_accounts", kept)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(
                "PUBLIC",
                jdbc.queryForObject("select audience from support_ticket_messages where id='legacy-message'", String::class.java),
            )
            assertEquals(
                "Original public reply",
                jdbc.queryForObject("select content from support_ticket_messages where id='legacy-message'", String::class.java),
            )
            for ((audience, sender, organization) in listOf(
                Triple("AGENCY", "AGENCY", null),
                Triple("ADMIN", "OWNER", null),
                Triple("PUBLIC", "AGENCY", "org-upgrade"),
                Triple("AGENCY", "AGENCY", "unknown-org"),
            )) {
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update(
                        """insert into support_ticket_messages(id,ticket_id,sender_type,sender_id,content,created_at,audience,agency_organization_id)
                        values ('invalid-note','legacy-ticket',?,'org-upgrade','Private',now(),?,?)""",
                        sender,
                        audience,
                        organization,
                    )
                }
            }
            assertEquals(accountsBefore, rows(jdbc, "agency_accounts", kept))
            assertEquals(kept, columns(jdbc, "agency_accounts"))
            assertEquals(
                "fixture-not-login",
                jdbc.queryForObject(
                    "select i.password_hash from auth_login_identities i join auth_agency_credentials c on c.login_identity_id=i.id " +
                        "where c.agency_account_id='org-upgrade' and i.email='org-upgrade@example.test'",
                    String::class.java,
                ),
            )
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select is_administrator from agency_memberships where account_id='org-upgrade' and ended_at is null",
                    Boolean::class.java,
                ),
            )
            jdbc.update(
                "insert into agency_organizations(id,name,is_active,created_at,updated_at,email) values ('another-org','Another Agency',true,now(),now(),'another@example.test')",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into agency_memberships values ('duplicate','another-org','org-upgrade',false,now(),null,'CUSTOMER_CARE')",
                )
            }
            jdbc.update("update agency_memberships set ended_at=now() where account_id='org-upgrade'")
            jdbc.update(
                "insert into agency_memberships values ('new-membership','another-org','org-upgrade',true,now(),null,'ADMINISTRATOR')",
            )
            assertEquals(2, jdbc.queryForObject("select count(*) from agency_memberships where account_id='org-upgrade'", Int::class.java))
            assertEquals(null, jdbc.queryForObject("select to_regclass('agency_invitations')::text", String::class.java))
        }

    @Test fun `login identity upgrade gives each email one identity keeping the most recently changed password and leaves Admin alone`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            seedHotelIdentity(jdbc)

            fun owner(
                id: String,
                email: String,
                hash: String,
                changedAt: String,
            ) = jdbc.update(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) values (?,?,?,'Owner',?::timestamptz,?::timestamptz)",
                id,
                email,
                hash,
                changedAt,
                changedAt,
            )

            fun agency(
                id: String,
                email: String,
                hash: String,
                changedAt: String,
            ) = jdbc.update(
                "insert into agency_accounts(id,name,email,password_hash,is_active,created_at,updated_at) values (?,'Agency',?,?,true,?::timestamptz,?::timestamptz)",
                id,
                email,
                hash,
                changedAt,
                changedAt,
            )
            // The Agency changed its password last, so its password wins for the email it shares with an Owner.
            owner("shared-owner", " Shared@Example.Test ", "owner-hash", "2026-01-01T00:00:00Z")
            agency("shared-agency", "shared@example.test", "agency-hash", "2026-02-01T00:00:00Z")
            // An equal timestamp falls back to the fixed order Owner, Staff, Agency, so the result never depends on row order.
            owner("tie-owner", "tie@example.test", "tie-owner-hash", "2026-01-01T00:00:00Z")
            agency("tie-agency", "tie@example.test", "tie-agency-hash", "2026-01-01T00:00:00Z")
            // A Staff credential carries its own change time, which is newer than the Agency's here.
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                    "values ('staff-shared','upgrade-hotel','staff-shared@example.test','Staff',true,now(),now())",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,password_hash,created_at,updated_at) " +
                    "values ('staff-shared','upgrade-hotel','staff-hash','2026-03-01T00:00:00Z','2026-03-01T00:00:00Z')",
            )
            agency("staff-agency", "staff-shared@example.test", "older-agency-hash", "2026-01-01T00:00:00Z")
            // Admin has a separate login: the same email never joins an identity and its password stays where it was.
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) " +
                    "values ('upgrade-admin','Admin','upgrade@example.test','admin-hash','test-only',now(),now())",
            )

            val migration = flyway(source, schema, "0.1.11")
            migration.migrate()
            migration.validate()

            assertEquals(
                listOf(
                    mapOf("email" to "shared@example.test", "password_hash" to "agency-hash"),
                    mapOf("email" to "staff-shared@example.test", "password_hash" to "staff-hash"),
                    mapOf("email" to "tie@example.test", "password_hash" to "tie-owner-hash"),
                    mapOf("email" to "upgrade@example.test", "password_hash" to "test-hash"),
                ),
                jdbc.queryForList(
                    "select email,password_hash from auth_login_identities where email like '%@example.test' order by email",
                ),
            )
            assertEquals(
                "admin-hash",
                jdbc.queryForObject("select password_hash from admins where id='upgrade-admin'", String::class.java),
            )
            // Every account links to the identity of its own normalized email, and exactly one account of each kind per identity.
            val linked =
                "select count(*) from (" +
                    "select lower(btrim(o.email)) email,o.login_identity_id from accommodation_owner o " +
                    "union all select lower(btrim(s.email)),c.login_identity_id from auth_staff_credentials c " +
                    "join accommodation_staffs s on s.id=c.staff_id " +
                    "union all select lower(btrim(a.email)),c.login_identity_id from auth_agency_credentials c " +
                    "join agency_accounts a on a.id=c.agency_account_id) accounts " +
                    "join auth_login_identities i on i.id=accounts.login_identity_id and i.email=accounts.email " +
                    "where i.email like '%@example.test'"
            assertEquals(7, jdbc.queryForObject(linked, Int::class.java))
            assertEquals(
                2,
                jdbc.queryForObject(
                    "select count(*) from auth_login_identities i where i.email like '%@example.test' and " +
                        "(select count(*) from accommodation_owner o where o.login_identity_id=i.id)=1 and " +
                        "(select count(*) from auth_agency_credentials a where a.login_identity_id=i.id)=1",
                    Int::class.java,
                ),
            )
            for (table in listOf("accommodation_owner", "auth_staff_credentials", "agency_accounts")) {
                assertFalse("password_hash" in columns(jdbc, table), "$table keeps no credential of its own")
            }
            assertTrue("password_hash" in columns(jdbc, "admins"))
            // The identity is the unit of uniqueness: an email once, normalized, and one account of a kind per identity.
            for ((sql, constraint) in listOf(
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                    "values ('duplicate','tie@example.test','x',now(),now())" to "auth_login_identities_email_key",
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                    "values ('loud','LOUD@example.test','x',now(),now())" to "auth_login_identities_email_check",
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                    "values ('blank','blank@example.test',' ',now(),now())" to "auth_login_identities_hash_check",
                "update accommodation_owner set " +
                    "login_identity_id=(select login_identity_id from accommodation_owner where id='tie-owner') " +
                    "where id='shared-owner'" to "accommodation_owner_login_identity_key",
            )) {
                val failure = assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(sql) }
                assertTrue(
                    failure.mostSpecificCause.message
                        .orEmpty()
                        .contains(constraint),
                    failure.mostSpecificCause.message,
                )
            }
        }

    @Test fun `concurrent agency joins choose one winner without deleting membership history`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            insertAgencyLogin(jdbc, "concurrent-account", "User", "concurrent@example.test")
            listOf("a", "b").forEach {
                jdbc.update(
                    "insert into agency_organizations(id,name,is_active,created_at,updated_at,email) values (?, ?, true,now(),now(),'concurrent@example.test')",
                    "concurrent-$it",
                    "Agency $it",
                )
            }
            val start = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)
            try {
                val attempts =
                    listOf("a", "b").map { key ->
                        workers.submit(
                            Callable {
                                start.await(5, TimeUnit.SECONDS)
                                try {
                                    jdbc.update(
                                        "insert into agency_memberships values (?,?,'concurrent-account',true,now(),null,'ADMINISTRATOR')",
                                        "join-$key",
                                        "concurrent-$key",
                                    )
                                    true
                                } catch (_: DataIntegrityViolationException) {
                                    false
                                }
                            },
                        )
                    }
                start.countDown()
                assertEquals(1, attempts.count { it.get(10, TimeUnit.SECONDS) })
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from agency_memberships where account_id='concurrent-account' and ended_at is null",
                        Int::class.java,
                    ),
                )
            } finally {
                workers.shutdownNow()
                workers.awaitTermination(10, TimeUnit.SECONDS)
            }
        }

    @Test fun `agency workspace latest schema accepts the current development seed twice`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, latestSchema).migrate()
            repeat(2) {
                jdbc.run(devSeed)
                jdbc.run(devSeedAssertions)
            }
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select count(*) from subscription_properties where accommodation_id in ('dev-hotel-a','dev-hotel-b','dev-hotel-c')",
                    Int::class.java,
                ),
            )
            // T24: no test plan anywhere; demo properties hold the real Business combo with a far expiry.
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_plans where code='DEVELOPMENT'", Int::class.java))
            assertEquals(
                listOf("BUSINESS|false|2099-12-31"),
                jdbc
                    .queryForList(
                        "select distinct plan_code || '|' || configured || '|' || to_char(expires_at at time zone 'UTC','YYYY-MM-DD') " +
                            "from owner_subscriptions where id like 'dev-subscription:%'",
                        String::class.java,
                    ),
            )
            jdbc.update("delete from subscription_properties where accommodation_id='dev-hotel-a'")
            jdbc.run(devSeed)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from subscription_properties where accommodation_id='dev-hotel-a'", Int::class.java),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from agency_memberships where account_id='dev-agency-a' and ended_at is null",
                    Int::class.java,
                ),
            )
            assertEquals(
                "dev-agency-a",
                jdbc.queryForObject("select agency_id from accommodations where id='dev-hotel-a'", String::class.java),
            )
        }

    @Test fun `development seed moves a database seeded with the retired test plan onto Business and deletes the plan`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, latestSchema).migrate()
            jdbc.run(devSeed)
            // A database seeded before T24 held the DEVELOPMENT plan with every permission.
            jdbc.update("insert into subscription_plans(code) values ('DEVELOPMENT')")
            jdbc.update(
                "insert into subscription_plan_versions(id,plan_code,name,property_limit,room_limit,staff_limit,available,created_by) " +
                    "values ('dev-plan-v1','DEVELOPMENT','Legacy',3,100000,100000,false,'dev-admin')",
            )
            jdbc.update("insert into subscription_plan_prices(plan_version_id,months,amount) values ('dev-plan-v1',1,1000)")
            jdbc.update(
                "insert into subscription_plan_entitlements(plan_version_id,permission_code) values ('dev-plan-v1','property.room.read')",
            )
            jdbc.update(
                "update owner_subscriptions set plan_code='DEVELOPMENT', expires_at=timestamptz '2027-01-01 00:00:00+00' " +
                    "where id='dev-subscription:dev-owner-a'",
            )
            jdbc.run(devSeed)
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_plans where code='DEVELOPMENT'", Int::class.java))
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from subscription_plan_versions where id='dev-plan-v1'", Int::class.java),
            )
            assertEquals(
                "BUSINESS|2099-12-31",
                jdbc.queryForObject(
                    "select plan_code || '|' || to_char(expires_at at time zone 'UTC','YYYY-MM-DD') from owner_subscriptions " +
                        "where id='dev-subscription:dev-owner-a'",
                    String::class.java,
                ),
            )
            assertEquals(
                "dev-subscription:dev-owner-a",
                jdbc.queryForObject(
                    "select subscription_id from subscription_properties where accommodation_id='dev-hotel-a'",
                    String::class.java,
                ),
            )
        }

    @Test fun `development seed gives hotel C what a hotel created through the product starts with and no operational data`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, latestSchema).migrate()
            val before = Instant.now()
            jdbc.run(devSeed)
            val after = Instant.now()
            val hotel = "dev-hotel-c"
            val agency = "dev-agency-a"
            val created =
                jdbc
                    .queryForObject(
                        "select created_at from accommodations where id=?",
                        Timestamp::class.java,
                        hotel,
                    )!!
                    .toInstant()
            // CreateAccommodationService creates the hotel native, in the default zone and active.
            assertEquals(
                listOf(Accommodation.DEFAULT_TIME_ZONE, Accommodation.NATIVE_PMS_PROFILE_ID, "active"),
                jdbc.queryForObject(
                    "select array[time_zone,pms_profile_id,status] from accommodations where id=?",
                    { rs, _ -> (rs.getArray(1).array as Array<*>).toList() },
                    hotel,
                ),
            )
            // RoomStatus.defaults: the four operational statuses, in order, with the same labels.
            assertEquals(
                RoomStatus.defaults(hotel, created) { "id" }.map { listOf(it.code, it.name, it.description, it.sortOrder, it.isActive) },
                jdbc.query(
                    "select code,name,description,sort_order,is_active from room_statuses where accommodation_id=? order by sort_order",
                    { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getBoolean(5)) },
                    hotel,
                ),
            )
            // Channel.defaults: the three internal channels every new hotel opens with.
            assertEquals(
                Channel
                    .defaults(hotel, created) { "id" }
                    .map {
                        listOf(
                            it.name,
                            it.description,
                            it.sortOrder,
                            it.active,
                            it.voiceOpen,
                            it.taskId,
                            it.createdByStaffId,
                            it.checkoutReservationId,
                        )
                    },
                jdbc.query(
                    "select name,description,sort_order,is_active,is_voice_open,request_id,created_by_staff_id,checkout_reservation_id " +
                        "from communication_channels where accommodation_id=? order by sort_order",
                    { rs, _ ->
                        listOf(
                            rs.getString(1),
                            rs.getString(2),
                            rs.getInt(3),
                            rs.getBoolean(4),
                            rs.getBoolean(5),
                            rs.getString(6),
                            rs.getString(7),
                            rs.getString(8),
                        )
                    },
                    hotel,
                ),
            )
            // PropertyBusinessDays.initialize: one open accounting day on the date the default business-day close gives.
            val settings =
                CashShiftSettings(
                    FinanceCashShiftMode.of(CashShiftModeValue.DEFAULT.mode.name),
                    CashShiftModeValue.DEFAULT.businessDayClosesAt,
                )
            val zone = FinanceAccommodation(hotel, ZoneId.of(Accommodation.DEFAULT_TIME_ZONE), true)
            val days =
                jdbc.queryForList(
                    "select business_date::text from finance_business_days where accommodation_id=? and closed_at is null",
                    String::class.java,
                    hotel,
                )
            assertEquals(1, days.size)
            assertTrue(
                days.single() in setOf(settings.cashDate(zone, before).toString(), settings.cashDate(zone, after).toString()),
                days.toString(),
            )
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from finance_business_days where accommodation_id=?", Int::class.java, hotel),
            )
            // PropertyAgencyAssignments.created: the creating Agency member consults the new client, and the Agency records it.
            val member =
                jdbc.queryForObject(
                    "select id from agency_memberships where account_id=? and ended_at is null",
                    String::class.java,
                    agency,
                )
            assertEquals(
                listOf(listOf(agency, member, AgencyResponsibility.CONSULTING.name, member)),
                jdbc.query(
                    "select organization_id,membership_id,responsibility,assigned_by_membership_id from agency_client_assignments " +
                        "where accommodation_id=? and ends_at is null",
                    { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)) },
                    hotel,
                ),
            )
            assertEquals(
                listOf(listOf(agency, agency, "CLIENT_ACQUIRED")),
                jdbc.query(
                    "select organization_id,actor_account_id,action from agency_activity_events where target_id=?",
                    { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3)) },
                    hotel,
                ),
            )
            // Still an onboarding tenant: nobody has set up floors, room types, rooms or staff, and nothing was operated.
            listOf("floors", "room_types", "rooms", "accommodation_staffs", "reservations", "bookings", "requests").forEach {
                assertEquals(0, jdbc.queryForObject("select count(*) from $it where accommodation_id=?", Int::class.java, hotel), it)
            }
        }

    @Test fun `every development hotel has a row in each table the product fills for a hotel it creates`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, latestSchema).migrate()
            jdbc.run(devSeed)
            // The accounting day is left out on purpose: hotel A's belongs to the replay that posts its history, and hotel B,
            // on an external PMS, never posts money. Hotel C's is checked above.
            val provisioned = listOf("room_statuses", "communication_channels", "agency_client_assignments", "subscription_properties")
            listOf("dev-hotel-a", "dev-hotel-b", "dev-hotel-c").forEach { hotel ->
                provisioned.forEach { table ->
                    assertTrue(
                        jdbc.queryForObject("select count(*) from $table where accommodation_id=?", Int::class.java, hotel)!! > 0,
                        "$hotel has no row in $table",
                    )
                }
            }
        }

    @Test fun `Agency conversation schema rejects cross organization author mention and read cursor`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            listOf("a", "b").forEach { id ->
                jdbc.update(
                    "insert into agency_organizations(id,name,email,is_active,created_at,updated_at) values (?,? ,?,true,now(),now())",
                    "chat-org-$id",
                    "Agency $id",
                    "chat-$id@example.test",
                )
                insertAgencyLogin(jdbc, "chat-account-$id", "Member $id", "chat-account-$id@example.test")
                jdbc.update(
                    "insert into agency_memberships(id,organization_id,account_id,is_administrator,role_code,joined_at) values (?,?,?,true,'ADMINISTRATOR',now())",
                    "chat-member-$id",
                    "chat-org-$id",
                    "chat-account-$id",
                )
            }
            val insert = """insert into communication_agency_messages(id,organization_id,sender_membership_id,sender_name,body,
                client_message_id,original_payload_hash,created_at,updated_at) values (?,?,?,'Member','test','key','hash',now(),now())"""
            assertThrows(Exception::class.java) { jdbc.update(insert, "foreign-author", "chat-org-a", "chat-member-b") }
            jdbc.update(insert, "message-a", "chat-org-a", "chat-member-a")
            assertThrows(Exception::class.java) {
                jdbc.update(
                    "insert into communication_agency_mentions(organization_id,message_id,membership_id) values ('chat-org-a','message-a','chat-member-b')",
                )
            }
            assertThrows(Exception::class.java) {
                jdbc.update(
                    """insert into communication_agency_reads(organization_id,membership_id,last_sequence,updated_at)
                    select 'chat-org-b','chat-member-b',sequence,now() from communication_agency_messages where id='message-a'""",
                )
            }
            assertThrows(Exception::class.java) { jdbc.update(insert, "duplicate-key", "chat-org-a", "chat-member-a") }
        }

    @Test fun `commercial subscription schema sells the foundation and clusters at four priced terms and protects catalog references`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from subscription_plan_versions where kind<>'COMBO' and not available",
                    Int::class.java,
                ),
            )
            assertEquals(
                7,
                jdbc.queryForObject(
                    "select count(distinct v.id) from subscription_plan_prices p join subscription_plan_versions v on v.id=p.plan_version_id where v.kind<>'COMBO'",
                    Int::class.java,
                ),
            )
            assertEquals(
                28,
                jdbc.queryForObject(
                    "select count(*) from subscription_plan_prices p join subscription_plan_versions v on v.id=p.plan_version_id where v.kind<>'COMBO'",
                    Int::class.java,
                ),
            )
            assertTrue("configured" in columns(jdbc, "owner_subscriptions"))
            assertTrue("actor_type" in columns(jdbc, "owner_subscriptions"))
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into subscription_plan_components(plan_version_id,component_code) values ('starter-v1','MISSING_OPTION')",
                )
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_plan_versions set room_limit=-1 where plan_code='SERVICES_STOCK'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_plan_versions set kind='BASE' where plan_code='PRO'")
            }
            val known =
                jdbc
                    .queryForList(
                        "select code from authorization_permissions where is_active",
                        String::class.java,
                    ).filterNotNull()
                    .toSet()
            val base =
                jdbc
                    .queryForList(
                        "select permission_code from subscription_plan_entitlements where plan_version_id='base-v1'",
                        String::class.java,
                    ).filterNotNull()
                    .toSet()
            assertTrue(
                base.containsAll(
                    com.diid.stayflow.subscription.domain.model.SubscriptionFoundation
                        .required(known),
                ),
            )
        }

    @Test fun `subscription term backfill gives each row its months from the last change and notices accept the plan reminder`() =
        withDatabase { source, schema, jdbc ->
            // Run V0_1_11 without its T27 section, add rows as a pre-expiry rehearsal database held them, then the section.
            val file = "V0_1_11__agency_workspace_and_subscriptions.sql"
            val marker = "-- Owner decision 2026-10-29 (T27)"
            // Script configs (*.sql.conf) travel along: a BPMN script turns off placeholder replacement.
            migrations.listDirectoryEntries().forEach { Files.copy(it, temporary.resolve(it.fileName)) }
            val full = Files.readString(migrations.resolve(file))
            val term = full.substring(full.indexOf(marker)).substringBefore("\n-- The reminder reaches")
            // The trial backfill (the last section) runs on the term columns, so it goes with them.
            val withoutTerm = full.replace(term, "")
            Files.writeString(temporary.resolve(file), withoutTerm.substringBefore("-- Owner decision 2026-10-29 (T25 trial)"))
            flyway(source, schema, "0.1.11", temporary).migrate()
            seedHotelIdentity(jdbc)
            jdbc.update("insert into subscription_plans(code) values ('TERM_TEST')")
            for ((id, months, changed) in listOf(Triple("one", 1, "2026-01-31T10:00:00Z"), Triple("year", 12, "2026-10-29T02:30:00Z"))) {
                jdbc.update(
                    "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,months) values (?,'upgrade-owner','TERM_TEST','r','admin',?::timestamptz,?)",
                    id,
                    changed,
                    months,
                )
            }
            jdbc.execute(term)
            val rows =
                jdbc.queryForList("select id,starts_at,expires_at,expiry_reminded_for from owner_subscriptions order by id").associateBy {
                    it["id"]
                }
            assertEquals(
                java.time.Instant.parse("2026-01-31T10:00:00Z"),
                (rows.getValue("one")["starts_at"] as java.sql.Timestamp).toInstant(),
            )
            assertEquals(
                java.time.Instant.parse("2026-02-28T10:00:00Z"),
                (rows.getValue("one")["expires_at"] as java.sql.Timestamp).toInstant(),
            )
            assertEquals(
                java.time.Instant.parse("2027-10-29T02:30:00Z"),
                (rows.getValue("year")["expires_at"] as java.sql.Timestamp).toInstant(),
            )
            assertEquals(null, rows.getValue("one")["expiry_reminded_for"])
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update owner_subscriptions set expires_at=starts_at where id='one'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update owner_subscriptions set expires_at=null where id='one'")
            }
        }

    @Test fun `agency subscription request notification migration preserves old kinds and rejects unknown kinds`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.32").migrate()
            seedLinkedHotelIdentity(jdbc)
            jdbc.update(
                "insert into agency_organizations(id,name,email,created_at,updated_at) " +
                    "values ('notice-org','Agency','agency-notice@example.test',now(),now())",
            )
            jdbc.update(
                "insert into agency_accounts(id,name,email,is_active,created_at,updated_at) " +
                    "values ('notice-member','Member','notice@example.test',true,now(),now())",
            )
            jdbc.update(
                "insert into agency_memberships(id,organization_id,account_id,is_administrator,role_code,joined_at) " +
                    "values ('notice-membership','notice-org','notice-member',true,'ADMINISTRATOR',now())",
            )
            val insert =
                "insert into agency_notifications(id,agency_id,event_id,kind,title,body,target_id,created_at,membership_id) " +
                    "select ?,account_id,?,?,'t','b',?,now(),id from agency_memberships where ended_at is null limit 1"
            val kinds =
                listOf(
                    "SUPPORT_TICKET_OPENED",
                    "SUPPORT_TICKET_TRANSFERRED",
                    "SUPPORT_TICKET_REPLIED",
                    "SUPPORT_TICKET_STATUS_CHANGED",
                    "TRIAL_REQUEST_SUBMITTED",
                    "TRIAL_REQUEST_RELEASED",
                    "AGENCY_CLIENTS_TRANSFERRED",
                    "SUBSCRIPTION_EXPIRING",
                )
            for (kind in kinds) jdbc.update(insert, kind, kind, kind, if (kind == "AGENCY_CLIENTS_TRANSFERRED") null else "target")
            val before = jdbc.queryForList("select * from agency_notifications order by id")
            assertEquals(1, flyway(source, schema, "0.1.33").migrate().migrationsExecuted)
            assertEquals(before, jdbc.queryForList("select * from agency_notifications order by id"))
            assertEquals(1, jdbc.update(insert, "request", "request", "SUBSCRIPTION_REQUEST_SUBMITTED", "request-id"))
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(insert, "unknown", "unknown", "UNKNOWN", "request-id")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(insert, "missing-target", "missing-target", "SUBSCRIPTION_REQUEST_SUBMITTED", null)
            }
        }

    @Test fun `owner and agency inboxes accept a plan reminder without a process`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            seedLinkedHotelIdentity(jdbc)
            val insert =
                "insert into owner_notifications(id,accommodation_id,owner_id,event_id,kind,title,body," +
                    "expires_at,next_attempt_at,created_at,process_id) " +
                    "values (?,'upgrade-hotel','upgrade-owner',?,?,'t','b',now()+interval '1 day',now(),now(),?)"
            jdbc.update(insert, "reminder", "reminder", "SUBSCRIPTION_EXPIRING", null)
            jdbc.update(insert, "bottleneck", "bottleneck", "PROCESS_BOTTLENECK", "process")
            assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(insert, "x", "x", "PROCESS_BOTTLENECK", null) }
            assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(insert, "y", "y", "SUBSCRIPTION_EXPIRING", "process") }
            val check =
                jdbc.queryForObject(
                    "select pg_get_constraintdef(oid) from pg_constraint " +
                        "where conname='agency_notifications_kind_check' and connamespace=current_schema()::regnamespace",
                    String::class.java,
                )!!
            assertTrue("SUBSCRIPTION_EXPIRING" in check)
        }

    @Test fun `combos compose the foundation and clusters and requests keep one open request per property and always buy months`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()

            fun components(plan: String) =
                jdbc
                    .queryForList(
                        """select c.component_code from subscription_plan_components c
                        join subscription_plan_versions v on v.id=c.plan_version_id where v.plan_code=? and v.is_current""",
                        String::class.java,
                        plan,
                    ).filterNotNull()
                    .toSet()
            val clusters =
                setOf("GUEST_OPERATIONS", "SERVICES_STOCK", "FINANCE_INVOICING", "OPERATIONS_INSIGHTS", "AI_ASSISTANT", "PMS_SYNC")
            assertEquals(emptySet<String>(), components("STARTER"))
            assertEquals(setOf("GUEST_OPERATIONS"), components("PRO"))
            assertEquals(clusters, components("BUSINESS"))
            assertEquals(clusters, components("ENTERPRISE"))

            fun grants(plan: String) =
                jdbc
                    .queryForList(
                        """select e.permission_code from subscription_plan_entitlements e
                        join subscription_plan_versions v on v.id=e.plan_version_id where v.plan_code=? and v.is_current""",
                        String::class.java,
                        plan,
                    ).filterNotNull()
                    .toSet()
            assertEquals(setOf("chatbot.chat.use"), grants("AI_ASSISTANT"))
            assertEquals(setOf("property.pms_sync.onboard", "property.pms_sync.realtime"), grants("PMS_SYNC"))
            assertTrue(grants("BASE").none { it == "chatbot.chat.use" || it.startsWith("property.pms_sync.") })
            assertTrue("property.accommodation.read" in grants("BASE"))
            assertEquals(
                listOf("AGENCY_ADMINISTRATOR"),
                jdbc.queryForList(
                    "select template_code from admin_permission_template_permissions where permission_code='admin.subscription.request'",
                    String::class.java,
                ),
            )
            seedLinkedHotelIdentity(jdbc)
            val hotel = "upgrade-hotel"
            val owner = "upgrade-owner"
            jdbc.update(
                "insert into agency_organizations(id,name,is_active,created_at,updated_at,email) values ('request-agency','Agency',true,now(),now(),'request@example.test')",
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from pg_constraint where conrelid='subscription_requests'::regclass and conname='subscription_requests_operation_months'",
                    Int::class.java,
                ),
            )
            val insert =
                """insert into subscription_requests(id,owner_id,agency_id,operation,plan_code,months,quoted_amount,status,revision,created_by,created_at,updated_at)
                values (?,?,'request-agency','RENEW','PRO',?,0,?,'r',?,now(),now())"""
            jdbc.update(insert, "first", owner, 1, "PENDING_AGENCY", owner)
            jdbc.update(insert, "second", owner, 1, "PENDING_AGENCY", owner)
            jdbc.update("insert into subscription_request_properties(request_id,accommodation_id,is_open) values ('first',?,true)", hotel)
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into subscription_request_properties(request_id,accommodation_id,is_open) values ('second',?,true)",
                    hotel,
                )
            }
            jdbc.update("insert into subscription_request_properties(request_id,accommodation_id,is_open) values ('second',?,false)", hotel)
            // Q38: renewing and changing both buy months, and a change names the subscription it replaces.
            assertThrows(
                DataIntegrityViolationException::class.java,
            ) { jdbc.update(insert, "no-months", owner, null, "PENDING_AGENCY", owner) }
            val change =
                """insert into subscription_requests(id,owner_id,agency_id,subscription_id,subscription_revision,operation,plan_code,months,quoted_amount,status,revision,created_by,created_at,updated_at)
                values (?,'$owner','request-agency',?,?,'CHANGE','PRO',3,0,'PENDING_AGENCY','r','$owner',now(),now())"""
            assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(change, "change-nowhere", null, null) }
            jdbc.update(
                "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,starts_at,expires_at) " +
                    "values ('current',?,'PRO','r','admin',now(),now(),now()+interval '1 month')",
                owner,
            )
            jdbc.update(change, "change-trial", "current", "r")
            // An activated request records the agreed amount; a forwarded one who forwarded it.
            assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(insert, "activated", owner, 1, "ACTIVATED", owner) }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update subscription_requests set status='FORWARDED_TO_ADMIN' where id='first'")
            }
        }

    @Test fun `an Owner holds at most one subscription whatever the number of its hotels`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            seedLinkedHotelIdentity(jdbc)
            jdbc.update(
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                    "values ('other-identity','other@example.test','test-hash',now(),now())",
            )
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                    "values ('other-owner','other@example.test','other-identity','Other',now(),now())",
            )
            val insert =
                "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,starts_at,expires_at) " +
                    "values (?,?,'PRO','r','admin',now(),now(),now()+interval '1 month')"
            jdbc.update(insert, "first", "upgrade-owner")
            assertThrows(DataIntegrityViolationException::class.java) { jdbc.update(insert, "second", "upgrade-owner") }
            jdbc.update(insert, "other", "other-owner")
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from owner_subscriptions where id in ('first','second','other')", Int::class.java),
            )
            // All the Owner's hotels hang on that one subscription.
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values ('upgrade-second','upgrade-owner','Second','UPGRADE2','hotel','active',now(),now())",
            )
            jdbc.update(
                "insert into subscription_properties(accommodation_id,subscription_id) values ('upgrade-hotel','first'),('upgrade-second','first')",
            )
            assertEquals(
                2,
                jdbc.queryForObject("select count(*) from subscription_properties where subscription_id='first'", Int::class.java),
            )
        }

    @Test fun `agency subscription catalog keeps aggregate limits and QR configuration has no orders`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(
                2,
                jdbc.queryForObject("select property_limit from subscription_plan_versions where plan_code='BUSINESS'", Int::class.java),
            )
            assertEquals(
                100,
                jdbc.queryForObject("select room_limit from subscription_plan_versions where plan_code='BUSINESS'", Int::class.java),
            )
            assertTrue(
                jdbc.queryForObject(
                    "select property_limit is null from subscription_plan_versions where plan_code='ENTERPRISE'",
                    Boolean::class.java,
                )!!,
            )
            assertTrue(jdbc.queryForObject("select to_regclass('subscription_orders') is null", Boolean::class.java)!!)
            assertThrows(Exception::class.java) {
                jdbc.update(
                    "insert into subscription_payment_qrs(scope,agency_id,label,image_png,revision,updated_at) values ('agency:missing',null,'QR',decode('01','hex'),'11111111-1111-4111-8111-111111111111',now())",
                )
            }
        }

    @Test fun `concurrent agency administrator removals cannot leave the organization without an administrator`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.11").migrate()
            jdbc.update(
                "insert into agency_organizations(id,name,is_active,created_at,updated_at,email) values ('admin-race','Agency',true,now(),now(),'race@example.test')",
            )
            listOf("a", "b").forEach { id ->
                insertAgencyLogin(jdbc, "admin-$id", "Admin $id", "admin-$id@example.test")
                jdbc.update(
                    "insert into agency_memberships values (?,'admin-race',?,true,now(),null,'ADMINISTRATOR')",
                    "member-$id",
                    "admin-$id",
                )
            }
            val repository =
                com.diid.stayflow.agency.adapter.outbound.persistence
                    .JdbcAgencyWorkspaceRepository(jdbc)
            val transaction =
                org.springframework.transaction.support.TransactionTemplate(
                    org.springframework.jdbc.datasource
                        .DataSourceTransactionManager(source),
                )
            val policy =
                com.diid.stayflow.agency.domain.service
                    .AgencyMembershipPolicy()
            val start = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)
            try {
                val attempts =
                    listOf("a", "b").map { key ->
                        workers.submit(
                            Callable {
                                start.await(5, TimeUnit.SECONDS)
                                try {
                                    transaction.execute {
                                        val organization = requireNotNull(repository.organization("admin-race", true))
                                        val roster = repository.roster(organization.id)
                                        val target = roster.single { it.id == "member-$key" }
                                        policy.requireAdministrator(organization, target)
                                        policy.requireCanEndOrDemote(target, roster)
                                        repository.save(target.changeRole(AgencyMemberRole.CUSTOMER_CARE))
                                    }
                                    true
                                } catch (failure: com.diid.stayflow.agency.domain.exception.AgencyFailure) {
                                    assertEquals("AGENCY_LAST_ADMINISTRATOR", failure.code)
                                    false
                                }
                            },
                        )
                    }
                start.countDown()
                assertEquals(1, attempts.count { it.get(10, TimeUnit.SECONDS) })
                assertEquals(
                    1,
                    jdbc.queryForObject(
                        "select count(*) from agency_memberships where organization_id='admin-race' and is_administrator and ended_at is null",
                        Int::class.java,
                    ),
                )
            } finally {
                workers.shutdownNow()
                workers.awaitTermination(10, TimeUnit.SECONDS)
            }
        }

    private fun withDatabase(test: (DriverManagerDataSource, String, JdbcTemplate) -> Unit) {
        val schema = "migration_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)
        try {
            test(source, schema, jdbc)
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    private fun flyway(
        source: DriverManagerDataSource,
        schema: String,
        target: String = "0.1.0",
        location: Path = migrations,
    ): Flyway =
        Flyway
            .configure()
            .dataSource(source)
            .schemas(schema)
            .defaultSchema(schema)
            .locations("filesystem:${location.toAbsolutePath()}")
            .target(target)
            .load()

    private fun JdbcTemplate.run(script: Path) = execute(Files.readString(script))

    /** The newest migration before [version], whichever migrations other branches number in between. */
    private fun versionBefore(version: String): String =
        migrations
            .listDirectoryEntries("V*__*.sql")
            .map {
                MigrationVersion.fromVersion(
                    it.fileName
                        .toString()
                        .removePrefix("V")
                        .substringBefore("__"),
                )
            }.filter { it < MigrationVersion.fromVersion(version) }
            .max()
            .version

    private fun tables(jdbc: JdbcTemplate): List<String> =
        jdbc
            .queryForList(
                "select table_name from information_schema.tables where table_schema=current_schema() " +
                    "and table_type='BASE TABLE' order by table_name",
                String::class.java,
            ).map { requireNotNull(it) }

    private fun columns(
        jdbc: JdbcTemplate,
        table: String,
    ): List<String> =
        jdbc
            .queryForList(
                "select column_name from information_schema.columns where table_schema=current_schema() " +
                    "and table_name=? order by ordinal_position",
                String::class.java,
                table,
            ).map { requireNotNull(it) }

    private fun rows(
        jdbc: JdbcTemplate,
        table: String,
        selected: List<String> = columns(jdbc, table),
    ): List<String> {
        val projection = selected.joinToString { "\"$it\"" }
        return jdbc
            .queryForList(
                "select row_to_json(t)::text from (select $projection from \"$table\") t order by row_to_json(t)::text",
                String::class.java,
            ).map { requireNotNull(it) }
    }

    private fun snapshot(jdbc: JdbcTemplate) = tables(jdbc).associateWith { rows(jdbc, it) }

    private fun history(jdbc: JdbcTemplate) =
        jdbc.queryForList(
            "select version from flyway_schema_history where version is not null and success order by installed_rank",
            String::class.java,
        )

    private fun catalog(jdbc: JdbcTemplate): List<List<Map<String, Any?>>> =
        listOf(
            "select table_name,column_name,data_type,is_nullable,column_default from information_schema.columns " +
                "where table_schema=current_schema() and table_name<>'flyway_schema_history' order by 1,2",
            "select c.conrelid::regclass::text rel,c.conname,pg_get_constraintdef(c.oid) def from pg_constraint c " +
                "where c.connamespace=current_schema()::regnamespace order by 1,2",
            "select indexname,regexp_replace(indexdef,' ON [^ ]+\\.', ' ON ') def from pg_indexes " +
                "where schemaname=current_schema() and tablename<>'flyway_schema_history' order by 1",
            "select code,domain_code,name,staff_assignable,is_active from authorization_permissions order by 1",
            "select code,name from authorization_role_templates order by 1",
            "select role_code,permission_code from authorization_role_template_permissions order by 1,2",
            "select id,version,definition::text from pms_profiles order by 1",
            "select id,version,bpmn_file::text,name,is_active from bpmn_processes order by 1,2",
        ).map { jdbc.queryForList(it) }

    /** An Agency account of the 0.1.11 schema together with the login identity it signs in through. */
    private fun insertAgencyLogin(
        jdbc: JdbcTemplate,
        id: String,
        name: String,
        email: String,
        active: Boolean = true,
    ) {
        jdbc.update(
            "insert into agency_accounts(id,name,email,is_active,created_at,updated_at) values (?,?,?,?,now(),now())",
            id,
            name,
            email,
            active,
        )
        jdbc.update(
            "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) values (?,lower(btrim(?)),'fixture-not-login',now(),now())",
            "identity-$id",
            email,
        )
        jdbc.update(
            "insert into auth_agency_credentials(agency_account_id,login_identity_id,created_at,updated_at) values (?,?,now(),now())",
            id,
            "identity-$id",
        )
    }

    /** Modern schema fixture: avoid baseline-only reservation/task columns in the legacy upgrade seed. */
    private fun seedHotelIdentity(jdbc: JdbcTemplate) {
        jdbc.update(
            "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                "values ('upgrade-owner','upgrade@example.test','test-hash','Owner',now(),now())",
        )
        seedUpgradeHotel(jdbc)
    }

    /** The same Owner and hotel once the Owner signs in through a login identity instead of its own password. */
    private fun seedLinkedHotelIdentity(jdbc: JdbcTemplate) {
        jdbc.update(
            "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                "values ('upgrade-identity','upgrade@example.test','test-hash',now(),now())",
        )
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                "values ('upgrade-owner','upgrade@example.test','upgrade-identity','Owner',now(),now())",
        )
        seedUpgradeHotel(jdbc)
    }

    private fun seedUpgradeHotel(jdbc: JdbcTemplate) {
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                "values ('upgrade-hotel','upgrade-owner','Hotel','UPGRADE','hotel','active',now(),now())",
        )
    }

    @Test fun `hotel email namespace reserves inactive identities and tracks profile changes atomically`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.5").migrate()
            seedHotelIdentity(jdbc)
            jdbc.update(
                "insert into auth_challenges(id,subject_type,subject_id,purpose,secret_hash," +
                    "expires_at,resend_available_at,created_at,updated_at) " +
                    "values ('old-reset','OWNER','upgrade-owner','PASSWORD_RESET','hash'," +
                    "now()+interval '10 minutes',now()+interval '50 seconds',now()-interval '10 seconds',now())," +
                    "('owner-signin','OWNER','upgrade-owner','EMAIL_VERIFICATION','hash'," +
                    "now()+interval '10 minutes',now()+interval '50 seconds',now()-interval '10 seconds',now())," +
                    "('admin-reset','ADMIN','admin','PASSWORD_RESET','hash',now()+interval '10 minutes',now()+interval '50 seconds',now()-interval '10 seconds',now())",
            )
            assertEquals(1, flyway(source, schema, "0.1.6").migrate().migrationsExecuted)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from auth_challenges where id='old-reset' and invalidated_at is not null and resend_available_at<=now()",
                    Int::class.java,
                ),
            )
            assertEquals(
                2,
                jdbc.queryForObject(
                    "select count(*) from auth_challenges where id in ('owner-signin','admin-reset') and invalidated_at is null and resend_available_at>now()",
                    Int::class.java,
                ),
            )
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                    "values ('inactive','upgrade-hotel','inactive@example.test','Inactive',false,now(),now())",
            )
            val insertConflict =
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update(
                        "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                            "values ('duplicate',' INACTIVE@EXAMPLE.TEST ','hash','Owner',now(),now())",
                    )
                }
            val updateConflict =
                assertThrows(DataIntegrityViolationException::class.java) {
                    jdbc.update("update accommodation_staffs set email=' UPGRADE@EXAMPLE.TEST ' where id='inactive'")
                }
            for (failure in listOf(insertConflict, updateConflict)) {
                val sql = failure.mostSpecificCause as SQLException
                assertEquals("23505", sql.sqlState)
                assertTrue(sql.message.orEmpty().contains("hotel_login_emails_pkey"))
            }
            assertEquals(
                "inactive@example.test",
                jdbc.queryForObject("select email from hotel_login_emails where subject_id='inactive'", String::class.java),
            )
            jdbc.update("update accommodation_staffs set email='new@example.test' where id='inactive'")
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from hotel_login_emails where email='inactive@example.test'", Int::class.java),
            )
            assertEquals(
                "new@example.test",
                jdbc.queryForObject("select email from hotel_login_emails where subject_id='inactive'", String::class.java),
            )
            jdbc.update("delete from accommodation_staffs where id='inactive'")
            assertEquals(0, jdbc.queryForObject("select count(*) from hotel_login_emails where subject_id='inactive'", Int::class.java))
            assertEquals(0, flyway(source, schema, "0.1.6").migrate().migrationsExecuted)
        }

    @Test fun `hotel email namespace permits exactly one concurrent owner or staff registration`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.6").migrate()
            seedHotelIdentity(jdbc)
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val statements =
                    listOf(
                        "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                            "values ('racing-owner',' Race@Example.Test ','hash','Owner',now(),now())",
                        "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) " +
                            "values ('racing-staff','upgrade-hotel','race@example.test','Staff',now(),now())",
                    )
                val futures =
                    statements.map { sql ->
                        pool.submit(
                            Callable {
                                source.connection.use { connection ->
                                    connection.autoCommit = false
                                    ready.countDown()
                                    assertTrue(start.await(10, TimeUnit.SECONDS))
                                    try {
                                        connection.createStatement().use { it.executeUpdate(sql) }
                                        connection.commit()
                                        true
                                    } catch (failure: SQLException) {
                                        connection.rollback()
                                        assertEquals("23505", failure.sqlState)
                                        false
                                    }
                                }
                            },
                        )
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                assertEquals(1, futures.count { it.get(20, TimeUnit.SECONDS) })
                assertEquals(
                    1,
                    jdbc.queryForObject("select count(*) from hotel_login_emails where email='race@example.test'", Int::class.java),
                )
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

    @Test fun `hotel namespace migration reports existing cross type collisions without changing records`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.5").migrate()
            seedHotelIdentity(jdbc)
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                    "values ('collision','upgrade-hotel',' UPGRADE@EXAMPLE.TEST ','Inactive',false,now(),now())",
            )
            val before = snapshot(jdbc).filterKeys { it != "flyway_schema_history" }
            assertThrows(FlywayException::class.java) { flyway(source, schema, "0.1.6").migrate() }
            assertEquals(before, snapshot(jdbc).filterKeys { it != "flyway_schema_history" })
            assertTrue("0.1.6" !in history(jdbc))
        }

    @Test fun `business day migration permits one open date and retains closed history`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.4").migrate()
            val hotel = jdbc.queryForObject("select id from accommodations order by id limit 1", String::class.java)!!
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", hotel)
            flyway(source, schema, "0.1.5").migrate()
            val existing =
                jdbc.queryForMap(
                    "select id,business_date from finance_business_days where accommodation_id=? and closed_at is null",
                    hotel,
                )
            val originalDate = (existing["business_date"] as java.sql.Date).toLocalDate()
            val id = existing["id"] as String

            fun insert(
                id: String,
                date: String,
            ) = jdbc.update(
                "insert into finance_business_days(id,accommodation_id,business_date,opened_at) values (?,?,?::date,now())",
                id,
                hotel,
                date,
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                insert("day-2", originalDate.plusDays(1).toString())
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update finance_business_days set closed_at=now() where id=?", id)
            }
            jdbc.update(
                "update finance_business_days set closed_at=now(),closed_by_actor_type='OWNER',closed_by_actor_id='owner' where id=?",
                id,
            )
            insert("day-2", originalDate.plusDays(1).toString())
            assertThrows(DataIntegrityViolationException::class.java) {
                insert("duplicate", originalDate.toString())
            }
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from finance_business_days where accommodation_id=? and closed_at is null",
                    Int::class.java,
                    hotel,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from finance_business_days where accommodation_id=? and closed_at is not null",
                    Int::class.java,
                    hotel,
                ),
            )
            flyway(source, schema, "0.1.5").validate()
        }

    @Test fun `no PMS upgrade runs unselected hotels natively and makes StayFlow the only default`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            for ((id, profile, deleted) in listOf(
                Triple("unselected-hotel", null, false),
                Triple("unselected-deleted", null, true),
                Triple("external-hotel", "KiotViet", false),
            )) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,deleted_at,created_at,updated_at) " +
                        "values (?,?,?,?,'hotel','active',?,?,'2026-10-01T00:00:00Z','2026-10-01T00:00:00Z')",
                    id,
                    DEMO_OWNER,
                    id,
                    id,
                    profile,
                    if (deleted) java.sql.Timestamp.valueOf("2026-10-02 00:00:00") else null,
                )
            }
            val demoDays = jdbc.queryForList("select * from finance_business_days where accommodation_id=?", DEMO_HOTEL)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(
                listOf(
                    mapOf("id" to "external-hotel", "pms_profile_id" to "KiotViet"),
                    mapOf("id" to "unselected-deleted", "pms_profile_id" to "StayFlow"),
                    mapOf("id" to "unselected-hotel", "pms_profile_id" to "StayFlow"),
                ),
                jdbc.queryForList(
                    "select id,pms_profile_id from accommodations where id in " +
                        "('unselected-hotel','unselected-deleted','external-hotel') order by id",
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from accommodations where updated_at<>'2026-10-01T00:00:00Z' and id in " +
                        "('unselected-hotel','unselected-deleted','external-hotel')",
                    Int::class.java,
                ),
            )
            // Only the converted live hotel starts accounting tracking; an existing native one keeps its open day.
            assertEquals(
                listOf("unselected-hotel"),
                jdbc.queryForList(
                    "select accommodation_id from finance_business_days where closed_at is null and accommodation_id in " +
                        "('unselected-hotel','unselected-deleted','external-hotel') order by 1",
                    String::class.java,
                ),
            )
            assertEquals(demoDays, jdbc.queryForList("select * from finance_business_days where accommodation_id=?", DEMO_HOTEL))
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values ('new-hotel',?,'New','NEW','hotel','active',now(),now())",
                DEMO_OWNER,
            )
            assertEquals(
                "StayFlow",
                jdbc.queryForObject("select pms_profile_id from accommodations where id='new-hotel'", String::class.java),
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update accommodations set pms_profile_id=null where id='external-hotel'")
            }
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `do-not-disturb removal drops only the guest preference and keeps stays and staff deferrals`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            // An in-house guest asked for do-not-disturb, and staff deferred the stayover cleaning of that stay.
            jdbc.update(
                "insert into reservations(id,accommodation_id,room_id,room_type_id,code,rate_plan,status,starts_at,expires_at," +
                    "checked_in_at,occupancy_applied_at,do_not_disturb_until) values ('dnd-stay',?,'stayflow-demo-room-101'," +
                    "'stayflow-demo-type-double','DND00001','DAY','IN_HOUSE',now(),now()+interval '1 day',now(),now()," +
                    "now()+interval '1 hour')",
                DEMO_HOTEL,
            )
            jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content,status,origin," +
                    "deferred_at,deferred_until,waiting_pause_millis,created_at,updated_at) values ('dnd-cleaning',?," +
                    "'stayflow-demo-room-101','dnd-stay','house_keeping','Dọn phòng','broadcasted','scheduled_housekeeping'," +
                    "now(),now()+interval '2 hours',60000,now(),now())",
                DEMO_HOTEL,
            )
            val kept = columns(jdbc, "reservations").filterNot { it == "do_not_disturb_until" }
            val stays = rows(jdbc, "reservations", kept)
            val requests = rows(jdbc, "requests")
            assertEquals(1, stays.count { "\"id\":\"dnd-stay\"" in it })
            assertEquals(1, requests.count { "\"id\":\"dnd-cleaning\"" in it })
            flyway(source, schema, "0.1.11").migrate()
            assertFalse(columns(jdbc, "reservations").contains("do_not_disturb_until"))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from pg_constraint where conname='reservations_dnd_occupied_ck'",
                    Int::class.java,
                ),
            )
            assertEquals(stays, rows(jdbc, "reservations", kept))
            assertEquals(requests, rows(jdbc, "requests"))
            assertTrue(columns(jdbc, "requests").containsAll(listOf("deferred_at", "deferred_until", "waiting_pause_millis")))
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `stay kind upgrade names every existing stay, checks out finalized ones and fixes the kind (T11)`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.0").migrate()
            jdbc.run(billingData)
            flyway(source, schema, "0.1.10").migrate()
            for ((id, ratePlan) in listOf("walk-in" to "'DAY'", "external" to "null")) {
                jdbc.update(
                    "insert into reservations(id,accommodation_id,room_id,room_type_id,code,rate_plan,status,starts_at,expires_at," +
                        "checked_in_at) values (?,'upgrade-hotel','upgrade-room','upgrade-type',?,$ratePlan,'IN_HOUSE',now()," +
                        "now()+interval '1 day',now())",
                    id,
                    id
                        .uppercase()
                        .replace("-", "")
                        .padEnd(8, '0')
                        .take(8),
                )
            }
            val finalizedAt =
                jdbc.queryForObject("select checkout_finalized_at from reservations where id='closed'", java.sql.Timestamp::class.java)
            val untouched = columns(jdbc, "reservations") - setOf("status", "checked_out_at", "do_not_disturb_until")
            val before = rows(jdbc, "reservations", untouched)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(before, rows(jdbc, "reservations", untouched))
            assertEquals(
                listOf(
                    listOf("active", "GUEST_QR", "IN_HOUSE"),
                    listOf("closed", "GUEST_QR", "CHECKED_OUT"),
                    listOf("expired", "GUEST_QR", "IN_HOUSE"),
                    listOf("external", "EXTERNAL", "IN_HOUSE"),
                    listOf("future", "GUEST_QR", "IN_HOUSE"),
                    listOf("upgrade-booking-room", "BOOKING", "PENDING"),
                    listOf("walk-in", "WALK_IN", "IN_HOUSE"),
                ),
                jdbc
                    .queryForList(
                        "select id,stay_kind,status from reservations where id in " +
                            "('active','closed','expired','external','future','upgrade-booking-room','walk-in') order by id",
                    ).map { listOf(it["id"], it["stay_kind"], it["status"]) },
            )
            assertEquals(
                finalizedAt,
                jdbc.queryForObject("select checked_out_at from reservations where id='closed'", java.sql.Timestamp::class.java),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from reservations where booking_id is null and checkout_finalized_at is null " +
                        "and checked_out_at is not null",
                    Int::class.java,
                ),
            )
            val stay =
                "insert into reservations(id,accommodation_id,room_id,room_type_id,code,stay_kind,rate_plan,status,starts_at,expires_at"
            val room = "'x','upgrade-hotel','upgrade-room','upgrade-type','X0000001'"
            for (refused in listOf(
                // No default: a writer names what it creates.
                "insert into reservations(id,accommodation_id,room_id,code,expires_at) values ('x','upgrade-hotel','upgrade-room','X1',now())",
                "$stay,checked_in_at) values ($room,'UNKNOWN',null,'IN_HOUSE',now(),now(),now())",
                "$stay,checked_in_at) values ($room,'EXTERNAL','DAY','IN_HOUSE',now(),now(),now())",
                "$stay,checked_in_at) values ($room,'GUEST_QR',null,'IN_HOUSE',now(),now(),now())",
                "$stay,checked_in_at) values ($room,'WALK_IN',null,'IN_HOUSE',now(),now(),now())",
                "$stay) values ($room,'GUEST_QR',null,'CHECKED_OUT',now(),now())",
                "$stay,booking_id) values ($room,'WALK_IN','DAY','PENDING',now(),now(),'upgrade-booking')",
                "update reservations set stay_kind='WALK_IN' where id='external'",
                // Only the trigger refuses this one: a pending money-free stay passes every check, yet its kind is fixed.
                "update reservations set stay_kind='EXTERNAL' where id='active'",
                "update reservations set status='CHECKED_OUT' where id='active'",
            )) {
                assertThrows(DataIntegrityViolationException::class.java, { jdbc.update(refused) }, refused)
            }
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=now(),checkout_finalized_at=now() where id='external'",
            )
            assertEquals(
                "YES",
                jdbc.queryForObject(
                    "select is_nullable from information_schema.columns where table_schema=? " +
                        "and table_name='reservation_checkout_intents' and column_name='original_price'",
                    String::class.java,
                    schema,
                ),
            )
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `voice end reason upgrade leaves closed sessions unexplained and accepts a reason only on a closed session`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            val owner = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, DEMO_HOTEL)
            jdbc.update(
                "insert into communication_channels(id,accommodation_id,name,created_at,updated_at) values ('voice-channel',?,'Internal',now(),now())",
                DEMO_HOTEL,
            )
            jdbc.update(
                "insert into voice_sessions(id,accommodation_id,channel_id,owner_id,joined_at,left_at,last_seen_at) " +
                    "values ('closed-before',?,'voice-channel',?,now() - interval '1 hour',now() - interval '59 minutes',now() - interval '1 hour')",
                DEMO_HOTEL,
                owner,
            )
            jdbc.update(
                "insert into voice_sessions(id,accommodation_id,channel_id,owner_id,joined_at,last_seen_at) " +
                    "values ('active-before',?,'voice-channel',?,now(),now())",
                DEMO_HOTEL,
                owner,
            )
            val before = columns(jdbc, "voice_sessions")
            val sessions = rows(jdbc, "voice_sessions", before)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(sessions, rows(jdbc, "voice_sessions", before))
            assertEquals(
                0,
                jdbc.queryForObject("select count(end_reason) from voice_sessions", Int::class.java),
            )
            assertEquals(1, jdbc.update("update voice_sessions set end_reason='CONNECT_TIMEOUT' where id='closed-before'"))
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update voice_sessions set end_reason='NOT_A_REASON' where id='closed-before'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update voice_sessions set end_reason='LEFT' where id='active-before'")
            }
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `ticket routing upgrade keeps Admin and Owner notices and lets them carry hotel tickets`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.10").migrate()
            val owner = jdbc.queryForObject("select owner_id from accommodations where id=?", String::class.java, DEMO_HOTEL)
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                    "('routing-admin','Admin','routing-admin@example.test','test-only','test-only',now(),now())",
            )
            jdbc.update(
                "insert into support_tickets(id,code,accommodation_id,sender_type,sender_id,category,content,status," +
                    "handling_party,created_at,updated_at) values ('routing-ticket','TK26-0001',?,'OWNER',?,'BUG','test-only'," +
                    "'OPEN','ADMIN',now(),now())",
                DEMO_HOTEL,
                owner,
            )

            fun notice(
                id: String,
                kind: String,
                hotel: String?,
            ) = jdbc.update(
                "insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,accommodation_id,created_at) " +
                    "values (?,'routing-admin',?,?,'test-only','test-only','routing-ticket',?,now())",
                id,
                "routing-ticket:$id",
                kind,
                hotel,
            )
            jdbc.update(
                "insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,created_at) values " +
                    "('routing-before','routing-admin','routing-ticket:before','SUPPORT_TICKET_OPENED','test-only','test-only'," +
                    "'routing-ticket',now())",
            )
            jdbc.update(
                "insert into owner_notifications(id,accommodation_id,owner_id,event_id,kind,title,body,expires_at,next_attempt_at," +
                    "created_at,process_id) values ('owner-before',?,?,'routing-owner:before','PROCESS_BOTTLENECK','test-only'," +
                    "'test-only',now(),now(),now(),'routing-process')",
                DEMO_HOTEL,
                owner,
            )
            val ownerColumns = columns(jdbc, "owner_notifications")
            val ownerNotices = rows(jdbc, "owner_notifications", ownerColumns)
            val before = columns(jdbc, "admin_notifications")
            val notices = rows(jdbc, "admin_notifications", before)
            flyway(source, schema, "0.1.11").migrate()
            assertEquals(notices, rows(jdbc, "admin_notifications", before))
            assertEquals(ownerNotices, rows(jdbc, "owner_notifications", ownerColumns))
            assertEquals(
                0,
                jdbc.queryForObject("select count(accommodation_id) from admin_notifications", Int::class.java),
            )
            assertEquals(1, notice("routing-opened", "SUPPORT_TICKET_OPENED", DEMO_HOTEL))
            assertEquals(1, notice("routing-transferred", "SUPPORT_TICKET_TRANSFERRED", DEMO_HOTEL))
            assertEquals(1, notice("routing-replied", "SUPPORT_TICKET_REPLIED", DEMO_HOTEL))
            assertEquals(1, notice("routing-own", "SUPPORT_TICKET_REPLIED", null))
            assertThrows(DataIntegrityViolationException::class.java) {
                notice("routing-unknown", "SUPPORT_TICKET_STATUS_CHANGED", DEMO_HOTEL)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                notice("routing-ghost", "SUPPORT_TICKET_REPLIED", "no-such-hotel")
            }

            fun ownerNotice(
                id: String,
                kind: String,
                process: String?,
                ticket: String?,
                push: String = "NOT_REQUESTED",
            ) = jdbc.update(
                "insert into owner_notifications(id,accommodation_id,owner_id,event_id,kind,title,body,push_status,expires_at," +
                    "next_attempt_at,created_at,process_id,ticket_id) values (?,?,?,?,?,'test-only','test-only',?,now(),now(),now(),?,?)",
                id,
                DEMO_HOTEL,
                owner,
                "routing-owner:$id",
                kind,
                push,
                process,
                ticket,
            )
            assertEquals(1, ownerNotice("owner-replied", "SUPPORT_TICKET_REPLIED", null, "routing-ticket"))
            assertEquals(1, ownerNotice("owner-status", "SUPPORT_TICKET_STATUS_CHANGED", null, "routing-ticket"))
            assertEquals(1, ownerNotice("owner-process", "PROCESS_BOTTLENECK", "routing-process", null, "PENDING"))
            assertThrows(DataIntegrityViolationException::class.java) {
                ownerNotice("owner-no-ticket", "SUPPORT_TICKET_REPLIED", null, null)
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                ownerNotice("owner-both", "SUPPORT_TICKET_REPLIED", "routing-process", "routing-ticket")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                ownerNotice("owner-process-with-ticket", "PROCESS_BOTTLENECK", null, "routing-ticket")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                ownerNotice("owner-unknown", "TASK_AVAILABLE", null, "routing-ticket")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                ownerNotice("owner-ghost", "SUPPORT_TICKET_REPLIED", null, "no-such-ticket")
            }

            fun indexDefinition(name: String) =
                jdbc.queryForObject(
                    "select indexdef from pg_indexes where schemaname=current_schema() and indexname=?",
                    String::class.java,
                    name,
                )!!
            assertTrue(
                indexDefinition("admin_notifications_accommodation")
                    .endsWith("(accommodation_id) WHERE (accommodation_id IS NOT NULL)"),
                "the Admin notice foreign key to the hotel is indexed",
            )
            assertTrue(
                indexDefinition("owner_notifications_ticket").endsWith("(ticket_id) WHERE (ticket_id IS NOT NULL)"),
                "the Owner notice foreign key to the ticket is indexed",
            )
            flyway(source, schema, "0.1.11").validate()
        }

    @Test fun `optional booking channel migration preserves answers allows unknown and retains the enum constraint`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.5").migrate()
            val hotel = jdbc.queryForObject("select id from accommodations order by id limit 1", String::class.java)!!

            fun insert(
                id: String,
                code: String,
                channel: String?,
            ) = jdbc.update(
                "insert into guest_checkin_groups(id,accommodation_id,code,check_in_date,check_out_date,purpose," +
                    "ota_source,status,expires_at,created_at,updated_at) values (?,?,?,date '2026-10-13',date '2026-10-14'," +
                    "'leisure',?,'SUBMITTED',now()+interval '7 days',now(),now())",
                id,
                hotel,
                code,
                channel,
            )
            insert("known-channel", "ABC123", "agoda")
            val before = rows(jdbc, "guest_checkin_groups")
            val migration = flyway(source, schema, "0.1.6")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(before, rows(jdbc, "guest_checkin_groups"))
            assertEquals(
                "YES",
                jdbc.queryForObject(
                    "select is_nullable from information_schema.columns where table_schema=current_schema() " +
                        "and table_name='guest_checkin_groups' and column_name='ota_source'",
                    String::class.java,
                ),
            )
            insert("unknown-channel", "ABC124", null)
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_checkin_groups where ota_source is null", Int::class.java))
            assertThrows(
                DataIntegrityViolationException::class.java,
            ) { insert("invalid-channel", "ABC125", "unknown") }
            assertEquals(0, migration.migrate().migrationsExecuted)
            // The added statement itself is rerunnable without touching answers.
            jdbc.execute("alter table guest_checkin_groups alter column ota_source drop not null")
            assertEquals(2, jdbc.queryForObject("select count(*) from guest_checkin_groups", Int::class.java))
            withDatabase { freshSource, freshSchema, fresh ->
                assertEquals(8, flyway(freshSource, freshSchema, "0.1.6").migrate().migrationsExecuted)
                assertEquals(
                    "YES",
                    fresh.queryForObject(
                        "select is_nullable from information_schema.columns where table_schema=current_schema() " +
                            "and table_name='guest_checkin_groups' and column_name='ota_source'",
                        String::class.java,
                    ),
                )
            }
        }

    @Test fun `guest web push migration preserves stays and constrains encrypted subscriptions and delivery state`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.6").migrate()
            val before = rows(jdbc, "reservations")
            flyway(source, schema, "0.1.7").migrate()
            assertEquals(before, rows(jdbc, "reservations"))
            assertTrue("sealed_subscription" in columns(jdbc, "notification_guest_web_push_devices"))
            assertTrue("endpoint" !in columns(jdbc, "notification_guest_web_push_devices"))

            fun device(
                session: String,
                hash: String,
            ) = jdbc.update(
                "insert into notification_guest_web_push_devices values(?, 'upgrade-hotel', 'future', ?, 'sealed-ciphertext', 'vi')",
                session,
                hash,
            )
            listOf("device-one", "device-two", "device-three").forEach { id ->
                jdbc.update(
                    """insert into auth_guest_device_sessions
                        (id,token_hash,reservation_id,accommodation_id,origin,token_expires_at,expires_at,created_at)
                        values(?,?,'future','upgrade-hotel','https://guest.example.test',now()+interval '1 day',now()+interval '1 day',now())""",
                    id,
                    "hash-$id",
                )
            }
            device("device-one", "a".repeat(64))
            assertThrows(DataIntegrityViolationException::class.java) { device("missing-session", "b".repeat(64)) }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update notification_guest_web_push_devices set reservation_id='wrong-stay'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update notification_guest_web_push_devices set accommodation_id='wrong-hotel'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update notification_guest_web_push_devices set language='fr'")
            }
            assertThrows(DataIntegrityViolationException::class.java) { device("device-two", "a".repeat(64)) }
            assertThrows(DataIntegrityViolationException::class.java) { device("device-three", "invalid") }
            jdbc.update(
                """insert into notification_guest_web_push_deliveries
                    (id,session_id,accommodation_id,reservation_id,channel_id,message_id,created_at,not_before,expires_at)
                    values('delivery','device-one','upgrade-hotel','future','channel','message',now(),now(),now()+interval '1 hour')""",
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update notification_guest_web_push_deliveries set status='UNKNOWN'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update notification_guest_web_push_deliveries set attempts=-1")
            }
            jdbc.update("delete from auth_guest_device_sessions where id='device-one'")
            assertEquals(0, jdbc.queryForObject("select count(*) from notification_guest_web_push_devices", Int::class.java))
            assertEquals(1, jdbc.queryForObject("select count(*) from notification_guest_web_push_deliveries", Int::class.java))
        }

    @Test fun `checkout conversation migration preserves stays and enforces channel ownership scope`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.6").migrate()
            val before = rows(jdbc, "reservations")
            val migration = flyway(source, schema, "0.1.7")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(before, rows(jdbc, "reservations"))
            assertTrue("checkout_reservation_id" in columns(jdbc, "communication_channels"))
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) " +
                    "values ('checkout-desk','upgrade-hotel','checkout@example.test','Reception',now(),now())",
            )

            fun channel(
                id: String,
                stay: String,
                voice: Boolean = false,
            ) = jdbc.update(
                "insert into communication_channels(id,accommodation_id,name,checkout_reservation_id," +
                    "is_voice_open,created_at,updated_at) " +
                    "values (?,'upgrade-hotel','Checkout',?,?,now(),now())",
                id,
                stay,
                voice,
            )
            channel("checkout-one", "future")
            channel("checkout-two", "future")
            assertThrows(DataIntegrityViolationException::class.java) { channel("checkout-voice", "future", true) }
            assertThrows(DataIntegrityViolationException::class.java) { channel("checkout-missing", "missing") }

            fun claim(
                channel: String,
                receptionist: String,
                instant: String = "2026-10-14T00:00:00Z",
            ) = jdbc.update(
                "insert into booking_checkout_conversations(accommodation_id,reservation_id,requested_at," +
                    "channel_id,receptionist_staff_id) " +
                    "values ('upgrade-hotel','future',?::timestamptz,?,?)",
                instant,
                channel,
                receptionist,
            )
            claim("checkout-one", "checkout-desk")
            assertThrows(DataIntegrityViolationException::class.java) { claim("checkout-two", "checkout-desk") }
            assertThrows(DataIntegrityViolationException::class.java) {
                claim("checkout-two", "missing", "2026-10-14T00:01:00Z")
            }
            claim("checkout-two", "checkout-desk", "2026-10-14T00:01:00Z")
            assertEquals(2, jdbc.queryForObject("select count(*) from booking_checkout_conversations", Int::class.java))
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `guest device session migration preserves stays and stores only constrained hashed credentials`() =
        withDatabase { source, schema, jdbc ->
            // This fixture is the immutable V0_0_0 shape, including reservation_guest_links removed in V0_1_0.
            flyway(source, schema, "0.0.0").migrate()
            jdbc.run(oldData)
            flyway(source, schema, "0.1.5").migrate()
            val before = rows(jdbc, "reservations")
            val migration = flyway(source, schema, "0.1.6")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(before, rows(jdbc, "reservations"))
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_guest_device_sessions", Int::class.java))
            assertTrue("token_hash" in columns(jdbc, "auth_guest_device_sessions"))
            assertTrue("token" !in columns(jdbc, "auth_guest_device_sessions"))

            fun insert(
                id: String,
                hash: String,
                reservation: String,
                expiry: String,
            ) = jdbc.update(
                "insert into auth_guest_device_sessions(id,token_hash,reservation_id,accommodation_id,origin,token_issued_at," +
                    "token_expires_at,expires_at,created_at) values (?, ?, ?, 'upgrade-hotel', 'https://guest.example.test'," +
                    "now()-interval '1 hour', now()+interval '1 day', $expiry, now())",
                id,
                hash,
                reservation,
            )
            insert("device-a", "hashed-fixture-a", "future", "now()+interval '400 days'")
            assertThrows(DataIntegrityViolationException::class.java) {
                insert("device-b", "hashed-fixture-a", "future", "now()+interval '400 days'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                insert("device-c", "hashed-fixture-c", "missing", "now()+interval '400 days'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                insert("device-d", "hashed-fixture-d", "future", "now()-interval '1 day'")
            }
            assertEquals(0, migration.migrate().migrationsExecuted)
            jdbc.update("delete from reservations where id='future'")
            assertEquals(0, jdbc.queryForObject("select count(*) from auth_guest_device_sessions", Int::class.java))
        }

    @Test fun `persistent login migration removes legacy coupling and classifies staff duty permissions`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.4").migrate()
            jdbc.execute(
                """insert into auth_refresh_sessions
                (id,subject_type,subject_id,refresh_jti,family_id,token_hash,issued_at,expires_at,created_at,updated_at,revoked_at)
                select id,'ADMIN','migration-admin',id,id,'synthetic',timestamptz '2025-12-01 00:00:00+00',
                    case when id='expired' then now()-interval '1 day' else now()+interval '1 day' end,
                    timestamptz '2025-12-01 00:00:00+00',timestamptz '2025-12-01 00:00:00+00',
                    case when id='revoked' then timestamptz '2026-01-01 00:00:00+00' else null end
                from (values ('live'),('expired'),('revoked')) as sessions(id)""",
            )
            val before =
                jdbc.queryForList(
                    "select code,domain_code,name,staff_assignable,is_active from authorization_permissions order by code",
                )
            val migration = flyway(source, schema, "0.1.5")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(3, jdbc.queryForObject("select count(*) from auth_refresh_sessions where revoked_at is not null", Int::class.java))
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select revoked_at=timestamptz '2026-01-01 00:00:00+00' from auth_refresh_sessions where id='revoked'",
                    Boolean::class.java,
                ),
            )
            assertEquals(
                before,
                jdbc.queryForList(
                    "select code,domain_code,name,staff_assignable,is_active from authorization_permissions " +
                        "where code not in ('finance.business_day.read','finance.business_day.close','analytic.process.replay') order by code",
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from information_schema.columns where table_schema=current_schema() and table_name='auth_refresh_sessions' and column_name in ('expires_at','work_shift_id')",
                    Int::class.java,
                ),
            )
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select requires_work_shift from authorization_permissions where code='booking.stay.check_out'",
                    Boolean::class.java,
                ),
            )
            assertEquals(
                false,
                jdbc.queryForObject(
                    "select requires_work_shift from authorization_permissions where code='property.room.read'",
                    Boolean::class.java,
                ),
            )
            assertEquals(
                false,
                jdbc.queryForObject(
                    "select requires_work_shift from authorization_permissions where code='communication.channel.read'",
                    Boolean::class.java,
                ),
            )
            assertEquals(
                mapOf("finance.business_day.read" to false, "finance.business_day.close" to true),
                jdbc
                    .queryForList("select code,requires_work_shift from authorization_permissions where code like 'finance.business_day.%'")
                    .associate { it["code"] to it["requires_work_shift"] },
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from information_schema.tables where table_schema=current_schema() and table_name='auth_pending_logins'",
                    Int::class.java,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from bpmn_processes where id='Process_StaffTask' and version=1 and is_active",
                    Int::class.java,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from pg_indexes where schemaname=current_schema() and indexname='requests_staff_process_case_uq'",
                    Int::class.java,
                ),
            )
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `0_1_29 upgrade keeps the checkout inspection policy rows and backfills the inspection choice`() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            val policy =
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,'upgrade-hotel',?,cast(? as jsonb),now(),now())"
            jdbc.update(policy, "upgrade-inspection", "stay.checkout_inspection", "{\"required\":false}")
            jdbc.update(policy, "upgrade-vat", "tax.vat", "{\"enabled\":true,\"percent\":8}")
            val intent =
                "insert into reservation_checkout_intents(accommodation_id,reservation_id,requested_at,trigger_source," +
                    "inspection_required,original_price,inspection_task_id,finalized_at) " +
                    "values ('upgrade-hotel',?,now(),'RECEPTION',?,'{\"baseAmount\":500000}'::jsonb,?,?)"
            // Sent with its task, sent without any task (open and finalized), and settled as "no inspection".
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                    "values ('upgrade-inspection-task','upgrade-hotel','house_keeping','Synthetic inspection','broadcasted','manual',now(),now())",
            )
            for (id in listOf("a-sent", "b-sent-no-task", "c-sent-no-task-finalized", "d-no-inspection")) {
                jdbc.update(
                    "insert into reservations(id,accommodation_id,status,starts_at,expires_at) " +
                        "values (?,'upgrade-hotel','IN_HOUSE',now(),now()+interval '1 day')",
                    id,
                )
            }
            jdbc.update(intent, "a-sent", true, "upgrade-inspection-task", null)
            jdbc.update(intent, "b-sent-no-task", true, null, null)
            jdbc.update(intent, "c-sent-no-task-finalized", true, null, Timestamp.from(Instant.now()))
            jdbc.update(intent, "d-no-inspection", false, null, null)
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "select 'sent-booking',accommodation_id,'BK26-0003',booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at from bookings where id='upgrade-booking'",
            )
            val checkout =
                "insert into booking_checkouts(id,accommodation_id,booking_id,trigger_source,inspection_required," +
                    "inspection_task_ids,initiated_at,created_at,updated_at) " +
                    "values (?,'upgrade-hotel',?,'RECEPTION',?,cast(? as text[]),now(),now(),now())"
            jdbc.update(checkout, "upgrade-checkout", "upgrade-booking", false, "{}")
            jdbc.update(checkout, "sent-checkout", "sent-booking", true, "{}")
            assertTrue("inspection_skipped_at" !in columns(jdbc, "reservation_checkout_intents"))

            flyway(source, schema, "0.1.29").migrate()

            // The policy rows stay for the previous release; no policy is removed.
            assertEquals(
                listOf("stay.checkout_inspection", "tax.vat"),
                jdbc.queryForList(
                    "select key from business_policies where accommodation_id = 'upgrade-hotel' order by key",
                    String::class.java,
                ),
            )
            // Sent with a task stays sent; sent without a task (open) is not chosen yet; a finished attempt is untouched;
            // an attempt settled as "no inspection" reads as skipped.
            assertEquals(
                listOf(
                    Triple("a-sent", true, false),
                    Triple("b-sent-no-task", false, false),
                    Triple("c-sent-no-task-finalized", true, false),
                    Triple("d-no-inspection", false, true),
                ),
                jdbc.query(
                    "select reservation_id, inspection_required, inspection_skipped_at is not null " +
                        "from reservation_checkout_intents order by reservation_id",
                ) { rows, _ -> Triple(rows.getString(1), rows.getBoolean(2), rows.getBoolean(3)) },
            )
            assertEquals(
                listOf(Triple("sent-checkout", false, false), Triple("upgrade-checkout", false, true)),
                jdbc.query(
                    "select id, inspection_required, inspection_skipped_at = initiated_at " +
                        "from booking_checkouts order by id",
                ) { rows, _ -> Triple(rows.getString(1), rows.getBoolean(2), rows.getBoolean(3)) },
            )
            flyway(source, schema, "0.1.29").validate()
        }

    @Test fun `consolidated operational upgrade preserves existing records and matches a fresh schema`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.4").migrate()
            val kept =
                tables(jdbc)
                    .filterNot {
                        it in
                            setOf(
                                "flyway_schema_history",
                                "auth_pending_logins",
                                "authorization_permissions",
                                "authorization_role_template_permissions",
                            )
                    }.associateWith { table ->
                        columns(jdbc, table).filterNot { table == "auth_refresh_sessions" && it in setOf("expires_at", "work_shift_id") }
                    }
            val before = kept.mapValues { (table, selected) -> rows(jdbc, table, selected) }
            val migration = flyway(source, schema, "0.1.5")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            before.forEach { (table, records) ->
                val after = rows(jdbc, table, kept.getValue(table))
                val retained = if (table == "bpmn_processes") after.filterNot { it.contains("\"id\":\"Process_StaffTask\"") } else after
                assertEquals(records, retained, table)
            }
            assertTrue(columns(jdbc, "service_orders").contains("vat_percent"))
            assertTrue(columns(jdbc, "rooms").contains("status_generation"))
            assertTrue(columns(jdbc, "reservations").contains("do_not_disturb_until"))
            assertTrue(columns(jdbc, "requests").containsAll(listOf("processing_started_at", "deferred_until", "inspection_for_task_id")))
            assertTrue(
                tables(
                    jdbc,
                ).containsAll(
                    listOf(
                        "finance_business_days",
                        "checkout_invoice_jobs",
                        "room_status_changes",
                        "service_order_stock_adjustments",
                        "diflow_event_retries",
                    ),
                ),
            )
            assertEquals(listOf("0.0.0", "0.1.0", "0.1.1", "0.1.2", "0.1.3", "0.1.4", "0.1.5"), history(jdbc))
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(7, flyway(freshSource, freshSchema, "0.1.5").migrate().migrationsExecuted)
                assertEquals(catalog(jdbc), catalog(freshJdbc))
            }
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `PTT migration preserves released operational rows and creates empty scoped registrations`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.3").migrate()
            val before = snapshot(jdbc).filterKeys { it != "flyway_schema_history" }
            assertEquals(1, flyway(source, schema, "0.1.4").migrate().migrationsExecuted)
            for ((table, records) in before) assertEquals(records, rows(jdbc, table), table)
            assertTrue(
                columns(
                    jdbc,
                    "communication_ptt_devices",
                ).containsAll(listOf("staff_id", "channel_id", "token", "expires_at", "wake_receipts")),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from communication_ptt_devices", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_checkin_submissions", Int::class.java))
            assertEquals(0, flyway(source, schema, "0.1.4").migrate().migrationsExecuted)
        }

    @Test fun `trial request migration keys earlier phones like the application and guards the cancel reason`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.8").migrate()
            val legacy =
                "insert into support_trial_requests(id,code,full_name,phone,email,need,status,created_at,updated_at,language) " +
                    "values (?,?,'An',?,'an@example.test','Demo',?,now(),now(),'vi')"
            jdbc.update(legacy, "trial-plus", "TR-ABC123", "+84 (901) 000.001", "OPEN")
            jdbc.update(legacy, "trial-zero", "TR-DEF456", "0084-902-000-002", "OPEN")
            jdbc.update(legacy, "trial-local", "TR-GHI789", " 0903 000 003 ", "CANCELLED")
            jdbc.update(legacy, "trial-dashes", "TR-JKL012", " -- ", "OPEN")
            flyway(source, schema, "0.1.9").migrate()
            assertEquals(
                mapOf("trial-plus" to "0901000001", "trial-zero" to "0902000002", "trial-local" to "0903000003", "trial-dashes" to "--"),
                jdbc.queryForList("select id, phone_key from support_trial_requests").associate { it["id"] to it["phone_key"] },
            )
            // An earlier cancellation has no reason, and the eight-character codes stay as they were.
            assertEquals(
                listOf<String?>(null),
                jdbc.queryForList("select cancel_reason from support_trial_requests where status='CANCELLED'", String::class.java),
            )
            val insert =
                "insert into support_trial_requests" +
                    "(id,code,full_name,phone,phone_key,email,need,status,cancel_reason,cancel_note,created_at,updated_at,language) " +
                    "values (?,?,'An','0904','0904','an@example.test','Demo',?,?,?,now(),now(),'vi')"
            jdbc.update(insert, "trial-cancelled", "TR-43YN", "CANCELLED", "OTHER", "Khách dùng phần mềm khác")
            jdbc.update(insert, "trial-spam", "TR-43YP", "CANCELLED", "INVALID", null)
            for (rejected in listOf(
                arrayOf("CANCELLED", "SPAM", null),
                arrayOf("CANCELLED", "OTHER", null),
                arrayOf("CANCELLED", "UNREACHABLE", "  "),
                arrayOf("CANCELLED", "UNREACHABLE", "n".repeat(501)),
                arrayOf("CANCELLED", null, "note"),
                arrayOf("OPEN", "UNREACHABLE", null),
                arrayOf("OPEN", null, "note"),
            )) {
                assertThrows(DataIntegrityViolationException::class.java, { jdbc.update(insert, "trial-bad", "TR-BAD1", *rejected) }) {
                    rejected.toList().toString()
                }
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update(
                    "insert into support_trial_requests(id,code,full_name,phone,email,need,status,created_at,updated_at,language) " +
                        "values ('trial-nokey','TR-NOKY','An','0905','an@example.test','Demo','OPEN',now(),now(),'vi')",
                )
            }
            assertEquals(
                setOf("support_trial_requests_active_email_idx", "support_trial_requests_active_phone_idx"),
                jdbc
                    .queryForList(
                        "select indexname from pg_indexes where schemaname=? and indexname like 'support_trial_requests_active_%'",
                        String::class.java,
                        schema,
                    ).toSet(),
            )
        }

    @Test fun `trial request language migration reads earlier requests as Vietnamese and accepts only website languages`() =
        withDatabase { source, schema, jdbc ->
            flyway(source, schema, "0.1.5").migrate()
            jdbc.update(
                "insert into support_trial_requests(id,code,full_name,phone,email,need,status,created_at,updated_at) " +
                    "values ('trial-old','TR-OLD','An','0901','an@example.test','Demo','OPEN',now(),now())",
            )
            val before = snapshot(jdbc).filterKeys { it != "flyway_schema_history" }
            val migration = flyway(source, schema, "0.1.6")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            for ((table, records) in before) {
                assertEquals(
                    records,
                    rows(
                        jdbc,
                        table,
                        columns(jdbc, table).filterNot {
                            table == "support_trial_requests" &&
                                it == "language"
                        },
                    ),
                    table,
                )
            }
            assertEquals("vi", jdbc.queryForObject("select language from support_trial_requests where id='trial-old'", String::class.java))
            val insert =
                "insert into support_trial_requests(id,code,full_name,phone,email,need,status,created_at,updated_at,language) " +
                    "values (?,?,'An','0901','an@example.test','Demo','OPEN',now(),now(),?)"
            jdbc.update(insert, "trial-ko", "TR-KO", "ko")
            assertThrows(Exception::class.java) { jdbc.update(insert, "trial-fr", "TR-FR", "fr") }
            // No default survives: every new request must say which language it was written in.
            assertThrows(Exception::class.java) {
                jdbc.update(
                    "insert into support_trial_requests(id,code,full_name,phone,email,need,status,created_at,updated_at) " +
                        "values ('trial-none','TR-NONE','An','0901','an@example.test','Demo','OPEN',now(),now())",
                )
            }
            // The Agency inbox holds one row per event and Agency; only a hotel-transfer notice names no target.
            jdbc.update(
                "insert into agency_accounts(id,name,email,password_hash,created_at,updated_at) " +
                    "values ('agency-a','Agency A','a@agency.test','test-only',now(),now())",
            )
            val notice =
                "insert into agency_notifications(id,agency_id,event_id,kind,title,body,target_id,params,created_at) " +
                    "values (?,'agency-a',?,?,'test-only','test-only',?,?::jsonb,now())"
            jdbc.update(notice, "notice-ticket", "event-ticket", "SUPPORT_TICKET_OPENED", "ticket-1", """{"ticketCode":"T-1"}""")
            jdbc.update(notice, "notice-clients", "event-clients", "AGENCY_CLIENTS_TRANSFERRED", null, null)
            val rejected =
                listOf(
                    arrayOf("notice-duplicate", "event-ticket", "SUPPORT_TICKET_OPENED", "ticket-1", null),
                    arrayOf("notice-kind", "event-kind", "TASK_ASSIGNED", "ticket-1", null),
                    arrayOf("notice-target", "event-target", "TRIAL_REQUEST_SUBMITTED", null, null),
                    arrayOf("notice-params", "event-params", "AGENCY_CLIENTS_TRANSFERRED", null, "[]"),
                )
            for (values in rejected) {
                assertThrows(Exception::class.java, { jdbc.update(notice, *values) }, values.first())
            }
            assertEquals(listOf("0.0.0", "0.1.0", "0.1.1", "0.1.2", "0.1.3", "0.1.4", "0.1.5", "0.1.6"), history(jdbc))
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(8, flyway(freshSource, freshSchema, "0.1.6").migrate().migrationsExecuted)
                assertEquals(catalog(jdbc), catalog(freshJdbc))
            }
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `populated production baseline upgrades once preserving operational records and final schema`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            assertEquals(
                -1362809792,
                jdbc.queryForObject("select checksum from flyway_schema_history where version='0.0.0'", Int::class.java),
            )
            jdbc.run(oldData)
            val beforeColumns =
                tables(jdbc)
                    .filterNot { it in setOf("flyway_schema_history", "reservation_guest_links") }
                    .associateWith { columns(jdbc, it) }
            val beforeRows = beforeColumns.mapValues { (table, columns) -> rows(jdbc, table, columns) }
            val baselineHistory = rows(jdbc, "flyway_schema_history")
            val migration = flyway(source, schema)
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(listOf("0.0.0", "0.1.0"), history(jdbc))
            assertTrue(rows(jdbc, "flyway_schema_history").containsAll(baselineHistory))
            beforeRows.forEach { (table, oldRows) ->
                assertTrue(rows(jdbc, table, beforeColumns.getValue(table)).containsAll(oldRows), "Existing $table records changed")
            }
            assertEquals(
                listOf("closed"),
                jdbc.queryForList("select id from reservations where status='CHECKED_OUT' order by id", String::class.java),
            )
            assertEquals(
                4,
                jdbc.queryForObject("select count(*) from reservations where status='IN_HOUSE' and booking_id is null", Int::class.java),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from reservations where id='closed' and checked_out_at=checkout_finalized_at",
                    Int::class.java,
                ),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from accommodations where pms_profile_id is not null", Int::class.java))
            assertEquals(8, jdbc.queryForObject("select count(*) from room_statuses", Int::class.java))
            assertTrue(
                tables(jdbc).none { it in setOf("booking_rooms", "booking_occupants", "guest_identities", "reservation_guest_links") },
            )
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(2, flyway(freshSource, freshSchema).migrate().migrationsExecuted)
                assertEquals(catalog(freshJdbc), catalog(jdbc))
            }
            val upgraded = snapshot(jdbc)
            assertEquals(0, migration.migrate().migrationsExecuted)
            assertEquals(upgraded, snapshot(jdbc))
        }

    @Test fun `fresh chain satisfies schema contract and development seed preserves edits on rerun`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(2, flyway(source, schema).migrate().migrationsExecuted)
            jdbc.run(schemaContract)
            // The development seed follows the latest schema, which since 0.1.3 already holds the Apple review demo tenant.
            val migration = flyway(source, schema, latestSchema)
            assertEquals(shippedVersions.size - 2, migration.migrate().migrationsExecuted)
            assertEquals(shippedVersions, history(jdbc))
            assertEquals(1, jdbc.queryForObject("select count(*) from accommodations where id='$DEMO_HOTEL'", Int::class.java))
            repeat(2) {
                jdbc.run(devSeed)
                jdbc.run(devSeedAssertions)
            }
            jdbc.update("update accommodations set name='Edited by developer' where id='dev-hotel-a'")
            jdbc.update("update accommodation_staffs set is_active=false where id='dev-housekeeper-a'")
            jdbc.update("update room_type_rates set price_day=650000 where id='dev-rate-a-double'")
            jdbc.update("update rooms set name='Phòng góc' where id='dev-room-a'")
            val customized = snapshot(jdbc)
            jdbc.run(devSeed)
            assertEquals(customized, snapshot(jdbc))
            migration.validate()
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `latest full chain accepts development seed replay preserves edits and reserves every hotel identity`() =
        withDatabase { source, schema, jdbc ->
            // The development seed follows the latest schema, where credentials live on login identities.
            val migration = flyway(source, schema, latestSchema)
            assertEquals(shippedVersions.size, migration.migrate().migrationsExecuted)
            assertEquals(shippedVersions, history(jdbc))
            jdbc.run(devSeed)
            // Validate the published fixture contract before deliberately editing its catalog/active flags.
            jdbc.run(devSeedAssertions)
            jdbc.update("update accommodations set name='Edited by developer' where id='dev-hotel-a'")
            jdbc.update("update accommodation_owner set name='Updated owner profile' where id='dev-owner-a'")
            jdbc.update("update accommodation_staffs set is_active=false where id='dev-housekeeper-a'")
            jdbc.update("update room_type_rates set price_day=650000 where id='dev-rate-a-double'")
            jdbc.update("update rooms set name='Phòng góc' where id='dev-room-a'")
            val customized = snapshot(jdbc)
            assertTrue(customized.containsKey("hotel_login_emails"))
            jdbc.run(devSeed)
            assertEquals(customized, snapshot(jdbc))
            assertEquals(
                jdbc.queryForObject(
                    "select (select count(*) from accommodation_owner)+(select count(*) from accommodation_staffs)",
                    Int::class.java,
                ),
                jdbc.queryForObject("select count(*) from hotel_login_emails", Int::class.java),
            )
            // Compare actual identity sets in both directions: counts alone could conceal a missing or orphan row.
            val difference =
                "with identities as (select lower(btrim(email)) email,'OWNER'::text subject_type,id subject_id from accommodation_owner " +
                    "union all select lower(btrim(email)),'STAFF',id from accommodation_staffs) " +
                    "select count(*) from ((select * from identities except select * from hotel_login_emails) " +
                    "union all (select * from hotel_login_emails except select * from identities)) differences"
            assertEquals(0, jdbc.queryForObject(difference, Int::class.java))
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from hotel_login_emails e join accommodation_staffs s on " +
                        "e.subject_id=s.id and e.subject_type='STAFF' " +
                        "where s.id='dev-housekeeper-a' and not s.is_active and e.email=lower(btrim(s.email))",
                    Int::class.java,
                ),
            )
            val reserved =
                assertThrows(DataIntegrityViolationException::class.java) {
                    // Even through the staff member's own identity, a hotel login email belongs to one hotel subject.
                    jdbc.update(
                        "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                            "select 'inactive-email-reuse',upper(s.email),c.login_identity_id,'Owner',now(),now() " +
                            "from accommodation_staffs s join auth_staff_credentials c on c.staff_id=s.id where s.id='dev-housekeeper-a'",
                    )
                }
            assertEquals("23505", (reserved.mostSpecificCause as SQLException).sqlState)
            assertEquals(customized, snapshot(jdbc))
            migration.validate()
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `0_1_3 seeds the Apple review demo tenant once, behind one owner login, and a manual rerun changes nothing`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(5, flyway(source, schema, "0.1.3").migrate().migrationsExecuted)

            fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)
            val tenant =
                listOf(
                    "accommodation_staffs",
                    "auth_staff_credentials",
                    "authorization_staff_access",
                    "authorization_staff_roles",
                    "authorization_changes",
                    "room_statuses",
                    "communication_channels",
                    "business_policies",
                    "floors",
                    "room_types",
                    "room_type_rates",
                    "rooms",
                    "suppliers",
                    "catalog_items",
                    "inventory_documents",
                    "inventory_document_lines",
                    "inventory_movements",
                    "cash_entries",
                    "requests",
                    "request_activities",
                    "communication_messages",
                ).associateWith { count("select count(*) from $it where accommodation_id='$DEMO_HOTEL'") }
            assertEquals(
                mapOf(
                    "accommodation_staffs" to 3,
                    "auth_staff_credentials" to 3,
                    "authorization_staff_access" to 3,
                    "authorization_staff_roles" to 3,
                    "authorization_changes" to 3,
                    "room_statuses" to 4,
                    "communication_channels" to 3,
                    "business_policies" to 1,
                    "floors" to 1,
                    "room_types" to 2,
                    "room_type_rates" to 2,
                    "rooms" to 5,
                    "suppliers" to 1,
                    "catalog_items" to 2,
                    "inventory_documents" to 1,
                    "inventory_document_lines" to 2,
                    "inventory_movements" to 2,
                    "cash_entries" to 1,
                    "requests" to 2,
                    "request_activities" to 6,
                    "communication_messages" to 2,
                ),
                tenant,
            )
            // Every staff grant is a copy of its role template, exactly as staff creation writes it.
            assertEquals(
                0,
                count(
                    "select count(*) from (select s.id,t.permission_code from accommodation_staffs s join authorization_staff_roles r " +
                        "on r.staff_id=s.id join authorization_role_template_permissions t on t.role_code=r.role_code " +
                        "where s.accommodation_id='$DEMO_HOTEL' except select staff_id,permission_code " +
                        "from authorization_staff_permissions where accommodation_id='$DEMO_HOTEL') missing",
                ),
            )
            // One login: the owner. The staff hold an unguessable credential, as created staff do before their first reset.
            val passwords = Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8()
            assertEquals(
                listOf(mapOf("id" to DEMO_OWNER, "email" to "apple.stayflow@gmail.com", "is_active" to true)),
                jdbc.queryForList("select id,email,is_active from accommodation_owner where id='$DEMO_OWNER'"),
            )
            val ownerHash = jdbc.queryForObject("select password_hash from accommodation_owner where id='$DEMO_OWNER'", String::class.java)
            assertTrue(passwords.matches(DEMO_PASSWORD, ownerHash))
            val staffHashes =
                jdbc.queryForList(
                    "select password_hash from auth_staff_credentials where accommodation_id='$DEMO_HOTEL'",
                    String::class.java,
                )
            assertEquals(3, staffHashes.toSet().size)
            assertTrue(staffHashes.none { passwords.matches(DEMO_PASSWORD, it) || passwords.matches("", it) })
            assertEquals(
                listOf(mapOf("owner_id" to DEMO_OWNER, "agency_id" to null, "pms_profile_id" to "StayFlow")),
                jdbc.queryForList("select owner_id,agency_id,pms_profile_id from accommodations where id='$DEMO_HOTEL'"),
            )
            assertEquals(1, count("select count(*) from accommodations"))
            // Nothing reaches DiFlow, and no e-invoice provider is configured.
            assertEquals(0, count("select count(*) from diflow_outbox"))
            assertEquals(
                0,
                count("select count(*) from business_policies where accommodation_id='$DEMO_HOTEL' and value->>'provider' is not null"),
            )
            // The posted receipt is the only source of stock.
            assertEquals(
                0,
                count(
                    "select count(*) from catalog_items i where accommodation_id='$DEMO_HOTEL' " +
                        "and stock<>(select coalesce(sum(qty_delta),0) from inventory_movements m where m.item_id=i.id)",
                ),
            )
            val seeded = snapshot(jdbc)
            jdbc.run(migrations.resolve("V0_1_3__allow_guest_qr_ready_notifications.sql"))
            assertEquals(seeded, snapshot(jdbc))
            // A hotel already using the demo e-mail or code keeps it: the tenant is skipped, not merged.
            withDatabase { otherSource, otherSchema, otherJdbc ->
                assertEquals(4, flyway(otherSource, otherSchema, "0.1.2").migrate().migrationsExecuted)
                otherJdbc.update(
                    "insert into accommodation_owner(id,email,password_hash,name,is_active,created_at,updated_at) " +
                        "values ('taken','Apple.StayFlow@gmail.com','x','Taken',true,now(),now())",
                )
                assertEquals(1, flyway(otherSource, otherSchema, "0.1.3").migrate().migrationsExecuted)
                assertEquals(0, otherJdbc.queryForObject("select count(*) from accommodations", Int::class.java))
                assertEquals(1, otherJdbc.queryForObject("select count(*) from accommodation_owner", Int::class.java))
            }
        }

    private fun legacyVatOrders(
        source: DriverManagerDataSource,
        schema: String,
        jdbc: JdbcTemplate,
    ) {
        flyway(source, schema, "0.0.0").migrate()
        jdbc.run(oldData)
        flyway(source, schema).migrate()
        jdbc.run(billingData)
        flyway(source, schema, "0.1.4").migrate()
        jdbc.update("update folio_charges set vat_percent=8,vat_amount=800 where id='upgrade-charge-service'")
        jdbc.execute(
            """
            insert into service_orders(id,accommodation_id,code,type,booking_id,status,total,
              created_by_actor_type,created_by_actor_id,created_at,updated_at)
            select x.id,o.accommodation_id,x.code,o.type,o.booking_id,'NEW',o.total,
              o.created_by_actor_type,o.created_by_actor_id,o.created_at,o.updated_at
            from service_orders o cross join (values ('cutover','SO26-0002'),('zero','SO26-0003'),('exempt','SO26-0004')) x(id,code)
            where o.id='upgrade-order';
            insert into service_order_items(id,accommodation_id,order_id,item_id,item_name,qty,unit_price,line_total,has_vat,created_at)
            select o.id||'-item',i.accommodation_id,o.id,i.item_id,i.item_name,i.qty,i.unit_price,i.line_total,true,i.created_at
            from service_order_items i cross join service_orders o
            where i.id='upgrade-order-item' and o.id in ('cutover','zero','exempt');
            insert into folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount,
              ref_type,ref_id,vat_percent,vat_amount,created_at,updated_at)
            select o.id||'-charge',c.accommodation_id,c.folio_id,c.type,c.description,c.quantity,c.unit_amount,c.amount,
              c.ref_type,o.id,case when o.id='zero' then 0 else null end,0,c.created_at,c.updated_at
            from folio_charges c cross join service_orders o
            where c.id='upgrade-charge-service' and o.id in ('zero','exempt');
            insert into business_policies(id,accommodation_id,key,value,created_at,updated_at)
            values ('cutover-vat','upgrade-hotel','tax.vat','{"enabled":true,"percent":10}'::jsonb,now(),now());
            """.trimIndent(),
        )
    }

    @Test fun `VAT snapshot migration preserves posted rates and freezes unposted cutover without changing ledger`() =
        withDatabase { source, schema, jdbc ->
            legacyVatOrders(source, schema, jdbc)
            val ledgerBefore = rows(jdbc, "folio_charges")
            val migration = flyway(source, schema, "0.1.5")
            migration.migrate()
            assertEquals(
                mapOf("upgrade-order" to 8, "cutover" to 10, "zero" to 0, "exempt" to null),
                jdbc.queryForList("select id,vat_percent from service_orders").associate { it["id"] to it["vat_percent"] },
            )
            jdbc.update(
                "update business_policies set value=cast(? as jsonb) where id='cutover-vat'",
                """{"enabled":true,"percent":20}""",
            )
            assertEquals(10, jdbc.queryForObject("select vat_percent from service_orders where id='cutover'", Int::class.java))
            assertEquals(ledgerBefore, rows(jdbc, "folio_charges"))
            assertTrue("vat_captured" !in columns(jdbc, "service_orders"))
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `VAT migration refuses to invent a missing served order rate and rolls back its column`() =
        withDatabase { source, schema, jdbc ->
            legacyVatOrders(source, schema, jdbc)
            jdbc.update("update service_orders set status='SERVED',served_at=now() where id='cutover'")
            assertThrows(FlywayException::class.java) { flyway(source, schema, "0.1.5").migrate() }
            assertTrue("vat_percent" !in columns(jdbc, "service_orders"))
            assertTrue(columns(jdbc, "auth_refresh_sessions").containsAll(listOf("expires_at", "work_shift_id")))
            assertTrue("finance_business_days" !in tables(jdbc))
            assertTrue("auth_pending_logins" in tables(jdbc))
            assertTrue("0.1.5" !in history(jdbc))
            assertEquals(4, jdbc.queryForObject("select count(*) from service_orders", Int::class.java))
        }

    @Test fun `0_1_1 upgrade keeps 0_1_0 records, posts earlier lines without VAT and widens only the manager template`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            assertEquals(1, flyway(source, schema).migrate().migrationsExecuted)
            jdbc.run(billingData)
            // Catalog items become subject to VAT; every other existing value stays.
            val kept =
                tables(jdbc).filterNot { it == "flyway_schema_history" }.associateWith { table ->
                    columns(jdbc, table).filterNot { table == "catalog_items" && it == "has_vat" }
                }
            val before = kept.mapValues { (table, columns) -> rows(jdbc, table, columns) }
            val grants = rows(jdbc, "authorization_staff_permissions")
            val migration = flyway(source, schema, "0.1.1")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(listOf("0.0.0", "0.1.0", "0.1.1"), history(jdbc))
            before.forEach { (table, oldRows) ->
                assertTrue(rows(jdbc, table, kept.getValue(table)).containsAll(oldRows), "Existing $table records changed")
            }
            assertEquals(
                listOf(mapOf("vat_percent" to null, "vat_amount" to 0L), mapOf("vat_percent" to null, "vat_amount" to 0L)),
                jdbc.queryForList("select vat_percent,vat_amount from folio_charges order by id"),
            )
            assertEquals(listOf(true), jdbc.queryForList("select has_vat from catalog_items", Boolean::class.java))
            assertEquals(listOf(true), jdbc.queryForList("select has_vat from service_order_items", Boolean::class.java))
            assertEquals(8, jdbc.queryForObject("select vat_percent from einvoice_lines", Int::class.java))
            // Existing stock documents, their lines and movements belong to the FRONT store; INTERNAL starts empty.
            assertEquals(listOf("FRONT"), jdbc.queryForList("select store from inventory_documents", String::class.java))
            assertEquals(
                listOf(mapOf("item_id" to "upgrade-item", "internal_item_id" to null)),
                jdbc.queryForList("select item_id,internal_item_id from inventory_document_lines"),
            )
            assertEquals(
                listOf(mapOf("item_id" to "upgrade-item", "internal_item_id" to null)),
                jdbc.queryForList("select item_id,internal_item_id from inventory_movements"),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from internal_items", Int::class.java))
            // A line or movement references exactly one item, and a document belongs to one known store.
            assertThrows(Exception::class.java) {
                jdbc.update("update inventory_movements set item_id=null where id='upgrade-movement'")
            }
            assertThrows(Exception::class.java) {
                jdbc.update("update inventory_documents set store='BACK' where id='upgrade-document'")
            }
            jdbc.update(
                "insert into internal_items(id,accommodation_id,code,name,item_group,unit,created_at,updated_at) " +
                    "values ('upgrade-internal','upgrade-hotel','VT26-0001','Towel','LINEN','piece',now(),now())",
            )
            assertThrows(Exception::class.java) { jdbc.update("update internal_items set stock=-1") }
            assertThrows(Exception::class.java) { jdbc.update("update internal_items set item_group='FNB'") }
            assertThrows(Exception::class.java) {
                jdbc.update("update inventory_movements set internal_item_id='upgrade-internal' where id='upgrade-movement'")
            }
            jdbc.update("update inventory_movements set item_id=null,internal_item_id='upgrade-internal' where id='upgrade-movement'")
            // A guest order names its stay, its delivery task and its settlement together; the stay belongs to its booking.
            assertEquals(
                listOf(mapOf("reservation_id" to null, "task_id" to null, "settlement" to null)),
                jdbc.queryForList("select reservation_id,task_id,settlement from service_orders"),
            )
            assertThrows(Exception::class.java) { jdbc.update("update service_orders set task_id='upgrade-task'") }
            assertThrows(Exception::class.java) {
                jdbc.update("update service_orders set reservation_id='active',task_id='upgrade-task',settlement='CASH'")
            }
            assertThrows(Exception::class.java) {
                jdbc.update("update service_orders set reservation_id='upgrade-booking-room',task_id='upgrade-task',settlement='CARD'")
            }
            jdbc.update("update service_orders set reservation_id='upgrade-booking-room',task_id='upgrade-task',settlement='ROOM'")
            assertThrows(Exception::class.java) {
                jdbc.update(
                    "insert into service_orders(id,accommodation_id,code,type,booking_id,status,total,created_by_actor_type," +
                        "created_by_actor_id,created_at,updated_at,reservation_id,task_id,settlement) " +
                        "select 'upgrade-order-2',accommodation_id,'SO26-0002',type,booking_id,status,total,created_by_actor_type," +
                        "created_by_actor_id,created_at,updated_at,reservation_id,task_id,settlement from service_orders",
                )
            }
            // A line not subject to VAT carries none, and fees are never subject to VAT.
            assertThrows(Exception::class.java) {
                jdbc.update("update folio_charges set vat_amount=800 where id='upgrade-charge-service'")
            }
            jdbc.update("update folio_charges set vat_percent=8,vat_amount=800 where id='upgrade-charge-service'")
            assertThrows(Exception::class.java) {
                jdbc.update("update einvoice_lines set vat_percent=null where id='upgrade-einvoice-line'")
            }
            assertThrows(Exception::class.java) {
                jdbc.update("update folio_charges set type='CANCELLATION_FEE' where id='upgrade-charge-service'")
            }
            assertEquals(
                "true",
                jdbc.queryForObject(
                    "select column_default from information_schema.columns " +
                        "where table_schema=current_schema() and table_name='catalog_items' and column_name='has_vat'",
                    String::class.java,
                ),
            )
            // Existing staff keep their explicit grants: nobody may waive fees until granted.
            assertEquals(grants, rows(jdbc, "authorization_staff_permissions"))
            assertEquals(111, jdbc.queryForObject("select count(*) from authorization_permissions", Int::class.java))
            assertEquals(
                107,
                jdbc.queryForObject(
                    "select count(*) from authorization_role_template_permissions where role_code='manager'",
                    Int::class.java,
                ),
            )
            assertEquals(
                listOf("manager"),
                jdbc.queryForList(
                    "select role_code from authorization_role_template_permissions where permission_code='booking.booking.waive_fee'",
                    String::class.java,
                ),
            )
            jdbc.update("update reservations set status='NO_SHOW' where id=(select min(id) from reservations where status='PENDING')")
            assertThrows(Exception::class.java) { jdbc.update("update reservations set status='LOST' where status='NO_SHOW'") }
            // A shift-ending warning names no task; a returned task, like every other task notice, names one.
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) " +
                    "values ('upgrade-staff','upgrade-hotel','upgrade-staff@test','Staff',now(),now())",
            )

            fun notify(
                id: String,
                kind: String,
                task: String?,
            ) = jdbc.update(
                "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,expires_at," +
                    "next_attempt_at,created_at) values (?,'upgrade-hotel',?,'upgrade-staff',?,?,'Title','Body',now(),now(),now())",
                id,
                task,
                id,
                kind,
            )
            notify("upgrade-shift-ending", "WORK_SHIFT_ENDING", null)
            notify("upgrade-released", "TASK_RELEASED", "upgrade-task")
            assertThrows(Exception::class.java) { notify("upgrade-shift-task", "WORK_SHIFT_ENDING", "upgrade-task") }
            assertThrows(Exception::class.java) { notify("upgrade-released-bare", "TASK_RELEASED", null) }
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(3, flyway(freshSource, freshSchema, "0.1.1").migrate().migrationsExecuted)
                assertEquals(catalog(freshJdbc), catalog(jdbc))
            }
            assertEquals(0, migration.migrate().migrationsExecuted)
        }

    @Test fun `0_1_2 upgrade breaks every booking room into the business dates its total was priced on`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            assertEquals(1, flyway(source, schema).migrate().migrationsExecuted)
            jdbc.run(billingData)
            assertEquals(1, flyway(source, schema, "0.1.1").migrate().migrationsExecuted)

            // Wall-clock times of the Asia/Ho_Chi_Minh hotel.
            fun stay(
                id: String,
                plan: String,
                total: Long,
                checkIn: String,
                checkOut: String,
            ) {
                jdbc.update(
                    "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                        "created_by_actor_type,created_by_actor_id,created_at,updated_at) values (?,'upgrade-hotel',?,'upgrade-guest'," +
                        "'DIRECT','CONFIRMED',(?::timestamp at time zone 'Asia/Ho_Chi_Minh')," +
                        "(?::timestamp at time zone 'Asia/Ho_Chi_Minh'),'OWNER','upgrade-owner',now(),now())",
                    id,
                    "BK26-$id",
                    checkIn,
                    checkOut,
                )
                jdbc.update(
                    "insert into reservations(id,accommodation_id,booking_id,room_type_id,rate_plan,base_amount,room_total,status," +
                        "starts_at,expires_at,created_at,updated_at) select ?,'upgrade-hotel',id,'upgrade-type',?,?,?,'PENDING'," +
                        "check_in_at,check_out_at,now(),now() from bookings where id=?",
                    "$id-room",
                    plan,
                    total,
                    total,
                    id,
                )
            }
            stay("day", "DAY", 900_001, "2026-10-10 10:00", "2026-10-12 12:00")
            stay("same-date", "DAY", 450_000, "2026-10-10 08:00", "2026-10-10 20:00")
            stay("hour", "HOUR", 200_000, "2026-10-10 23:00", "2026-10-11 02:00")
            stay("overnight", "OVERNIGHT", 300_000, "2026-10-10 22:30", "2026-10-11 11:00")
            stay("after-midnight", "OVERNIGHT", 300_000, "2026-10-11 01:00", "2026-10-11 11:00")
            // Support tickets opened before 0.1.2 carry T-<uuid> codes; one hotel ticket already has a TK code.
            jdbc.update(
                "insert into agency_accounts(id,name,email,password_hash,created_at,updated_at) values " +
                    "('upgrade-agency','Agency','upgrade-agency@example.test','test-only',now(),now())",
            )
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values " +
                    "('upgrade-admin','Admin','upgrade-admin@example.test','test-only','test-only',now(),now())",
            )

            fun ticket(
                id: String,
                code: String,
                hotel: Boolean,
                openedAt: String,
            ) = jdbc.update(
                "insert into support_tickets(id,code,accommodation_id,agency_id,sender_type,sender_id,category,content,status," +
                    "handling_party,created_at,updated_at) values (?,?,?,?,?,?,'BUG','test-only','OPEN','ADMIN',?::timestamptz,?::timestamptz)",
                id,
                code,
                if (hotel) "upgrade-hotel" else null,
                if (hotel) null else "upgrade-agency",
                if (hotel) "OWNER" else "AGENCY",
                if (hotel) "upgrade-owner" else "upgrade-agency",
                openedAt,
                openedAt,
            )
            // 00:30 on 1 January in Ho Chi Minh City is still 2025 in UTC, and 23:30 on 31 December is 2025 there.
            ticket("hotel-new-year", "T-AAA1", true, "2025-12-31T17:30:00Z")
            ticket("hotel-old-year", "T-AAA2", true, "2025-12-31T16:30:00Z")
            ticket("hotel-march", "T-AAA3", true, "2026-03-01T00:00:00Z")
            ticket("hotel-numbered", "TK26-0007", true, "2026-02-01T00:00:00Z")
            ticket("agency-may", "T-AAA4", false, "2026-05-01T00:00:00Z")
            jdbc.update(
                "insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,params,created_at) values " +
                    "('upgrade-notice','upgrade-admin','agency-may:SUPPORT_TICKET_OPENED','SUPPORT_TICKET_OPENED','test-only'," +
                    "'test-only','agency-may','{\"ticketCode\":\"T-AAA4\",\"agencyName\":\"Agency\"}'::jsonb,now())",
            )
            // Renumbered ticket codes, the inbox rows quoting them, the relabelled guest service request map (R6-web-15)
            // and missing profile nationalities (R6-web-06) are the only values the upgrade rewrites.
            val rewritten =
                mapOf(
                    "support_tickets" to setOf("code"),
                    "admin_notifications" to setOf("params"),
                    "bpmn_processes" to setOf("bpmn_file", "updated_at"),
                    "guests" to setOf("nationality", "updated_at"),
                )
            val kept =
                tables(jdbc).filterNot { it == "flyway_schema_history" }.associateWith { table ->
                    columns(jdbc, table).filterNot { it in rewritten[table].orEmpty() }
                }
            val before = kept.mapValues { (table, columns) -> rows(jdbc, table, columns) }
            val unnamed = "select regexp_replace(bpmn_file::text, ' name=\"[^\"]*\"', '', 'g') from bpmn_processes order by id, version"
            val shapes = jdbc.queryForList(unnamed, String::class.java)
            // R6-web-06: a booker profile without a nationality, linked to its checked-in stay identities.
            jdbc.update(
                "insert into guest_common(id,accommodation_id,guest_id,booking_id,role,age_group,nationality,created_at," +
                    "updated_at) values " +
                    "('upgrade-rep','upgrade-hotel','upgrade-guest','upgrade-booking','REPRESENTATIVE','ADULT','VN',now(),now())," +
                    "('upgrade-member','upgrade-hotel','upgrade-guest','upgrade-booking','MEMBER','ADULT','KR',now(),now()+interval '1 hour')",
            )

            val migration = flyway(source, schema, "0.1.2")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(listOf("0.0.0", "0.1.0", "0.1.1", "0.1.2"), history(jdbc))
            // Every existing record stays as it was; only the permission catalog gains rows.
            before.forEach { (table, oldRows) ->
                assertTrue(rows(jdbc, table, kept.getValue(table)).containsAll(oldRows), "Existing $table records changed")
            }
            // R7-15: besides the names, only the merge gateway's label moves clear of the input gateway's longer one.
            val mergeLabel =
                Regex(
                    "(bpmnElement=\"Gateway_MergeRequestInput\"[^>]*>\\s*<dc:Bounds[^>]*/>\\s*<bpmndi:BPMNLabel>\\s*<dc:Bounds )x=\"591\\.5\" y=\"194\" width=\"73\" height=\"27\"",
                )
            val moved = shapes.map { it.orEmpty().replace(mergeLabel, "$1x=\"758\" y=\"194\" width=\"124\" height=\"27\"") }
            assertTrue(moved != shapes, "The merge gateway label was not found")
            assertEquals(moved, jdbc.queryForList(unnamed, String::class.java), "Only BPMN names and the merge label change")
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select bpmn_file::text like '%id=\"Lane_Guest\" name=\"Khách hàng\"%' from bpmn_processes " +
                        "where id='Process_GuestServiceRequest' and version=1",
                    Boolean::class.java,
                ),
            )

            // Each hotel or Agency numbers its tickets per year in its zone, after the TK codes it already has.
            assertEquals(
                mapOf(
                    "hotel-new-year" to "TK26-0008",
                    "hotel-old-year" to "TK25-0001",
                    "hotel-march" to "TK26-0009",
                    "hotel-numbered" to "TK26-0007",
                    "agency-may" to "TK26-0001",
                ),
                jdbc.queryForList("select id, code from support_tickets").associate { it["id"] as String to it["code"] as String },
            )
            assertEquals(
                "TK26-0001:Agency",
                jdbc.queryForObject(
                    "select (params->>'ticketCode')||':'||(params->>'agencyName') from admin_notifications where id='upgrade-notice'",
                    String::class.java,
                ),
            )
            assertThrows(Exception::class.java) { jdbc.update("update support_tickets set code='TK26-0009' where id='hotel-new-year'") }
            jdbc.update("update support_tickets set code='TK26-0001' where id='hotel-new-year'")
            jdbc.update("update support_tickets set code='TK26-0008' where id='hotel-new-year'")

            // R6-web-06: the profile takes its representative's nationality.
            assertEquals("VN", jdbc.queryForObject("select nationality from guests where id='upgrade-guest'", String::class.java))

            fun dates(id: String) = jdbc.queryForObject("select priced_dates::text from reservations where id=?", String::class.java, id)
            assertEquals("""[{"date": "2026-10-10", "amount": 450000}, {"date": "2026-10-11", "amount": 450001}]""", dates("day-room"))
            assertEquals("""[{"date": "2026-10-10", "amount": 450000}]""", dates("same-date-room"))
            assertEquals("""[{"date": "2026-10-10", "amount": 200000}]""", dates("hour-room"))
            assertEquals("""[{"date": "2026-10-10", "amount": 300000}]""", dates("overnight-room"))
            assertEquals("""[{"date": "2026-10-10", "amount": 300000}]""", dates("after-midnight-room"))
            // The 0.1.0 booking room sells one night; operational stays without a booking keep no breakdown.
            assertEquals(
                "1:500000",
                jdbc.queryForObject(
                    "select jsonb_array_length(priced_dates)||':'||(priced_dates->0->>'amount') from reservations " +
                        "where id='upgrade-booking-room'",
                    String::class.java,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from reservations where booking_id is null and priced_dates<>'[]'::jsonb",
                    Int::class.java,
                ),
            )
            assertThrows(Exception::class.java) { jdbc.update("update reservations set priced_dates='{}'::jsonb where id='day-room'") }
            // Payments on account are backed by a receivable instead of a cash line; extending credit is a manager and
            // accountant grant that existing staff memberships do not receive.
            assertEquals(
                "YES",
                jdbc.queryForObject(
                    "select is_nullable from information_schema.columns " +
                        "where table_schema=current_schema() and table_name='payments' and column_name='cash_entry_id'",
                    String::class.java,
                ),
            )
            assertEquals(112, jdbc.queryForObject("select count(*) from authorization_permissions", Int::class.java))
            assertEquals(
                listOf("accountant", "manager"),
                jdbc.queryForList(
                    "select role_code from authorization_role_template_permissions " +
                        "where permission_code='billing.folio.transfer_receivable' order by role_code",
                    String::class.java,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from authorization_staff_permissions where permission_code='billing.folio.transfer_receivable'",
                    Int::class.java,
                ),
            )
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(4, flyway(freshSource, freshSchema, "0.1.2").migrate().migrationsExecuted)
                assertEquals(catalog(freshJdbc), catalog(jdbc))
            }
            val upgraded = snapshot(jdbc)
            val upgradedCatalog = catalog(jdbc)
            assertEquals(0, migration.migrate().migrationsExecuted)
            assertEquals(upgraded, snapshot(jdbc))
            // The script promises a safe rerun: run by hand on an upgraded schema it changes no schema and no record.
            jdbc.run(migrations.resolve("V0_1_2__index_guest_profile_stay_links.sql"))
            assertEquals(upgradedCatalog, catalog(jdbc))
            assertEquals(upgraded, snapshot(jdbc))
        }

    @Test fun `0_1_3 upgrade frees the QR hand-over, keeps DiFlow rejection reasons, re-queues suspensions, seeds check-in and checkout`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            assertEquals(1, flyway(source, schema).migrate().migrationsExecuted)
            jdbc.run(billingData)
            assertEquals(2, flyway(source, schema, "0.1.2").migrate().migrationsExecuted)
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at,updated_at) " +
                    "values ('upgrade-desk','upgrade-hotel','upgrade-desk@test','Desk',now(),now())",
            )
            val grants = rows(jdbc, "authorization_staff_permissions")
            val accounts = ACCOUNT_TABLES.associateWith { rows(jdbc, it) }

            fun handOver(
                id: String,
                task: String?,
            ) = jdbc.update(
                "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,expires_at," +
                    "next_attempt_at,created_at) values (?,'upgrade-hotel',?,'upgrade-desk',?,'GUEST_QR_READY','Title','Body'," +
                    "now(),now(),now())",
                id,
                task,
                id,
            )
            // Before 0.1.3 an unknown kind must name a task.
            assertThrows(Exception::class.java) { handOver("before-guest-qr", null) }

            fun outbox(
                id: String,
                sequence: Int,
                lifecycle: String,
                failed: Boolean,
            ) = jdbc.update(
                "insert into diflow_outbox(event_id,client_source,accommodation_id,schema_version,process_id,process_version,case_id," +
                    "sequence,element_id,element_instance_id,lifecycle,occurred_at,attempt_count,next_attempt_at,sent_at,failed_at," +
                    "created_at,updated_at) values (?,'stayflow','upgrade-hotel','0.1','Process_GuestServiceRequest',1,'upgrade-case',?," +
                    "'Task_PerformService','upgrade-perform',?,'2026-10-01T00:00:00Z',1,'2026-10-01T00:00:00Z'," +
                    "case when ? then null else '2026-10-01T00:00:01Z'::timestamptz end," +
                    "case when ? then '2026-10-01T00:00:01Z'::timestamptz end,'2026-10-01T00:00:00Z','2026-10-01T00:00:01Z')",
                id,
                sequence,
                lifecycle,
                failed,
                failed,
            )
            outbox("upgrade-rejected-start", 1, "START", true)
            outbox("upgrade-sent-complete", 2, "COMPLETE", false)
            outbox("upgrade-rejected-suspend", 3, "SUSPEND", true)
            outbox("upgrade-rejected-resume", 4, "RESUME", true)
            outbox("upgrade-rejected-reassign", 5, "REASSIGN", true)

            fun sweepIndex() =
                jdbc.queryForList(
                    "select regexp_replace(indexdef,' ON [^ ]+\\.', ' ON ') from pg_indexes " +
                        "where schemaname=current_schema() and indexname='diflow_outbox_element_timeline'",
                    String::class.java,
                )
            assertEquals(emptyList<String>(), sweepIndex())

            val migration = flyway(source, schema, "0.1.3")
            assertEquals(1, migration.migrate().migrationsExecuted)
            migration.validate()
            assertEquals(listOf("0.0.0", "0.1.0", "0.1.1", "0.1.2", "0.1.3"), history(jdbc))
            // The guest QR hand-over names no task: the stay travels in params.
            handOver("upgrade-guest-qr", null)
            assertThrows(Exception::class.java) { handOver("upgrade-guest-qr-task", "upgrade-task") }
            // A rejection keeps DiFlow's reason; earlier rejections have none and only a failed row may carry one.
            assertEquals(
                listOf(mapOf("event_id" to "upgrade-rejected-start", "failure_reason" to null)),
                jdbc.queryForList("select event_id,failure_reason from diflow_outbox where failed_at is not null"),
            )
            // Suspensions DiFlow refused before 2.2.2 are due again, their attempts kept; nothing else is re-queued.
            assertEquals(
                listOf(
                    mapOf("event_id" to "upgrade-rejected-reassign", "attempt_count" to 1, "due" to true),
                    mapOf("event_id" to "upgrade-rejected-resume", "attempt_count" to 1, "due" to true),
                    mapOf("event_id" to "upgrade-rejected-suspend", "attempt_count" to 1, "due" to true),
                ),
                jdbc.queryForList(
                    "select event_id,attempt_count,next_attempt_at>'2026-10-01T00:00:00Z' due from diflow_outbox " +
                        "where sent_at is null and failed_at is null order by event_id",
                ),
            )
            // A rejection recorded since 0.1.3 carries a reason, so a manual rerun below leaves it failed.
            jdbc.update(
                "update diflow_outbox set failed_at=now(),failure_reason='HTTP 400 invalid_payload' " +
                    "where event_id='upgrade-rejected-suspend'",
            )
            jdbc.update("update diflow_outbox set failure_reason='HTTP 409 conflict' where event_id='upgrade-rejected-start'")
            assertThrows(Exception::class.java) {
                jdbc.update("update diflow_outbox set failure_reason='HTTP 400' where event_id='upgrade-sent-complete'")
            }
            assertThrows(Exception::class.java) {
                jdbc.update("update diflow_outbox set failure_reason=repeat('x',501) where event_id='upgrade-rejected-start'")
            }
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from pg_indexes where schemaname=current_schema() and indexname='diflow_outbox_failed'",
                    Int::class.java,
                ),
            )
            // CI-05: reversing a check-in is a desk grant of the manager and receptionist templates; existing staff keep
            // their explicit grants.
            assertEquals(113, jdbc.queryForObject("select count(*) from authorization_permissions", Int::class.java))
            assertEquals(
                listOf("manager", "receptionist"),
                jdbc.queryForList(
                    "select role_code from authorization_role_template_permissions " +
                        "where permission_code='booking.stay.reverse_check_in' order by role_code",
                    String::class.java,
                ),
            )
            assertEquals(grants, rows(jdbc, "authorization_staff_permissions").filterNot { DEMO_HOTEL in it })
            // The Apple review demo tenant is added beside the existing hotels; no existing account or grant changes.
            assertEquals(1, jdbc.queryForObject("select count(*) from accommodations where id='$DEMO_HOTEL'", Int::class.java))
            ACCOUNT_TABLES.forEach { table ->
                assertEquals(accounts.getValue(table), rows(jdbc, table).filterNot { DEMO_HOTEL in it || DEMO_OWNER in it })
            }
            // BPMN-02: the abandoned-entry sweep reads the outbox by element and time.
            assertEquals(
                listOf(
                    "CREATE INDEX diflow_outbox_element_timeline ON diflow_outbox USING btree " +
                        "(process_id, element_id, lifecycle, occurred_at)",
                ),
                sweepIndex(),
            )
            // BPMN-04: the check-in and checkout models are seeded active as written, gateway conditions untouched by Flyway.
            assertEquals(
                listOf(
                    mapOf("id" to "Process_CheckIn", "version" to 1, "is_active" to true, "conditions" to true),
                    mapOf("id" to "Process_Checkout", "version" to 1, "is_active" to true, "conditions" to true),
                    mapOf("id" to "Process_GuestServiceRequest", "version" to 1, "is_active" to true, "conditions" to false),
                ),
                jdbc.queryForList(
                    "select id,version,is_active,bpmn_file::text like '%$' || '{%' conditions from bpmn_processes order by id",
                ),
            )
            assertTrue(
                jdbc
                    .queryForObject(
                        "select bpmn_file::text from bpmn_processes where id='Process_CheckIn'",
                        String::class.java,
                    )!!
                    .contains("<bpmn:conditionExpression xsi:type=\"bpmn:tFormalExpression\">" + "$" + "{selfDeclared}"),
            )
            // The desk's first read and first correction of a declaration are new, empty stamps.
            assertEquals(
                listOf("desk_opened_at", "corrected_at"),
                columns(jdbc, "guest_checkin_groups").filter { it == "desk_opened_at" || it == "corrected_at" },
            )

            // One open checkout case per booking room.
            fun subject(
                case: String,
                closed: Boolean,
            ) = jdbc.update(
                "insert into process_case_subjects(process_id,subject_id,case_id,process_version,accommodation_id,opened_at,closed_at) " +
                    "values ('Process_Checkout','upgrade-row',?,1,'upgrade-hotel',now(),case when ? then now() end)",
                case,
                closed,
            )
            subject("upgrade-closed", true)
            subject("upgrade-open", false)
            assertThrows(Exception::class.java) { subject("upgrade-second-open", false) }

            // A checkout inspection reports into its room's case, which may see it raised again; a guest request keeps one task.
            fun task(
                id: String,
                origin: String,
                case: String,
            ) = jdbc.update(
                "insert into requests(id,accommodation_id,room_id,reservation_id,category,content,status,origin,process_id," +
                    "process_version,case_id,created_at,updated_at) values (?,'upgrade-hotel','upgrade-room','active','house_keeping'," +
                    "'Kiểm tra','broadcasted',?,'Process_Checkout',1,?,now(),now())",
                id,
                origin,
                case,
            )
            task("upgrade-inspection", "checkout_inspection", "upgrade-open")
            task("upgrade-inspection-again", "checkout_inspection", "upgrade-open")
            task("upgrade-guest-request", "manual", "upgrade-guest-case")
            assertThrows(Exception::class.java) { task("upgrade-guest-request-twice", "manual", "upgrade-guest-case") }
            assertThrows(Exception::class.java) { task("upgrade-cleaning", "checkout_finalized", "upgrade-cleaning-case") }
            withDatabase { freshSource, freshSchema, freshJdbc ->
                assertEquals(5, flyway(freshSource, freshSchema, "0.1.3").migrate().migrationsExecuted)
                assertEquals(catalog(freshJdbc), catalog(jdbc))
            }
            val upgraded = snapshot(jdbc)
            val upgradedCatalog = catalog(jdbc)
            assertEquals(0, migration.migrate().migrationsExecuted)
            // The script promises a safe rerun: run by hand on an upgraded schema it changes no schema and no record.
            jdbc.run(migrations.resolve("V0_1_3__allow_guest_qr_ready_notifications.sql"))
            assertEquals(upgradedCatalog, catalog(jdbc))
            assertEquals(upgraded, snapshot(jdbc))
        }

    @Test fun `late upgrade failure rolls back DDL data and history and a clean retry needs no repair`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            val oldCatalog = catalog(jdbc)
            val oldRows = snapshot(jdbc)
            migrations.listDirectoryEntries("*.sql").forEach { Files.copy(it, temporary.resolve(it.fileName)) }
            Files.writeString(temporary.resolve(upgrade), Files.readString(temporary.resolve(upgrade)) + "\nSELECT 1/0;\n")
            assertThrows(FlywayException::class.java) { flyway(source, schema, location = temporary).migrate() }
            assertEquals(oldCatalog, catalog(jdbc))
            assertEquals(oldRows, snapshot(jdbc))
            assertEquals(listOf("0.0.0"), history(jdbc))
            assertEquals(1, flyway(source, schema).migrate().migrationsExecuted)
            flyway(source, schema).validate()
        }

    @Test fun `changed production checksum fails before any schema or data mutation`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            val oldRows = snapshot(jdbc)
            val oldCatalog = catalog(jdbc)
            migrations.listDirectoryEntries("*.sql").forEach { Files.copy(it, temporary.resolve(it.fileName)) }
            Files.writeString(
                temporary.resolve(baseline),
                Files.readString(temporary.resolve(baseline)) + "\n-- Changed historical migration\n",
            )
            assertThrows(FlywayException::class.java) { flyway(source, schema, location = temporary).migrate() }
            assertEquals(oldCatalog, catalog(jdbc))
            assertEquals(oldRows, snapshot(jdbc))
        }

    @Test fun `old writer lock times out without partial upgrade and retry succeeds after release`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            val before = snapshot(jdbc)
            val beforeCatalog = catalog(jdbc)
            source.connection.use { writer ->
                writer.autoCommit = false
                writer.createStatement().use { it.execute("lock table reservations in row exclusive mode") }
                try {
                    val failure = assertThrows(FlywayException::class.java) { flyway(source, schema).migrate() }
                    val sqlFailure = generateSequence<Throwable>(failure) { it.cause }.filterIsInstance<SQLException>().first()
                    assertEquals("55P03", sqlFailure.sqlState)
                    assertEquals(beforeCatalog, catalog(jdbc))
                    assertEquals(before, snapshot(jdbc))
                } finally {
                    writer.rollback()
                }
            }
            assertEquals(1, flyway(source, schema).migrate().migrationsExecuted)
            flyway(source, schema).validate()
        }

    @Test fun `concurrent migrators apply the pending upgrade exactly once`() =
        withDatabase { source, schema, jdbc ->
            assertEquals(1, flyway(source, schema, "0.0.0").migrate().migrationsExecuted)
            jdbc.run(oldData)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val results =
                    (1..2).map {
                        pool.submit(
                            Callable {
                                start.await()
                                flyway(source, schema).migrate().migrationsExecuted
                            },
                        )
                    }
                start.countDown()
                assertEquals(listOf(0, 1), results.map { it.get(30, TimeUnit.SECONDS) }.sorted())
                assertEquals(listOf("0.0.0", "0.1.0"), history(jdbc))
                assertEquals(5, jdbc.queryForObject("select count(*) from reservations", Int::class.java))
                assertEquals(8, jdbc.queryForObject("select count(*) from room_statuses", Int::class.java))
                flyway(source, schema).validate()
            } finally {
                pool.shutdownNow()
                assertTrue(pool.awaitTermination(30, TimeUnit.SECONDS))
            }
        }

    @Test fun chatbotPersistenceIsolationQuotaAndReplay() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            // The store reads the pin and cancel columns, so it runs on the schema that has them.
            flyway(source, schema, "0.1.26").migrate()
            val cipher =
                com.diid.stayflow.chatbot.adapter.outbound.persistence.ChatCipher(
                    java.util.Base64.getEncoder().encodeToString(
                        ByteArray(
                            32,
                        ) {
                            8
                        },
                    ),
                )
            val store =
                com.diid.stayflow.chatbot.adapter.outbound.persistence.JdbcChatStore(
                    jdbc,
                    org.springframework.transaction.support.TransactionTemplate(
                        org.springframework.jdbc.datasource
                            .DataSourceTransactionManager(source),
                    ),
                    cipher,
                    1000,
                )
            val scope =
                com.diid.stayflow.chatbot.domain.model
                    .ChatScope("OWNER", "upgrade-owner", "upgrade-hotel")
            val lease = store.claim(scope, "client-request-1", null, "private-question")
            val call = store.reserve(scope, lease, "AGENT", "test", "test", 700)
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.reserve(scope, lease, "AGENT", "test", "test", 400)
            }
            store.settle(call, null, null)
            assertEquals(0, store.usagePercent(scope))
            assertTrue(store.usagePending(scope))
            // Unknown provider usage keeps its admission hold until actual usage is reconciled.
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.reserve(scope, lease, "AGENT", "test", "test", 400)
            }
            store.settle(call, 80, 20)
            assertEquals(10, store.usagePercent(scope))
            assertFalse(store.usagePending(scope))
            store.settle(call, 900, 100) // Repeated settlement must not rewrite a recorded charge.
            assertEquals(10, store.usagePercent(scope))
            val conversation =
                com.diid.stayflow.chatbot.domain.model.ConversationSnapshot(
                    "chat-conversation",
                    0,
                    0,
                    "",
                    0,
                    emptySet(),
                    emptyList(),
                    emptyList(),
                )
            val answer =
                store.commit(
                    com.diid.stayflow.chatbot.domain.model.ChatCommit(
                        scope,
                        lease,
                        conversation,
                        "private-question",
                        "safe-question",
                        "safe-answer",
                        com.diid.stayflow.chatbot.domain.model.ChatOutcome.SUCCESS,
                        emptySet(),
                        emptyList(),
                        emptyList(),
                        "safe-summary",
                        0,
                        emptySet(),
                    ),
                )
            assertEquals(answer.id, store.claim(scope, "client-request-1", null, "private-question").replayMessageId)
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.claim(scope, "client-request-1", null, "different")
            }
            assertEquals("safe-summary", store.load(scope, conversation.id).summary)
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.load(scope.copy(actorId = "other-owner"), conversation.id)
            }
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.load(scope.copy(accommodationId = "other-hotel"), conversation.id)
            }
            val next = store.claim(scope, "client-request-2", conversation.id, "next")
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.claim(scope, "client-request-3", conversation.id, "concurrent")
            }
            store.fail(scope, next)
            assertTrue(
                jdbc.queryForObject(
                    "select position(convert_to('private-question','UTF8') in content_sealed)=0 from chatbot_messages where role='USER'",
                    Boolean::class.java,
                )!!,
            )
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update chatbot_messages set accommodation_id='other-hotel' where id=?", answer.id)
            }
            store.update(scope, conversation.id, "Doanh thu tuần", true)
            val pinned = store.list(scope).single()
            assertEquals("Doanh thu tuần", pinned.title)
            assertNotNull(pinned.pinnedAt)
            // Pinning again keeps its place; renaming or pinning never reorders by last message.
            store.update(scope, conversation.id, null, true)
            assertEquals(pinned, store.list(scope).single())
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                store.update(scope.copy(actorId = "other-owner"), conversation.id, "x", null)
            }
            store.update(scope, conversation.id, null, false)
            assertNull(store.list(scope).single().pinnedAt)
            val stopped = store.claim(scope, "client-request-4", conversation.id, "stopped")
            assertFalse(store.cancel(scope.copy(actorId = "other-owner"), "client-request-4"))
            assertTrue(store.cancel(scope, "client-request-4"))
            assertEquals(
                "CHAT_CANCELLED",
                assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                    store.reserve(scope, stopped, "AGENT", "test", "test", 10)
                }.code,
            )
            store.fail(scope, stopped)
            // A finished request keeps its answer; stopping it changes nothing.
            assertFalse(store.cancel(scope, "client-request-1"))
            assertFalse(store.cancel(scope, "client-request-4"))
            store.delete(scope, conversation.id)
            assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) { store.replay(scope, answer.id) }
            assertEquals(10, store.usagePercent(scope))
            assertFalse(store.usagePending(scope))
        }

    @Test fun chatbotQuotaConcurrentReservationsAreAtomic() =
        withDatabase { source, schema, jdbc ->
            seedReservationFinancialUpgrade(source, schema, jdbc)
            // The store reads the pin and cancel columns, so it runs on the schema that has them.
            flyway(source, schema, "0.1.26").migrate()
            val store =
                com.diid.stayflow.chatbot.adapter.outbound.persistence
                    .JdbcChatStore(
                        jdbc,
                        org.springframework.transaction.support.TransactionTemplate(
                            org.springframework.jdbc.datasource
                                .DataSourceTransactionManager(source),
                        ),
                        com.diid.stayflow.chatbot.adapter.outbound.persistence.ChatCipher(
                            java.util.Base64.getEncoder().encodeToString(
                                ByteArray(32) {
                                    9
                                },
                            ),
                        ),
                        1000,
                    )
            val scope =
                com.diid.stayflow.chatbot.domain.model
                    .ChatScope("OWNER", "upgrade-owner", "upgrade-hotel")
            val leases = (1..2).map { store.claim(scope, "concurrent-request-$it", null, "question") }
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val results =
                    leases.map { lease ->
                        pool.submit(
                            Callable {
                                start.await()
                                try {
                                    store.reserve(scope, lease, "AGENT", "test", "test", 700)
                                    true
                                } catch (
                                    _: com.diid.stayflow.chatbot.application.result.ChatFailure,
                                ) {
                                    false
                                }
                            },
                        )
                    }
                start.countDown()
                assertEquals(1, results.count { it.get(20, TimeUnit.SECONDS) })
                assertEquals(0, store.usagePercent(scope))
                assertTrue(store.usagePending(scope))
            } finally {
                pool.shutdownNow()
            }
        }

    private companion object {
        const val CLOSED_AT = "2026-09-01T00:00:00Z"
        const val DEMO_HOTEL = "stayflow-demo-hotel"
        const val DEMO_OWNER = "stayflow-demo-owner"

        /** The development seed password, reused by the Apple review owner. */
        const val DEMO_PASSWORD = "DevStaff-2026!"

        /** Who may sign in and to which hotel; 0.1.3 may only add the demo tenant here. */
        val ACCOUNT_TABLES =
            listOf(
                "admins",
                "agency_accounts",
                "accommodation_owner",
                "accommodations",
                "accommodation_staffs",
                "auth_staff_credentials",
                "authorization_staff_access",
                "authorization_staff_roles",
            )
    }
}
