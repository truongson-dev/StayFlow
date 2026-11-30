package com.diid.stayflow.shared.infrastructure.metrics

import org.springframework.jdbc.core.JdbcTemplate
import java.time.Duration

/**
 * A gauge that needs the database never queries it from the scrape. Its context keeps a snapshot, written only by
 * [refresh], which [MetricsSnapshotScheduler] calls once a minute off the request path; the gauge reads the snapshot and
 * does no I/O, so a slow or broken database can neither slow a scrape nor turn it into an error.
 */
interface MetricsSnapshotSource {
    /** Reads the database and replaces the snapshot. Throws when it cannot; the snapshot then keeps its last good value. */
    fun refresh()
}

/** The latest value of a [MetricsSnapshotSource]; [get] is null until the first refresh succeeded. */
class MetricsSnapshot<T : Any> {
    @Volatile
    private var value: T? = null

    fun get(): T? = value

    fun set(next: T) {
        value = next
    }

    /** The gauge reading of [read] on the snapshot: Prometheus' NaN (no sample) while nothing was read yet, never a made-up zero. */
    fun reading(read: (T) -> Double): Double = value?.let(read) ?: Double.NaN
}

object MetricsQueries {
    /** How long a snapshot query may run before the database cancels it. */
    val TIMEOUT: Duration = Duration.ofSeconds(5)

    /** A template over the same pool whose every statement is cancelled after [TIMEOUT], for the snapshot queries only. */
    fun bounded(jdbc: JdbcTemplate): JdbcTemplate =
        JdbcTemplate(requireNotNull(jdbc.dataSource) { "Metrics snapshots need a data source" }).apply {
            queryTimeout = TIMEOUT.seconds.toInt()
        }
}
