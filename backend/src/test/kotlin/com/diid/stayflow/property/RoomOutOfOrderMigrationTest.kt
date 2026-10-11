package com.diid.stayflow.property

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("migration")
class RoomOutOfOrderMigrationTest {
    @Test fun `rooms in MAINTENANCE get one open out-of-order period from their last update`() {
        val schema = "room_out_of_order_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)

        fun flyway(target: String) =
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .target(target)
                .load()

        fun periods() =
            jdbc.queryForList(
                "select room_id || ' ' || to_char(started_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' ' || " +
                    "coalesce(ended_at::text, 'open') from room_out_of_order_periods order by room_id",
                String::class.java,
            )
        try {
            flyway("0.1.1").migrate()
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            jdbc.execute(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values('a','o','Hotel','A','hotel','active',now(),now())",
            )
            jdbc.execute(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values('f','a','F1','Floor 1',now(),now())",
            )
            for (status in listOf("READY", "MAINTENANCE")) {
                jdbc.update(
                    "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values(?,'a',?,?,now(),now())",
                    status,
                    status,
                    status,
                )
            }
            jdbc.execute(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values('t','a','STD','Standard',1,0,2,1,now(),now())",
            )
            for ((room, status) in listOf("r-1" to "READY", "r-2" to "MAINTENANCE", "r-3" to "MAINTENANCE")) {
                jdbc.update(
                    "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,is_active,created_at,updated_at) " +
                        "values(?,'a',?,'t','f',?,true,now(),'2026-09-20 08:00:00+00')",
                    room,
                    room,
                    status,
                )
            }
            val migration = flyway("0.1.2")
            assertEquals(1, migration.migrate().migrationsExecuted)
            val backfilled = listOf("r-2 2026-09-20 08:00 open", "r-3 2026-09-20 08:00 open")
            assertEquals(backfilled, periods())

            // At most one open period per room, and a period never ends before it starts.
            assertThrows(Exception::class.java) {
                jdbc.execute("insert into room_out_of_order_periods(id,accommodation_id,room_id,started_at) values('x','a','r-2',now())")
            }
            assertThrows(Exception::class.java) {
                jdbc.execute(
                    "update room_out_of_order_periods set ended_at = started_at - interval '1 minute' where room_id = 'r-3'",
                )
            }

            // Rerunning the backfill statements leaves the periods alone.
            jdbc.execute(
                "insert into room_out_of_order_periods(id,accommodation_id,room_id,started_at) " +
                    "select gen_random_uuid()::text, r.accommodation_id, r.id, r.updated_at from rooms r " +
                    "join room_statuses s on s.id = r.room_status_id and s.accommodation_id = r.accommodation_id " +
                    "where s.code = 'MAINTENANCE' and not exists " +
                    "(select 1 from room_out_of_order_periods p where p.room_id = r.id and p.ended_at is null)",
            )
            assertEquals(backfilled, periods())
            assertEquals(0, migration.migrate().migrationsExecuted)
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
