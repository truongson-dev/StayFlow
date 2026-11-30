package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.application.port.outbound.InventoryLocks
import org.springframework.jdbc.core.JdbcTemplate

/** Transaction-scoped PostgreSQL advisory lock on `(accommodation, key)`. */
class JdbcInventoryLocks(
    private val jdbc: JdbcTemplate,
) : InventoryLocks {
    override fun acquire(
        accommodationId: String,
        key: String,
    ) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, accommodationId, key)
    }
}
