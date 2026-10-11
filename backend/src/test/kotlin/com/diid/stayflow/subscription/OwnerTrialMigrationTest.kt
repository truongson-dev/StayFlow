package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.adapter.outbound.persistence.JdbcSubscriptionRepository
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Owner decision 2026-10-29 (T25): production gets its first subscriptions with the 0.1.11 migration, so every Owner
 * that already runs hotels starts on a 30-day Business trial covering all of them. Nothing may be locked on day one.
 */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("migration")
class OwnerTrialMigrationTest {
    private val clusters =
        setOf("GUEST_OPERATIONS", "SERVICES_STOCK", "FINANCE_INVOICING", "OPERATIONS_INSIGHTS", "AI_ASSISTANT", "PMS_SYNC")

    private fun withSchema(test: (JdbcTemplate, (String) -> Flyway) -> Unit) {
        val schema = "owner_trial_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)
        try {
            test(jdbc) { target ->
                Flyway
                    .configure()
                    .dataSource(source)
                    .schemas(schema)
                    .defaultSchema(schema)
                    .target(target)
                    .load()
            }
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }

    private fun hotel(
        jdbc: JdbcTemplate,
        owner: String,
        id: String,
        deleted: Boolean = false,
    ) {
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,deleted_at,created_at,updated_at) " +
                "values (?,?,?,?,'hotel','active',case when ? then now() end,now(),now())",
            id,
            owner,
            id,
            id.uppercase(),
            deleted,
        )
    }

    private fun rooms(
        jdbc: JdbcTemplate,
        hotel: String,
        count: Int,
    ) {
        jdbc.update(
            "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F1','Floor',now(),now())",
            "f-$hotel",
            hotel,
        )
        jdbc.update(
            "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'READY','Ready',now(),now())",
            "s-$hotel",
            hotel,
        )
        jdbc.update(
            "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                "created_at,updated_at) values (?,?,'STD','Standard',1,0,2,1,now(),now())",
            "t-$hotel",
            hotel,
        )
        jdbc.update(
            "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,is_active,created_at,updated_at) " +
                "select ? || '-' || n,?,'R' || n,?,?,?,true,now(),now() from generate_series(1,?) n",
            hotel,
            hotel,
            "t-$hotel",
            "f-$hotel",
            "s-$hotel",
            count,
        )
    }

    private fun staff(
        jdbc: JdbcTemplate,
        hotel: String,
        count: Int,
    ) {
        jdbc.update(
            "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                "select ? || '-' || n,?,? || '-' || n || '@example.test','Staff',true,now(),now() from generate_series(1,?) n",
            hotel,
            hotel,
            hotel,
            count,
        )
    }

    @Test fun `every Owner with hotels starts a 30-day Business trial covering all its live hotels and nobody is locked out`() =
        withSchema { jdbc, flyway ->
            flyway("0.1.10").migrate()
            for (owner in listOf("solo", "chain", "empty", "closed")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) values (?,?,'hash','Owner',now(),now())",
                    owner,
                    "$owner@example.test",
                )
            }
            hotel(jdbc, "solo", "solo-a")
            rooms(jdbc, "solo-a", 3)
            staff(jdbc, "solo-a", 2)
            // One Owner outgrows the trial's Business room and staff limits, with several hotels and a retired one.
            for (id in listOf("chain-a", "chain-b", "chain-c")) hotel(jdbc, "chain", id)
            hotel(jdbc, "chain", "chain-gone", deleted = true)
            rooms(jdbc, "chain-a", 70)
            rooms(jdbc, "chain-b", 50)
            staff(jdbc, "chain-b", 60)
            hotel(jdbc, "closed", "closed-a", deleted = true)

            // GOI-review 1 replaces only the sanctioned demo Owner trial with ten-year Business.
            val owners =
                jdbc.queryForList("select distinct owner_id from accommodations where deleted_at is null", String::class.java).toSet()
            assertEquals(setOf("solo", "chain"), owners - "stayflow-demo-owner")

            val before = Instant.now().minusSeconds(60)
            flyway("0.1.11").migrate()
            val after = Instant.now().plusSeconds(60)

            assertEquals(
                owners,
                jdbc.queryForList("select owner_id from owner_trials", String::class.java).toSet(),
                "an Owner with no live hotel has nothing to cover and keeps its trial",
            )
            val trials =
                jdbc
                    .queryForList(
                        "select s.owner_id,s.plan_code,s.months,s.agreed_amount,s.configured,s.actor_type,s.starts_at,s.expires_at," +
                            "s.contract_property_limit,s.contract_room_limit,s.contract_staff_limit,t.subscription_id " +
                            "from owner_subscriptions s join owner_trials t on t.subscription_id=s.id order by s.owner_id",
                    ).associateBy { it["owner_id"] }
            assertEquals(owners, trials.keys)
            for (trial in trials.filterKeys { it != "stayflow-demo-owner" }.values) {
                assertEquals("TRIAL", trial["plan_code"])
                assertEquals(0L, trial["agreed_amount"])
                assertEquals(true, trial["configured"])
                assertEquals("SYSTEM", trial["actor_type"])
                val starts = (trial["starts_at"] as java.sql.Timestamp).toInstant()
                assertTrue(starts in before..after, "a trial starts when the migration runs")
                assertEquals(Duration.ofDays(30), Duration.between(starts, (trial["expires_at"] as java.sql.Timestamp).toInstant()))
            }

            fun covered(owner: String) =
                jdbc
                    .queryForList(
                        "select p.accommodation_id from subscription_properties p where p.subscription_id=? order by 1",
                        String::class.java,
                        trials.getValue(owner)["subscription_id"],
                    )
            assertEquals(listOf("solo-a"), covered("solo"))
            assertEquals(listOf("chain-a", "chain-b", "chain-c"), covered("chain"))
            // Q38: a plan belongs to the Owner, so the three hotels of the chain share one subscription and no second one exists.
            assertEquals(owners.size, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            org.junit.jupiter.api.Assertions.assertThrows(org.springframework.dao.DuplicateKeyException::class.java) {
                jdbc.update(
                    "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,starts_at,expires_at) " +
                        "values ('second-chain','chain','TRIAL','r','system',now(),now(),now()+interval '30 days')",
                )
            }
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from accommodations a where a.deleted_at is null and not exists (" +
                        "select 1 from subscription_properties p join owner_subscriptions s on s.id=p.subscription_id " +
                        "where p.accommodation_id=a.id and s.expires_at>now())",
                    Int::class.java,
                ),
                "every live hotel is covered by a running subscription",
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from subscription_properties where accommodation_id in ('chain-gone','closed-a')",
                    Int::class.java,
                ),
            )
            assertEquals(
                owners.size,
                jdbc.queryForObject("select count(*) from subscription_assignment_history where actor_id='system'", Int::class.java),
            )

            // After checking the historical migration, verify its data with the current repository and schema.
            flyway("latest").migrate()
            val repository = JdbcSubscriptionRepository(jdbc)
            val catalog = repository.catalog()

            fun usage(
                owner: String,
                hotel: String,
            ) = SubscriptionPropertyUsage(
                hotel,
                owner,
                jdbc.queryForObject("select count(*) from rooms where accommodation_id=? and is_active", Int::class.java, hotel)!!,
                jdbc.queryForObject(
                    "select count(*) from accommodation_staffs where accommodation_id=? and is_active",
                    Int::class.java,
                    hotel,
                )!!,
            )
            for ((owner, hotels) in mapOf("solo" to listOf("solo-a"), "chain" to listOf("chain-a", "chain-b", "chain-c"))) {
                val subscription = requireNotNull(repository.subscriptionForProperty(hotels.first()))
                assertFalse(subscription.expired(Instant.now()))
                val plan = SubscriptionSelections.effective(catalog, subscription)
                val capacity = subscription.assess(hotels.map { usage(owner, it) }, plan)
                assertEquals(hotels.size, capacity.properties)
                assertTrue(
                    plan.permissionCodes.containsAll(
                        setOf("property.accommodation.read", "finance.cash_entry.create", "chatbot.chat.use", "property.pms_sync.onboard"),
                    ),
                    "the trial has the Business scope: the foundation and every cluster",
                )
            }
            // Business room and staff limits at least, and never below what the Owner already runs.
            assertEquals(listOf(1, 100, 50), limits(jdbc, "solo"))
            assertEquals(listOf(3, 120, 60), limits(jdbc, "chain"))
        }

    @Test fun `sanctioned demo gets ten-year Business in one slot with every cluster and nobody else gets Business`() =
        withSchema { jdbc, flyway ->
            flyway("0.1.10").migrate()
            jdbc.update(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values ('ordinary','ordinary@example.test','hash','Owner',now(),now())",
            )
            hotel(jdbc, "ordinary", "ordinary-hotel")
            val before = Instant.now().minusSeconds(60)
            flyway("0.1.11").migrate()
            val after = Instant.now().plusSeconds(60)
            val trialState = jdbc.queryForMap("select * from owner_subscriptions where owner_id='stayflow-demo-owner'")
            val currentSchema = flyway("latest")
            currentSchema.migrate()
            val currentState = jdbc.queryForMap("select * from owner_subscriptions where owner_id='stayflow-demo-owner'")
            assertEquals(trialState, currentState.filterKeys { it in trialState })
            val repository = JdbcSubscriptionRepository(jdbc)
            val demo = requireNotNull(repository.subscriptionForProperty("stayflow-demo-hotel"))
            assertEquals("stayflow-demo-owner", demo.ownerId)
            assertEquals("BUSINESS", demo.planCode)
            assertEquals("ADMIN", demo.actorType)
            assertEquals("migration:GOI-review-1", demo.updatedBy)
            assertTrue(demo.configured)
            assertEquals(12, demo.months)
            assertEquals(0L, demo.agreedAmount)
            assertTrue(demo.startsAt in before..after)
            assertTrue(
                demo.expiresAt in before
                    .atOffset(
                        java.time.ZoneOffset.UTC,
                    ).plusYears(10)
                    .toInstant()..after.atOffset(java.time.ZoneOffset.UTC).plusYears(10).toInstant(),
            )
            assertEquals(
                listOf("stayflow-demo-owner"),
                jdbc.queryForList("select owner_id from owner_subscriptions where plan_code='BUSINESS'", String::class.java),
            )
            assertEquals("TRIAL", repository.subscriptionForProperty("ordinary-hotel")!!.planCode)
            val work =
                object : com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork {
                    override fun <T> execute(block: () -> T): T = block()
                }
            val usage =
                object : com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage {
                    override fun owner(accommodationId: String) = "stayflow-demo-owner"

                    override fun read(accommodationId: String) = SubscriptionPropertyUsage(accommodationId, owner(accommodationId), 0, 0)
                }
            val entitlements =
                com.diid.stayflow.subscription.application.service
                    .ReadPropertyEntitlementsService(
                        work,
                        repository,
                        usage,
                        java.time.Clock.systemUTC(),
                    ).execute("stayflow-demo-hotel")
            val catalog = repository.catalog()
            for (code in clusters + "BASE") {
                val permissions = catalog.single { it.code == code }.permissionCodes
                assertTrue(permissions.isNotEmpty(), "$code has operational permissions")
                assertTrue(requireNotNull(entitlements.permissionCodes).containsAll(permissions), "$code passes entitlement gating")
            }
            assertFalse(demo.expired(Instant.now()))
            currentSchema.migrate()
            assertEquals(currentState, jdbc.queryForMap("select * from owner_subscriptions where owner_id='stayflow-demo-owner'"))
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from subscription_assignment_history where actor_id='migration:GOI-review-1'",
                    Int::class.java,
                ),
            )
        }

    @Test fun `demo grant is a no-op when the fixed demo rows are absent`() =
        withSchema { jdbc, flyway ->
            flyway("0.1.10").migrate()
            jdbc.execute("truncate accommodation_owner cascade")
            flyway("0.1.11").migrate()
            assertEquals(0, jdbc.queryForObject("select count(*) from owner_subscriptions", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from subscription_assignment_history", Int::class.java))
        }

    private fun limits(
        jdbc: JdbcTemplate,
        owner: String,
    ) = jdbc.queryForObject(
        "select array[contract_property_limit,contract_room_limit,contract_staff_limit] from owner_subscriptions where owner_id=?",
        { row, _ -> (row.getArray(1).array as Array<*>).map { (it as Number).toInt() } },
        owner,
    )

    @Test fun `the trial plan is Business scope, free, never for sale and one trial exists per Owner`() =
        withSchema { jdbc, flyway ->
            flyway("0.1.11").migrate()
            val trial =
                jdbc.queryForMap(
                    "select kind,available,property_limit from subscription_plan_versions where plan_code='TRIAL' and is_current",
                )
            assertEquals("COMBO", trial["kind"])
            assertEquals(false, trial["available"])
            assertEquals(null, trial["property_limit"], "a trial takes its limits from the subscription, like a contract plan")
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from subscription_plan_prices p join subscription_plan_versions v on v.id=p.plan_version_id where v.plan_code='TRIAL'",
                    Int::class.java,
                ),
            )
            val components = { plan: String ->
                jdbc
                    .queryForList(
                        "select c.component_code from subscription_plan_components c " +
                            "join subscription_plan_versions v on v.id=c.plan_version_id where v.plan_code=? and v.is_current",
                        String::class.java,
                        plan,
                    ).toSet()
            }
            assertEquals(clusters, components("BUSINESS"))
            assertTrue(components("TRIAL").isEmpty(), "Trial scope is derived from Business at read time")

            jdbc.update(
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) values ('o-identity','o@example.test','h',now(),now())",
            )
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) values ('o','o@example.test','o-identity','O',now(),now())",
            )
            hotel(jdbc, "o", "h")
            jdbc.update(
                "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,starts_at,expires_at,actor_type) " +
                    "values ('s','o','TRIAL','r','system',now(),now(),now()+interval '30 days','SYSTEM')",
            )
            jdbc.update("insert into owner_trials(owner_id,subscription_id,granted_at) values ('o','s',now())")
            org.junit.jupiter.api.Assertions.assertThrows(org.springframework.dao.DuplicateKeyException::class.java) {
                jdbc.update("insert into owner_trials(owner_id,subscription_id,granted_at) values ('o','s',now())")
            }
        }

    @Test fun `the foundation and every cluster are for sale at their monthly price with the plan term discounts`() =
        withSchema { jdbc, flyway ->
            flyway("0.1.11").migrate()
            val monthly =
                mapOf(
                    "BASE" to 299000,
                    "GUEST_OPERATIONS" to 100000,
                    "SERVICES_STOCK" to 49000,
                    "FINANCE_INVOICING" to 69000,
                    "OPERATIONS_INSIGHTS" to 49000,
                    "AI_ASSISTANT" to 99000,
                    "PMS_SYNC" to 99000,
                )
            val discounts = mapOf(1 to "0", 3 to "0.05", 6 to "0.10", 12 to "0.17")
            for ((code, price) in monthly) {
                val plan = jdbc.queryForMap("select id, available from subscription_plan_versions where plan_code=? and is_current", code)
                assertEquals(true, plan["available"], "$code is for sale")
                assertEquals(
                    discounts.map { (months, discount) ->
                        months to
                            BigDecimal(price)
                                .multiply(BigDecimal(months))
                                .multiply(BigDecimal.ONE.subtract(BigDecimal(discount)))
                                .divide(BigDecimal(1000), 0, RoundingMode.HALF_UP)
                                .multiply(BigDecimal(1000))
                                .toLong()
                    },
                    jdbc.query(
                        "select months, amount from subscription_plan_prices where plan_version_id=? order by months",
                        { row, _ -> row.getInt("months") to row.getLong("amount") },
                        plan["id"],
                    ),
                    "$code prices use the plan term discounts",
                )
            }
            flyway("latest").migrate()
            val catalog = JdbcSubscriptionRepository(jdbc).catalog()
            // The current quote adds the revised foundation and guest cluster prices for the selected term.
            assertEquals(798000, SubscriptionSelections.quote(catalog, "BASE", listOf("GUEST_OPERATIONS"), 1).amount)
            assertEquals(2274000, SubscriptionSelections.quote(catalog, "BASE", listOf("GUEST_OPERATIONS"), 3).amount)
        }
}
