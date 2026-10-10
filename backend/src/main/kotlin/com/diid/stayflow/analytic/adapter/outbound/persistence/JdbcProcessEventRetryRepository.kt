package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.domain.model.ProcessEventRetry
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRetryRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcProcessEventRetryRepository(
    private val jdbc: JdbcTemplate,
) : ProcessEventRetryRepository {
    override fun exists(
        eventId: String,
        failedAt: Instant,
    ): Boolean =
        jdbc.queryForObject(
            "select exists(select 1 from diflow_event_retries where event_id=? and failed_at=?)",
            Boolean::class.java,
            eventId,
            Timestamp.from(failedAt),
        ) == true

    override fun append(retry: ProcessEventRetry) {
        jdbc.update(
            "insert into diflow_event_retries(event_id,accommodation_id,failed_at,failure_reason,actor_type,actor_id,reason,retried_at) " +
                "values (?,?,?,?,?,?,?,?)",
            retry.eventId,
            retry.accommodationId,
            Timestamp.from(retry.failedAt),
            retry.failureReason,
            retry.actorType,
            retry.actorId,
            retry.reason,
            Timestamp.from(retry.retriedAt),
        )
    }
}
