package com.diid.stayflow.booking

import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger

/** The room rows behind a seeded booking: every folio charge records one of them. */
object BookedRoomFixtures {
    private val codes = AtomicInteger()

    fun catalog(
        jdbc: JdbcTemplate,
        scope: String,
    ) {
        jdbc.update(
            "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'FX','Fixture floor',now(),now())",
            "fixture-floor-$scope",
            scope,
        )
        jdbc.update(
            "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                "values (?,?,'OCCUPIED','Fixture',now(),now())",
            "fixture-status-$scope",
            scope,
        )
        jdbc.update(
            "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                "created_at,updated_at) values (?,?,'FIXTURE','Fixture',1,0,2,1,now(),now())",
            "fixture-type-$scope",
            scope,
        )
    }

    /** [status] is the reservation status (`PENDING`, `IN_HOUSE`, `CHECKED_OUT`) matching the seeded booking. */
    fun room(
        jdbc: JdbcTemplate,
        scope: String,
        bookingId: String,
        id: String,
        status: String,
        startsAt: Instant,
        expiresAt: Instant,
    ) {
        jdbc.update(
            "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                "values (?,?,?,?,?,?,now(),now())",
            "unit-$id",
            scope,
            id,
            "fixture-type-$scope",
            "fixture-floor-$scope",
            "fixture-status-$scope",
        )
        jdbc.update(
            "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan,base_amount," +
                "room_total,status,code,starts_at,expires_at,checked_in_at,checked_out_at,created_at,updated_at) " +
                "values ('BOOKING',?,?,?,?,?,'DAY',0,0,?,?,?,?,?,?,now(),now())",
            id,
            scope,
            bookingId,
            "unit-$id",
            "fixture-type-$scope",
            status,
            "BKF%05d".format(codes.incrementAndGet() % 100_000),
            Timestamp.from(startsAt),
            Timestamp.from(expiresAt),
            Timestamp.from(startsAt).takeIf { status != "PENDING" },
            Timestamp.from(expiresAt).takeIf { status == "CHECKED_OUT" },
        )
    }

    /** Links [roomId] to its booking's folio, as opening the booking's account does in production. */
    fun link(
        jdbc: JdbcTemplate,
        scope: String,
        bookingId: String,
        roomId: String,
    ) {
        jdbc.update(
            "insert into folio_reservations(accommodation_id,folio_id,reservation_id,money_kind) " +
                "select ?,id,?,kind from folios, unnest(array['STAY','SERVICE']) kind where accommodation_id = ? and booking_id = ?",
            scope,
            roomId,
            scope,
            bookingId,
        )
    }
}
