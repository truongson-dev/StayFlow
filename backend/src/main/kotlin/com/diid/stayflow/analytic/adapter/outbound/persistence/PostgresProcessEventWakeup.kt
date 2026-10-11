package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import org.springframework.jdbc.core.JdbcTemplate

/** PostgreSQL queues NOTIFY with the transaction and delivers it to listeners only after commit. */
class PostgresProcessEventWakeup(
    private val jdbc: JdbcTemplate,
    private val channel: String,
) : ProcessEventWakeup {
    override fun recorded() {
        jdbc.query("select pg_notify(?, '')", { _ -> }, channel)
    }
}
