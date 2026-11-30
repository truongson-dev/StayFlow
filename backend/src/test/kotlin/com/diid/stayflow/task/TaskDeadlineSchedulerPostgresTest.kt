package com.diid.stayflow.task

import com.diid.stayflow.authentication.LoginIdentityFixture
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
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

@SpringBootTest(
    properties = [
        "task.deadlines.enabled=true",
        "task.deadlines.delay-ms=100",
        "staff.work-shift.expiry-enabled=false",
        "communication.runtime.scheduling-enabled=false",
        "notification.push.enabled=false",
    ],
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class TaskDeadlineSchedulerPostgresTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
    ) {
        companion object {
            private val schema = "task_scheduler_" + UUID.randomUUID().toString().replace("-", "")

            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                val url = System.getenv("AUTH_TEST_DATABASE_URL")
                val user = System.getenv("AUTH_TEST_DATABASE_USERNAME")
                val password = System.getenv("AUTH_TEST_DATABASE_PASSWORD")
                DriverManager.getConnection(url, user, password).use { c ->
                    c.createStatement().use { it.execute("CREATE SCHEMA $schema") }
                }
                val scopedUrl = url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                Flyway
                    .configure()
                    .dataSource(scopedUrl, user, password)
                    .schemas(schema)
                    .defaultSchema(schema)
                    .load()
                    .migrate()
                // Seed a previous process's durable task before the scheduler is constructed.
                DriverManager.getConnection(scopedUrl, user, password).use { c ->
                    c.autoCommit = false
                    val transactional = JdbcTemplate(SingleConnectionDataSource(c, true))
                    transactional.update(
                        "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                            "updated_at) values ('owner',?,?,'Owner',true,now(),now())",
                        "owner@example.test",
                        LoginIdentityFixture.forEmail(transactional, "owner@example.test", "unused"),
                    )
                    c.createStatement().use { s ->
                        s.executeUpdate(
                            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                                "values ('hotel','owner','Hotel','TASK-SCHED','test','active','EXTERNAL',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                                "updated_at) values ('reception','hotel','staff@example.test','Reception',true,now()," +
                                "now())",
                        )
                        s.executeUpdate(
                            "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                                "updated_at) values ('reception','hotel',1,now(),now())",
                        )
                        s.executeUpdate(
                            "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values " +
                                "('reception','hotel','receptionist')",
                        )
                        s.executeUpdate(
                            "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                                "permission_code) values ('reception','hotel','task.task.assign')",
                        )
                        s.executeUpdate(
                            "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at," +
                                "expected_end_at,created_at,updated_at) values ('shift','hotel','reception'," +
                                "now()-interval '1 hour',now()+interval '3 hours',now()-interval '1 hour'," +
                                "now()-interval '1 hour')",
                        )
                        s.executeUpdate(
                            "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                                "updated_at) values ('overdue','hotel','house-keeping','Recover this task'," +
                                "'broadcasted','checkout_finalized',now()-interval '11 minutes',now()-interval '11 " +
                                "minutes')",
                        )
                    }
                    com.diid.stayflow.subscription.SubscribedPropertyFixture
                        .assignExisting(transactional)
                    c.commit()
                }
                r.add("spring.datasource.url") { scopedUrl }
                r.add("spring.datasource.username") { user }
                r.add("spring.datasource.password") { password }
                r.add("spring.flyway.schemas") { schema }
                r.add("spring.flyway.default-schema") { schema }
                r.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                r.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-app-url") { "https://guest.example.test/" }
                r.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
            }
        }

        @Test fun `scheduler recovers persisted overdue task after startup and does not repeat escalation`() {
            val timeout = System.nanoTime() + 10_000_000_000L
            while (System.nanoTime() < timeout &&
                jdbc.queryForObject("select status from requests where id='overdue'", String::class.java) != "escalated_to_reception"
            ) {
                Thread.sleep(25)
            }
            assertEquals(
                "escalated_to_reception",
                jdbc.queryForObject("select status from requests where id='overdue'", String::class.java),
            )
            Thread.sleep(350)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from request_activities where request_id='overdue' and action='escalated'",
                    Int::class.java,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from request_activities where request_id='overdue' and action='reminded'",
                    Int::class.java,
                ),
            )
        }
    }
