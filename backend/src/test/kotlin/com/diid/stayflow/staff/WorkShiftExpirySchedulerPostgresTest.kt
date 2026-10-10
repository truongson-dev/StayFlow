package com.diid.stayflow.staff

import com.diid.stayflow.authentication.LoginIdentityFixture
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.SingleConnectionDataSource
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.DriverManager
import java.util.Base64
import java.util.UUID

/** An isolated schema prevents the real scheduled task racing other suites' mutable test clocks. */
@SpringBootTest(
    properties = [
        "staff.work-shift.expiry-enabled=true",
        "staff.work-shift.expiry-delay-ms=100",
    ],
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class WorkShiftExpirySchedulerPostgresTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
    ) {
        companion object {
            private val schema = "staff_scheduler_" + UUID.randomUUID().toString().replace("-", "")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                val url = System.getenv("AUTH_TEST_DATABASE_URL")
                DriverManager
                    .getConnection(
                        url,
                        System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                        System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
                    ).use { connection ->
                        connection.createStatement().use { it.execute("CREATE SCHEMA $schema") }
                    }
                val scopedUrl = url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                // Simulate a previous application instance leaving an overdue shift in durable storage.
                // The actual scheduler does not exist until Spring starts after these properties return.
                Flyway
                    .configure()
                    .dataSource(
                        scopedUrl,
                        System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                        System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
                    ).schemas(schema)
                    .defaultSchema(schema)
                    .load()
                    .migrate()
                DriverManager
                    .getConnection(
                        scopedUrl,
                        System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                        System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
                    ).use { connection ->
                        connection.autoCommit = false
                        val transactional = JdbcTemplate(SingleConnectionDataSource(connection, true))
                        transactional.update(
                            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                                "updated_at) values ('scheduler-owner',?,?,'Owner',true,now(),now())",
                            "owner@example.test",
                            LoginIdentityFixture.forEmail(transactional, "owner@example.test", "unused"),
                        )
                        connection.createStatement().use { statement ->
                            statement.executeUpdate(
                                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                                    "values ('scheduler-hotel','scheduler-owner','Hotel','SCHED','test','active','EXTERNAL',now()," +
                                    "now())",
                            )
                            statement.executeUpdate(
                                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                                    "updated_at) values ('scheduler-staff','scheduler-hotel','staff@example.test','Staff'," +
                                    "true,now(),now())",
                            )
                            statement.executeUpdate(
                                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                                    "expected_end_at,created_at,updated_at) values ('scheduler-shift','scheduler-hotel'," +
                                    "'scheduler-staff',now()-interval '5 hours',now()-interval '1 hour',now()-interval '5 " +
                                    "hours',now()-interval '5 hours')",
                            )
                            statement.executeUpdate(
                                "insert into auth_refresh_sessions(id,subject_type,subject_id,accommodation_id," +
                                    "refresh_jti,family_id,token_hash,issued_at,created_at,updated_at) values " +
                                    "('scheduler-session','STAFF','scheduler-staff'," +
                                    "'scheduler-hotel','scheduler-jti','scheduler-family','unused',now()-interval '5 " +
                                    "hours',now()-interval '5 hours',now()-interval '5 hours')",
                            )
                        }
                        com.diid.stayflow.subscription.SubscribedPropertyFixture
                            .assignExisting(transactional)
                        connection.commit()
                    }
                registry.add("spring.datasource.url") { scopedUrl }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("spring.flyway.schemas") { schema }
                registry.add("spring.flyway.default-schema") { schema }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        @Test fun `real scheduler recovers shift persisted before startup without requests and retries ticks idempotently`() {
            val timeout = System.nanoTime() + 10_000_000_000L
            while (System.nanoTime() < timeout &&
                jdbc.queryForObject("select ended_at is not null from staff_work_shifts where id='scheduler-shift'", Boolean::class.java) !=
                true
            ) {
                Thread.sleep(25)
            }
            assertTrue(
                jdbc.queryForObject(
                    "select ended_at=expected_end_at and end_reason='EXPIRED' from staff_work_shifts where id='scheduler-shift'",
                    Boolean::class.java,
                )!!,
            )
            assertTrue(
                jdbc.queryForObject(
                    "select revoked_at is null from auth_refresh_sessions where id='scheduler-session'",
                    Boolean::class.java,
                )!!,
            )
            Thread.sleep(300)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from staff_activities where shift_id='scheduler-shift' and action='WORK_SHIFT_EXPIRED'",
                    Int::class.java,
                ),
            )
            assertEquals(
                "STAFF",
                jdbc.queryForObject("select target_type from staff_activities where shift_id='scheduler-shift'", String::class.java),
            )
        }
    }
