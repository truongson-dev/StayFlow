package com.diid.stayflow.booking

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcReservationHistoryReader
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Real trigger and as-of reads: snapshots share the stay transaction, across all persistence writers. */
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class ReservationHistoryPostgresIntegrationTest {
    private val arrival = Instant.parse("2026-03-01T07:00:00Z")
    private val deadline = arrival.plusSeconds(86400)

    @Test fun `native and booked admissions retain the room and deadline known before extension move and checkout`() =
        withDatabase { _, jdbc ->
            seedBooking(jdbc)
            insert(jdbc, "native", "HISTORY1")
            insert(jdbc, "booked", "BOOKED01", "history-booking")
            val reader = JdbcReservationHistoryReader(jdbc)
            val extended = deadline.plusSeconds(86400)
            jdbc.update(
                "update reservations set expires_at=?,updated_at=? where id in ('native','booked')",
                Timestamp.from(extended),
                Timestamp.from(arrival.plusSeconds(3600)),
            )
            jdbc.update(
                "update reservations set room_id='history-room-2',updated_at=? where id in ('native','booked')",
                Timestamp.from(arrival.plusSeconds(7200)),
            )
            val before = reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(1800))
            assertEquals(2, before.size)
            assertTrue(before.all { it.roomId == "upgrade-room" && it.expiresAt == deadline })
            assertEquals("history-booking", before.single { it.reservationId == "booked" }.bookingId)
            val afterExtension = reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(5400))
            assertTrue(afterExtension.all { it.roomId == "upgrade-room" && it.expiresAt == extended })
            val afterMove = reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(9000))
            assertTrue(afterMove.all { it.roomId == "history-room-2" && it.expiresAt == extended })
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=?,checkout_finalized_at=?,updated_at=? " +
                    "where id in ('native','booked')",
                Timestamp.from(arrival.plusSeconds(10800)),
                Timestamp.from(arrival.plusSeconds(10800)),
                Timestamp.from(arrival.plusSeconds(10800)),
            )
            assertEquals(afterMove, reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(9000)))
            assertTrue(reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(10800)).isEmpty())
            assertTrue(reader.coverageAt("upgrade-hotel", arrival.plusSeconds(1800)).complete)
        }

    @Test fun `same-clock observations use deterministic order and unrelated writes do not create history`() =
        withDatabase { _, jdbc ->
            insert(jdbc, "native", "HISTORY1")
            jdbc.update("update reservations set expires_at=? where id='native'", Timestamp.from(deadline.plusSeconds(86400)))
            jdbc.update("update reservations set room_id='history-room-2' where id='native'")
            jdbc.update("update reservations set base_amount=1,room_total=1 where id='native'")
            val stay = JdbcReservationHistoryReader(jdbc).inHouseAt("upgrade-hotel", arrival).single()
            assertEquals("history-room-2", stay.roomId)
            assertEquals(deadline.plusSeconds(86400), stay.expiresAt)
            assertEquals(3, count(jdbc, "native"))
            jdbc.update(
                "update reservations set updated_at=?,expires_at=? where id='native'",
                Timestamp.from(arrival.minusSeconds(60)),
                Timestamp.from(deadline.plusSeconds(172800)),
            )
            assertTrue(JdbcReservationHistoryReader(jdbc).inHouseAt("upgrade-hotel", arrival.minusSeconds(1)).isEmpty())
            assertEquals(
                deadline.plusSeconds(172800),
                JdbcReservationHistoryReader(jdbc).inHouseAt("upgrade-hotel", arrival).single().expiresAt,
            )
        }

    @Test fun `rollback never leaks an extended moved or closed stay into historical reads`() =
        withDatabase { source, jdbc ->
            insert(jdbc, "native", "HISTORY1")
            val reader = JdbcReservationHistoryReader(jdbc)
            val before = reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(1800))
            TransactionTemplate(DataSourceTransactionManager(source)).executeWithoutResult { transaction ->
                jdbc.update(
                    "update reservations set room_id='history-room-2',expires_at=?,updated_at=? where id='native'",
                    Timestamp.from(deadline.plusSeconds(86400)),
                    Timestamp.from(arrival.plusSeconds(900)),
                )
                jdbc.update(
                    "update reservations set status='CHECKED_OUT',checked_out_at=?,updated_at=? where id='native'",
                    Timestamp.from(arrival.plusSeconds(1200)),
                    Timestamp.from(arrival.plusSeconds(1200)),
                )
                assertTrue(reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(1800)).isEmpty())
                transaction.setRollbackOnly()
            }
            assertEquals(before, reader.inHouseAt("upgrade-hotel", arrival.plusSeconds(1800)))
            assertEquals(1, count(jdbc, "native"))
        }

    @Test fun `history is tenant scoped immutable and a deletion tombstone does not erase prior admissions`() =
        withDatabase { _, jdbc ->
            insert(jdbc, "native", "HISTORY1")
            val reader = JdbcReservationHistoryReader(jdbc)
            assertTrue(reader.inHouseAt("empty-hotel", arrival).isEmpty())
            assertTrue(reader.coverageAt("empty-hotel", arrival).complete)
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update reservation_stay_history set expires_at=expires_at+interval '1 day' where reservation_id='native'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("delete from reservation_stay_history where reservation_id='native'")
            }
            assertThrows(DataIntegrityViolationException::class.java) {
                jdbc.update("update reservations set accommodation_id='empty-hotel' where id='native'")
            }
            jdbc.update("delete from reservations where id='native'")
            assertEquals(1, reader.inHouseAt("upgrade-hotel", arrival).size)
            val deletion =
                jdbc
                    .queryForObject(
                        "select max(effective_at) from reservation_stay_history where reservation_id='native'",
                        Timestamp::class.java,
                    )!!
                    .toInstant()
            assertEquals(1, reader.inHouseAt("upgrade-hotel", deletion.minusMillis(1)).size)
            assertTrue(reader.inHouseAt("upgrade-hotel", deletion).isEmpty())
            assertTrue(reader.inHouseAt("upgrade-hotel", deletion.plusMillis(1)).isEmpty())
        }

    @Test fun `pre-upgrade projections use an immutable baseline and disclose incomplete coverage`() =
        withDatabase(legacy = true) { _, jdbc ->
            val reader = JdbcReservationHistoryReader(jdbc)
            val baseline =
                jdbc
                    .queryForObject(
                        "select effective_at from reservation_stay_history where reservation_id='active'",
                        Timestamp::class.java,
                    )!!
                    .toInstant()
            val at = baseline.minusSeconds(60)
            val before = reader.inHouseAt("upgrade-hotel", at).single { it.reservationId == "active" }
            assertFalse(reader.coverageAt("upgrade-hotel", at).complete)
            assertEquals(baseline, reader.coverageAt("upgrade-hotel", at).knownFrom)
            jdbc.update(
                "update reservations set room_id='history-room-2',expires_at=expires_at+interval '1 day',updated_at=? where id='active'",
                Timestamp.from(baseline.plusSeconds(60)),
            )
            assertEquals(before, reader.inHouseAt("upgrade-hotel", at).single { it.reservationId == "active" })
            assertTrue(reader.coverageAt("upgrade-hotel", baseline).complete)
            assertEquals(
                "history-room-2",
                reader.inHouseAt("upgrade-hotel", baseline.plusSeconds(60)).single { it.reservationId == "active" }.roomId,
            )
        }

    @Test fun `pending and no-show reservation states remain supported without inventing occupancy`() =
        withDatabase { _, jdbc ->
            jdbc.update(
                "insert into reservations(id,accommodation_id,status,expires_at,created_at,updated_at) " +
                    "values ('pending','upgrade-hotel','PENDING',?,?,?)",
                Timestamp.from(deadline),
                Timestamp.from(arrival),
                Timestamp.from(arrival),
            )
            jdbc.update("update reservations set status='NO_SHOW',updated_at=? where id='pending'", Timestamp.from(deadline))
            assertEquals(2, count(jdbc, "pending"))
            assertTrue(JdbcReservationHistoryReader(jdbc).inHouseAt("upgrade-hotel", deadline).isEmpty())
            assertEquals(
                "NO_SHOW",
                jdbc.queryForObject(
                    "select status from reservation_stay_history where reservation_id='pending' order by history_id desc limit 1",
                    String::class.java,
                ),
            )
        }

    @Test fun `timeline batches native historical rooms future deadlines overdue and actual departures`() =
        withDatabase { _, jdbc ->
            seedBooking(jdbc)
            insert(jdbc, "native", "HISTORY1")
            insert(jdbc, "booked", "BOOKED01", "history-booking")
            jdbc.update(
                "update reservations set room_id='history-room-2',updated_at=? where id='native'",
                Timestamp.from(arrival.plusSeconds(3600)),
            )
            val reader = JdbcReservationHistoryReader(jdbc)
            val spans = reader.windows("upgrade-hotel", arrival, deadline.plusSeconds(7200), deadline.plusSeconds(3600))
            assertEquals(2, spans.size)
            assertTrue(spans.all { it.reservationId == "native" })
            assertEquals(listOf("upgrade-room", "history-room-2"), spans.map { it.roomId })
            assertEquals(arrival.plusSeconds(3600), spans.first().until)
            assertTrue(spans.first().movedOut)
            assertFalse(spans.first().overdue)
            assertTrue(spans.last().overdue)
            assertEquals(deadline, spans.last().until)
            assertEquals(
                1,
                reader.windows("upgrade-hotel", deadline.plusSeconds(1), deadline.plusSeconds(7200), deadline.plusSeconds(3600)).size,
            )
            assertTrue(reader.windows("empty-hotel", arrival, deadline, arrival).isEmpty())
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=?,checkout_finalized_at=?,updated_at=? where id='native'",
                Timestamp.from(deadline.plusSeconds(3600)),
                Timestamp.from(deadline.plusSeconds(3600)),
                Timestamp.from(deadline.plusSeconds(3600)),
            )
            val closed = reader.windows("upgrade-hotel", arrival, deadline.plusSeconds(7200), deadline.plusSeconds(7200))
            assertEquals(deadline.plusSeconds(3600), closed.last().until)
            assertFalse(closed.last().overdue)
            assertTrue(
                reader
                    .windows(
                        "upgrade-hotel",
                        deadline.plusSeconds(3601),
                        deadline.plusSeconds(7200),
                        deadline.plusSeconds(7200),
                    ).isEmpty(),
            )
        }

    @Test fun `booked timeline uses its own admitted room and accepted deadline even outside the booking header dates`() =
        withDatabase { _, jdbc ->
            seedBooking(jdbc)
            insert(jdbc, "booked", "BOOKED01", "history-booking")
            insert(jdbc, "native", "HISTORY1")
            jdbc.update(
                "update reservations set expires_at=?,updated_at=? where id='booked'",
                Timestamp.from(deadline.plusSeconds(86400)),
                Timestamp.from(arrival.plusSeconds(3600)),
            )
            jdbc.update(
                "update reservations set room_id='history-room-2',updated_at=? where id='booked'",
                Timestamp.from(arrival.plusSeconds(7200)),
            )
            val reader = JdbcReservationHistoryReader(jdbc)
            val spans =
                reader.bookedWindows(
                    "upgrade-hotel",
                    setOf("booked", "native", "missing"),
                    deadline.plusSeconds(1),
                    deadline.plusSeconds(3600),
                    arrival.plusSeconds(10800),
                )
            assertEquals(2, spans.size)
            assertTrue(spans.all { it.reservationId == "booked" })
            val current = spans.single { it.roomId == "history-room-2" }
            assertEquals(arrival.plusSeconds(7200), current.from)
            assertEquals(arrival, current.historyKnownFrom)
            assertEquals(deadline.plusSeconds(86400), current.until)
            assertEquals("upgrade-room", spans.first().roomId)
            val early =
                reader.bookedWindows(
                    "upgrade-hotel",
                    setOf("booked"),
                    arrival,
                    arrival.plusSeconds(3600),
                    arrival.plusSeconds(10800),
                )
            assertEquals("upgrade-room", early.single().roomId)
            assertEquals(arrival.plusSeconds(7200), early.single().until)
            assertTrue(early.single().movedOut)
            assertTrue(reader.bookedWindows("empty-hotel", setOf("booked"), arrival, deadline, arrival).isEmpty())
            assertTrue(reader.bookedWindows("upgrade-hotel", emptySet(), arrival, deadline, arrival).isEmpty())
        }

    @Test fun `booked historical reads retain the earliest baseline room anchor even wholly before its observation`() =
        withDatabase { _, jdbc ->
            seedBooking(jdbc)
            jdbc.execute("alter table reservations disable trigger reservation_stay_history_capture")
            try {
                insert(jdbc, "booked", "BOOKED01", "history-booking")
            } finally {
                jdbc.execute("alter table reservations enable trigger reservation_stay_history_capture")
            }
            val baseline = arrival.plusSeconds(3600)
            jdbc.update(
                "insert into reservation_stay_history(accommodation_id,reservation_id,effective_at,source,booking_id,code," +
                    "room_id,room_type_id,starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status) " +
                    "select accommodation_id,id,?,'MIGRATION_BASELINE',booking_id,code,room_id,room_type_id," +
                    "starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status from reservations where id='booked'",
                Timestamp.from(baseline),
            )
            jdbc.update(
                "update reservations set room_id='history-room-2',updated_at=? where id='booked'",
                Timestamp.from(arrival.plusSeconds(7200)),
            )
            val reader = JdbcReservationHistoryReader(jdbc)
            val anchor =
                reader
                    .bookedWindows(
                        "upgrade-hotel",
                        setOf("booked"),
                        arrival,
                        arrival.plusSeconds(1800),
                        arrival.plusSeconds(10800),
                    ).single()
            assertEquals("upgrade-room", anchor.roomId)
            assertEquals(baseline, anchor.from)
            assertEquals(baseline, anchor.historyKnownFrom)
            assertFalse(anchor.historyComplete)
            assertTrue(anchor.movedOut)
            val afterMove =
                reader.bookedWindows(
                    "upgrade-hotel",
                    setOf("booked"),
                    arrival.plusSeconds(9000),
                    deadline,
                    arrival.plusSeconds(10800),
                )
            assertEquals(listOf("upgrade-room", "history-room-2"), afterMove.map { it.roomId })
            assertTrue(afterMove.all { it.historyKnownFrom == baseline })
        }

    @Test fun `deletion after a backwards clock cannot precede and resurrect the latest admitted observation`() =
        withDatabase { _, jdbc ->
            insert(jdbc, "native", "HISTORY1")
            val future = Instant.parse("2099-01-01T00:00:00Z")
            jdbc.update(
                "update reservations set expires_at=?,updated_at=? where id='native'",
                Timestamp.from(deadline.plusSeconds(86400)),
                Timestamp.from(future),
            )
            jdbc.update(
                "update reservations set expires_at=?,updated_at=? where id='native'",
                Timestamp.from(deadline.plusSeconds(172800)),
                Timestamp.from(arrival),
            )
            val reader = JdbcReservationHistoryReader(jdbc)
            assertEquals(1, reader.inHouseAt("upgrade-hotel", future).size)
            jdbc.update("delete from reservations where id='native'")
            val deletion =
                jdbc
                    .queryForObject(
                        "select effective_at from reservation_stay_history where reservation_id='native' and source='DELETED'",
                        Timestamp::class.java,
                    )!!
                    .toInstant()
            assertFalse(deletion.isBefore(future))
            assertEquals(1, reader.inHouseAt("upgrade-hotel", future.minusMillis(1)).size)
            assertTrue(reader.inHouseAt("upgrade-hotel", future).isEmpty())
            assertTrue(reader.inHouseAt("upgrade-hotel", future.plusMillis(1)).isEmpty())
        }

    @Test fun `range coverage detects unknown admission inside the day even when both endpoint instants are complete`() =
        withDatabase { _, jdbc ->
            jdbc.execute("alter table reservations disable trigger reservation_stay_history_capture")
            try {
                insert(jdbc, "native", "HISTORY1")
            } finally {
                jdbc.execute("alter table reservations enable trigger reservation_stay_history_capture")
            }
            val baseline = arrival.plusSeconds(3600)
            jdbc.update(
                "insert into reservation_stay_history(accommodation_id,reservation_id,effective_at,source,booking_id,code," +
                    "room_id,room_type_id,starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status) " +
                    "select accommodation_id,id,?,'MIGRATION_BASELINE',booking_id,code,room_id,room_type_id," +
                    "starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status from reservations where id='native'",
                Timestamp.from(baseline),
            )
            val checkout = arrival.plusSeconds(7200)
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=?,checkout_finalized_at=?,updated_at=? where id='native'",
                Timestamp.from(checkout),
                Timestamp.from(checkout),
                Timestamp.from(checkout),
            )
            val reader = JdbcReservationHistoryReader(jdbc)
            val dayFrom = arrival.minusSeconds(7 * 3600)
            val dayUntil = dayFrom.plusSeconds(86400)
            assertTrue(reader.coverageAt("upgrade-hotel", dayFrom).complete)
            assertTrue(reader.coverageAt("upgrade-hotel", dayUntil.minusSeconds(1)).complete)
            val range = reader.coverageBetween("upgrade-hotel", dayFrom, dayUntil)
            assertFalse(range.complete)
            assertEquals(baseline, range.knownFrom)
            assertTrue(reader.coverageBetween("upgrade-hotel", dayFrom, arrival).complete)
            assertFalse(reader.coverageBetween("upgrade-hotel", arrival, baseline).complete)
            assertTrue(reader.coverageBetween("upgrade-hotel", baseline, dayUntil).complete)
            assertTrue(reader.coverageBetween("upgrade-hotel", checkout, dayUntil).complete)
            assertTrue(reader.coverageBetween("upgrade-hotel", arrival, arrival).complete)
            assertTrue(reader.coverageBetween("empty-hotel", dayFrom, dayUntil).complete)
        }

    private fun insert(
        jdbc: JdbcTemplate,
        id: String,
        code: String,
        bookingId: String? = null,
    ) {
        jdbc.update(
            "insert into reservations(id,accommodation_id,booking_id,room_id,room_type_id,code,rate_plan,status," +
                "starts_at,checked_in_at,expires_at,created_at,updated_at) " +
                "values (?,'upgrade-hotel',?,'upgrade-room','upgrade-type',?,'DAY','IN_HOUSE',?,?,?,?,?)",
            id,
            bookingId,
            code,
            Timestamp.from(arrival),
            Timestamp.from(arrival),
            Timestamp.from(deadline),
            Timestamp.from(arrival),
            Timestamp.from(arrival),
        )
    }

    private fun count(
        jdbc: JdbcTemplate,
        id: String,
    ): Int = jdbc.queryForObject("select count(*) from reservation_stay_history where reservation_id=?", Int::class.java, id)!!

    private fun seedBooking(jdbc: JdbcTemplate) {
        jdbc.update(
            "insert into guests(id,accommodation_id,code,source,created_at,updated_at) " +
                "values ('history-guest','upgrade-hotel','G26-0001','DIRECT',now(),now())",
        )
        jdbc.update(
            "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                "values ('history-booking','upgrade-hotel','BK26-0001','history-guest','DIRECT','CHECKED_IN',?,?,'OWNER','upgrade-owner',?,?)",
            Timestamp.from(arrival),
            Timestamp.from(deadline),
            Timestamp.from(arrival),
            Timestamp.from(arrival),
        )
    }

    private fun withDatabase(
        legacy: Boolean = false,
        test: (DriverManagerDataSource, JdbcTemplate) -> Unit,
    ) {
        val schema = "stay_history_" + UUID.randomUUID().toString().replace("-", "")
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
                .locations("filesystem:${Path.of("src/main/resources/db/migration").toAbsolutePath()}")
                .target(target)
                .load()
                .migrate()
        try {
            migrate("0.0.0")
            val oldData = Files.readString(Path.of("src/test/resources/db/seed_v0_0_0_upgrade.sql"))
            jdbc.execute(if (legacy) oldData else oldData.substringBefore("INSERT INTO reservations"))
            migrate("0.1.10")
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "select 'history-room-2',accommodation_id,'102',room_type_id,floor_id,room_status_id,created_at,updated_at " +
                    "from rooms where id='upgrade-room'",
            )
            test(source, jdbc)
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
