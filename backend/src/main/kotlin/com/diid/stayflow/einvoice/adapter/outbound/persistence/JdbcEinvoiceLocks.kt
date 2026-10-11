package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceLocks
import org.springframework.jdbc.core.JdbcTemplate

/** Transaction-scoped PostgreSQL advisory lock on `(accommodation, key)`. */
class JdbcEinvoiceLocks(
    private val jdbc: JdbcTemplate,
) : EinvoiceLocks {
    override fun acquire(
        accommodationId: String,
        key: String,
    ) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, accommodationId, key)
    }
}
