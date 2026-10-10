package com.diid.stayflow.communication.adapter.outbound.metrics

import com.diid.stayflow.shared.infrastructure.metrics.MetricNames
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshot
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshotSource
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.binder.MeterBinder
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration

/**
 * `stayflow_voice_rooms_active`: voice channels with at least one participant who joined, has not left and whose lease is
 * alive. A phone that lost its connection stops heartbeating, and after [lease] its session is expired by the same rule the
 * voice use cases apply (`VoiceSession.expired`), even before the reconciler closes it, so a crashed client never keeps a
 * room "active". The count is read into a snapshot once a minute (see [MetricsSnapshotSource]).
 */
class VoiceRoomMetrics(
    private val jdbc: JdbcTemplate,
    private val clock: Clock,
    private val lease: Duration = Duration.ofSeconds(60),
) : MeterBinder,
    MetricsSnapshotSource {
    private val snapshot = MetricsSnapshot<Long>()

    override fun bindTo(registry: MeterRegistry) {
        Gauge
            .builder(MetricNames.VOICE_ROOMS_ACTIVE) { snapshot.reading { it.toDouble() } }
            .description("Voice channels with a joined participant whose lease is alive; NaN until the first refresh")
            .register(registry)
    }

    override fun refresh() {
        snapshot.set(
            jdbc.queryForObject(
                "select count(distinct channel_id) from voice_sessions where left_at is null and last_seen_at > ?",
                Long::class.java,
                Timestamp.from(clock.instant().minus(lease)),
            ) ?: 0L,
        )
    }
}
