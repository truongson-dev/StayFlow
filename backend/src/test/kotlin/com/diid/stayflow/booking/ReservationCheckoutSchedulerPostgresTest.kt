package com.diid.stayflow.booking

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
        "reservation.checkout.enabled=true",
        "reservation.checkout.delay-ms=100",
        "reservation.activation.enabled=false",
    ],
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ReservationCheckoutSchedulerPostgresTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
    ) {
        companion object {
            private val schema = "checkout_scheduler_" + UUID.randomUUID().toString().replace("-", "")

            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                val url = System.getenv("AUTH_TEST_DATABASE_URL")
                val user = System.getenv("AUTH_TEST_DATABASE_USERNAME")
                val password = System.getenv("AUTH_TEST_DATABASE_PASSWORD")
                val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema"
                Flyway
                    .configure()
                    .dataSource(scoped, user, password)
                    .schemas(schema)
                    .defaultSchema(schema)
                    .load()
                    .migrate()
                DriverManager.getConnection(scoped, user, password).use { c ->
                    c.autoCommit = false
                    val scopedJdbc = JdbcTemplate(SingleConnectionDataSource(c, true))
                    scopedJdbc.update(
                        "insert into accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) " +
                            "values('o',?,?,'Owner',now(),now())",
                        "o@test",
                        LoginIdentityFixture.forEmail(scopedJdbc, "o@test", "hash"),
                    )
                    c.createStatement().use { s ->
                        s.executeUpdate(
                            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                                "values('h','o','Hotel','H','hotel','active','EXTERNAL',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values('f'," +
                                "'h','F','Floor',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                                "values('occupied','h','OCCUPIED','Occupied',now(),now()),('dirty','h','DIRTY'," +
                                "'Dirty',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                                "standard_children,max_adult,max_children,created_at,updated_at) values('t','h','T'," +
                                "'Type',1,0,2,0,now(),now())",
                        )
                        s.executeUpdate(
                            "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                                "created_at,updated_at) values('r','h','R','t','f','occupied',now(),now())",
                        )
                        s.executeUpdate(
                            "insert into reservations(stay_kind,id,room_id,accommodation_id,code,starts_at,expires_at," +
                                "occupancy_applied_at) values('GUEST_QR','due','r','h','DUE00001',now()-interval '2 hours'," +
                                "now()-interval '1 hour',now()-interval '2 hours')",
                        )
                    }
                    com.diid.stayflow.subscription.SubscribedPropertyFixture
                        .assignExisting(scopedJdbc)
                    c.commit()
                }
                r.add("spring.datasource.url") { scoped }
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

        @Test fun `startup scheduler recovers overdue checkout and repeats without duplicate task`() {
            val deadline = System.nanoTime() + 10_000_000_000L
            while (System.nanoTime() < deadline &&
                jdbc.queryForObject("select checkout_finalized_at is null from reservations where id='due'", Boolean::class.java) == true
            ) {
                Thread.sleep(25)
            }
            assertEquals(
                false,
                jdbc.queryForObject("select checkout_finalized_at is null from reservations where id='due'", Boolean::class.java),
            )
            assertEquals("dirty", jdbc.queryForObject("select room_status_id from rooms where id='r'", String::class.java))
            Thread.sleep(350)
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from requests where origin='checkout_finalized' and status='broadcasted' and category='house-keeping'",
                    Int::class.java,
                ),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from request_activities where action='created' and accommodation_id='h'",
                    Int::class.java,
                ),
            )
        }
    }
