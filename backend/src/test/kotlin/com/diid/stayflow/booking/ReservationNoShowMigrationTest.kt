package com.diid.stayflow.booking

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("migration")
class ReservationNoShowMigrationTest {
    @Test fun `no-show rooms keep when they turned no-show and other rooms are left alone`() {
        val schema = "reservation_no_show_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)

        fun migrate(target: String) =
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .target(target)
                .load()
                .migrate()

        fun at(text: String) = Timestamp.from(Instant.parse(text))
        try {
            migrate("0.1.1")
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            jdbc.execute(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values('h','o','Hotel','H','hotel','active',now(),now())",
            )
            jdbc.execute(
                "insert into guests(id,accommodation_id,code,source,created_at,updated_at) values('g','h','G1','DIRECT',now(),now())",
            )
            val booking =
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,no_show_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values(?,'h',?,'g','DIRECT',?,?,?,?,'STAFF','s',now(),now())"
            jdbc.update(booking, "in-house", "BK26-0001", "CHECKED_IN", at("2026-09-24T04:00:00Z"), at("2026-09-27T05:00:00Z"), null)
            jdbc.update(
                booking,
                "no-show",
                "BK26-0002",
                "NO_SHOW",
                at("2026-09-24T04:00:00Z"),
                at("2026-09-27T05:00:00Z"),
                at("2026-09-24T23:00:00Z"),
            )
            val room =
                "insert into reservations(id,accommodation_id,booking_id,status,expires_at,created_at,updated_at) " +
                    "values(?,'h',?,?,'2026-09-27T05:00:00Z','2026-09-20T00:00:00Z',?)"
            jdbc.update(room, "marked", "in-house", "NO_SHOW", at("2026-09-25T00:00:00Z"))
            jdbc.update(room, "unlogged", "in-house", "NO_SHOW", at("2026-09-25T01:00:00Z"))
            jdbc.update(room, "pending", "in-house", "PENDING", at("2026-09-25T02:00:00Z"))
            jdbc.update(room, "whole", "no-show", "NO_SHOW", at("2026-09-25T03:00:00Z"))
            val history =
                "insert into booking_history(id,accommodation_id,booking_id,action,detail,created_at) " +
                    "values(?,'h','in-house','room_no_show',cast(? as jsonb),?)"
            jdbc.update(history, "h1", """{"bookingRoomIds":["other"],"fees":{}}""", at("2026-09-23T23:00:00Z"))
            jdbc.update(history, "h2", """{"bookingRoomIds":["marked"],"fees":{"marked":500000}}""", at("2026-09-24T23:00:00Z"))
            migrate("0.1.2")
            val noShowAt =
                jdbc
                    .queryForList("select id, no_show_at from reservations order by id")
                    .associate { it["id"] to (it["no_show_at"] as Timestamp?)?.toInstant() }
            assertEquals(
                mapOf(
                    // Its room_no_show entry; a room never logged takes its last update; the booking's no-show otherwise.
                    "marked" to Instant.parse("2026-09-24T23:00:00Z"),
                    "unlogged" to Instant.parse("2026-09-25T01:00:00Z"),
                    "pending" to null,
                    "whole" to Instant.parse("2026-09-24T23:00:00Z"),
                ),
                noShowAt,
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from reservations where reinstated_at is not null", Int::class.java))
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
