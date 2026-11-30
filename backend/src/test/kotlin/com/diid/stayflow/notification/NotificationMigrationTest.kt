package com.diid.stayflow.notification

import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcNotificationInboxRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcPushRepository
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Instant
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("migration")
class NotificationMigrationTest {
    @Test fun `upgrade preserves baseline notification ownership read state and push delivery`() {
        val schema = "notification_upgrade_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)

        fun flyway(target: String = "0.1.0") =
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .target(target)
                .load()
        try {
            assertEquals(1, flyway("0.0.0").migrate().migrationsExecuted)
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            jdbc.execute(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values('h','o','Hotel','H','hotel','active',now(),now())",
            )
            jdbc.execute(
                "insert into accommodation_staffs(id,accommodation_id,email,name,created_at," +
                    "updated_at) values('s','h','s@test','Staff',now(),now()),('s2','h','s2@test','Staff'," +
                    "now(),now())",
            )
            jdbc.execute(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at," +
                    "updated_at) values('r','h','supplies','Task','broadcasted','manual',now(),now())",
            )
            jdbc.execute(
                "insert into notification_push_devices values('d','h','s','android','synthetic-registration-token',true,now(),now())",
            )
            jdbc.execute(
                """insert into notifications
                (id,accommodation_id,request_id,staff_id,event_id,kind,title,body,push_status,expires_at,next_attempt_at,created_at)
                values('n','h','r','s','event','TASK_AVAILABLE','Task','Preview','DONE',
                '2026-09-01T02:00:00Z','2026-09-01T00:00:00Z','2026-09-01T00:00:00Z')""",
            )
            jdbc.execute("insert into notification_push_deliveries values('delivery','n','d','SENT',1,'provider-id',null,now())")
            jdbc.execute(
                """insert into notifications
                (id,accommodation_id,request_id,staff_id,event_id,kind,title,body,push_status,expires_at,next_attempt_at,created_at,read_at)
                values('n-read','h','r','s','event-read','TASK_AVAILABLE','Read task','Preview','DONE',
                '2026-09-01T02:00:00Z','2026-09-01T00:00:00Z','2026-09-01T00:00:00Z','2026-09-01T01:00:00Z')""",
            )
            val beforeNotifications = jdbc.queryForList("select * from notifications order by id")
            val beforeDevices = jdbc.queryForList("select * from notification_push_devices order by id")
            val beforeDeliveries = jdbc.queryForList("select * from notification_push_deliveries order by id")
            assertEquals(1, flyway().migrate().migrationsExecuted)
            assertEquals(beforeNotifications, jdbc.queryForList("select * from notifications order by id"))
            assertEquals(beforeDevices, jdbc.queryForList("select * from notification_push_devices order by id"))
            assertEquals(beforeDeliveries, jdbc.queryForList("select * from notification_push_deliveries order by id"))
            assertEquals(0, flyway().migrate().migrationsExecuted)
            assertEquals(
                listOf("0.0.0", "0.1.0"),
                jdbc.queryForList(
                    "select version from flyway_schema_history where version is not null and success order by installed_rank",
                    String::class.java,
                ),
            )
            assertEquals(
                85,
                jdbc.queryForObject(
                    "select count(*) from information_schema.tables where table_schema=? and table_name<>'flyway_schema_history'",
                    Int::class.java,
                    schema,
                ),
            )
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from information_schema.tables where table_schema=? and table_name " +
                        "in ('request_staff_notifications','communication_push_intents'," +
                        "'communication_push_devices','communication_push_deliveries')",
                    Int::class.java,
                    schema,
                ),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from communication_channel_memberships", Int::class.java))
            assertEquals(
                "provider-id",
                jdbc.queryForObject(
                    "select provider_message_id from notification_push_deliveries where " +
                        "notification_id='n' and status='SENT' and attempts=1",
                    String::class.java,
                ),
            )
            val inbox = JdbcNotificationInboxRepository(jdbc)
            val push = JdbcPushRepository(jdbc)
            assertEquals(1L, inbox.unreadCount("s", "h"))
            assertEquals(0L, inbox.unreadCount("s2", "h"))
            val beforeRead = requireNotNull(push.intent("n", false))
            assertTrue(inbox.markRead("s", "h", "n", Instant.parse("2026-09-03T00:00:00Z")))
            push.update(beforeRead)
            assertNotNull(requireNotNull(push.intent("n", false)).readAt)
            assertEquals(0L, inbox.unreadCount("s", "h"))
            assertTrue(push.due(Instant.now(), 100).isEmpty())
            flyway().validate()
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
