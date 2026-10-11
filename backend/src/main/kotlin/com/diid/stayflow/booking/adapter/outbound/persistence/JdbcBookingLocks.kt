package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import org.springframework.jdbc.core.JdbcTemplate

/** Transaction-scoped PostgreSQL advisory lock on `(accommodation, key)`. */
class JdbcBookingLocks(
    private val jdbc: JdbcTemplate,
) : BookingLocks {
    override fun acquire(
        accommodationId: String,
        key: String,
    ) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, accommodationId, key)
    }
}
