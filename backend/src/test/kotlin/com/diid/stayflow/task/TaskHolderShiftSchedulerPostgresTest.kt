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
        "task.deadlines.enabled=false",
        "task.holders.enabled=true",
        "task.holders.delay-ms=100",
        "staff.work-shift.expiry-enabled=false",
        "communication.runtime.scheduling-enabled=false",
        "notification.push.enabled=false",
    ],
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class TaskHolderShiftSchedulerPostgresTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
    ) {
        companion object {
            private val schema = "task_holders_" + UUID.randomUUID().toString().replace("-", "")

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
                // Durable holders seeded before the sweep starts: one about to leave, one already gone, one long gone but back.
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
                                "values ('hotel','owner','Hotel','TASK-HOLD','test','active','EXTERNAL',now(),now())",
                        )
                        // (staff, role, shift start, shift end, stopped at)
                        val shifts =
                            listOf(
                                listOf("reception", "receptionist", "now()-interval '1 hour'", "now()+interval '3 hours'", "null"),
                                listOf("leaving", "housekeeper", "now()-interval '4 hours'", "now()+interval '5 minutes'", "null"),
                                listOf("gone", "housekeeper", "now()-interval '4 hours'", "now()-interval '1 minute'", "null"),
                                listOf(
                                    "stopped",
                                    "housekeeper",
                                    "now()-interval '1 hour'",
                                    "now()+interval '3 hours'",
                                    "now()-interval '1 minute'",
                                ),
                                listOf("staying", "housekeeper", "now()-interval '1 hour'", "now()+interval '3 hours'", "null"),
                            )
                        for ((id, role, start, end, stopped) in shifts) {
                            s.executeUpdate(
                                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                                    "values ('$id','hotel','$id@example.test','$id',true,now(),now())",
                            )
                            s.executeUpdate(
                                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                                    "values ('$id','hotel',1,now(),now())",
                            )
                            s.executeUpdate(
                                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('$id','hotel','$role')",
                            )
                            val permission = if (role == "receptionist") "task.task.assign" else "task.task.claim"
                            s.executeUpdate(
                                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                                    "values ('$id','hotel','$permission')",
                            )
                            if (role == "housekeeper") {
                                s.executeUpdate(
                                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                                        "values ('$id','hotel','task.task.complete')",
                                )
                            }
                            s.executeUpdate(
                                "insert into staff_work_shifts(id,accommodation_id,staff_id,started_at,expected_end_at,ended_at," +
                                    "created_at,updated_at) values ('shift-$id','hotel','$id',$start,$end,$stopped,$start,$start)",
                            )
                        }
                        // (task, holder, status, age)
                        for ((id, holder, status, age) in listOf(
                            listOf("warned-1", "leaving", "claimed", "2 minutes"),
                            listOf("warned-2", "leaving", "force_assigned", "30 minutes"),
                            listOf("fresh", "gone", "claimed", "1 minute"),
                            listOf("late", "stopped", "force_assigned", "30 minutes"),
                            listOf("kept", "staying", "claimed", "1 minute"),
                        )) {
                            s.executeUpdate(
                                "insert into requests(id,accommodation_id,category,content,status,origin,owner_staff_id,created_at," +
                                    "updated_at) values ('$id','hotel','house-keeping','Held task','$status','manual','$holder'," +
                                    "now()-interval '$age',now()-interval '$age')",
                            )
                        }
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

        private fun state(id: String) =
            jdbc
                .queryForMap(
                    "select status, owner_staff_id from requests where id=?",
                    id,
                ).let { listOf(it["status"], it["owner_staff_id"]) }

        @Test fun `the sweep warns a holder near shift end once and returns tasks of holders who left`() {
            val timeout = System.nanoTime() + 10_000_000_000L
            while (System.nanoTime() < timeout &&
                jdbc.queryForObject("select count(*) from requests where owner_staff_id in ('gone','stopped')", Int::class.java) != 0
            ) {
                Thread.sleep(25)
            }
            // An expired shift and a stopped shift both count as gone; a fresh task rejoins the pool, a late one waits for reception.
            assertEquals(listOf("broadcasted", null), state("fresh"))
            assertEquals(listOf("escalated_to_reception", null), state("late"))
            assertEquals(listOf("claimed", "leaving"), state("warned-1"))
            assertEquals(listOf("force_assigned", "leaving"), state("warned-2"))
            assertEquals(listOf("claimed", "staying"), state("kept"))
            Thread.sleep(350)
            assertEquals(
                listOf(
                    mapOf("request_id" to "fresh", "actor_staff_id" to null, "from" to "gone", "trigger" to "shift_ended"),
                    mapOf("request_id" to "late", "actor_staff_id" to null, "from" to "stopped", "trigger" to "shift_ended"),
                ),
                jdbc.queryForList(
                    "select request_id, actor_staff_id, details->>'fromStaffId' as from, details->>'trigger' as trigger " +
                        "from request_activities where action='release' order by request_id",
                ),
            )
            // Reception hears about each returned task; the holder about to leave is warned once with the count of what is held.
            assertEquals(
                listOf("fresh", "late"),
                jdbc.queryForList(
                    "select request_id from notifications where kind='TASK_RELEASED' and staff_id='reception' order by request_id",
                    String::class.java,
                ),
            )
            assertEquals(
                listOf(mapOf("staff_id" to "leaving", "request_id" to null, "held" to "2")),
                jdbc.queryForList(
                    "select staff_id, request_id, params->>'heldTaskCount' as held from notifications where kind='WORK_SHIFT_ENDING'",
                ),
            )
            jdbc.update("delete from authorization_staff_permissions where staff_id='staying' and permission_code='task.task.complete'")
            val permissionTimeout = System.nanoTime() + 10_000_000_000L
            while (System.nanoTime() < permissionTimeout && state("kept")[1] != null) Thread.sleep(25)
            assertEquals(listOf("broadcasted", null), state("kept"))
            assertEquals(
                "access_revoked",
                jdbc.queryForObject(
                    "select details->>'trigger' from request_activities where request_id='kept' and action='release'",
                    String::class.java,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from notifications where request_id='kept' and staff_id='staying' and kind='TASK_AVAILABLE' and push_status='PENDING'",
                    Int::class.java,
                ),
            )
        }
    }
