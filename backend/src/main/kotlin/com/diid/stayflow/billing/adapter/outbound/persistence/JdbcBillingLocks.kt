package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import org.springframework.jdbc.core.JdbcTemplate

/** Transaction-scoped PostgreSQL advisory lock on `(accommodation, key)`. */
class JdbcBillingLocks(
    private val jdbc: JdbcTemplate,
) : BillingLocks {
    override fun acquire(
        accommodationId: String,
        key: String,
    ) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, accommodationId, key)
    }
}
