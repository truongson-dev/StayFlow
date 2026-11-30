package com.diid.stayflow.shared.infrastructure.metrics

import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import java.util.concurrent.ConcurrentHashMap

/**
 * Refreshes every [MetricsSnapshotSource] (task and voice gauges) at a fixed delay, the first time at startup. One
 * source failing never stops the others, and a failure is logged once until that source recovers, so an outage does not
 * flood the log every minute. The job only reads, so two colors running it at once do no harm.
 */
class MetricsSnapshotScheduler(
    private val sources: List<MetricsSnapshotSource>,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val failing = ConcurrentHashMap.newKeySet<MetricsSnapshotSource>()

    @Scheduled(fixedDelayString = "\${stayflow.metrics.snapshot-delay-ms:60000}")
    fun run() {
        for (source in sources) {
            try {
                source.refresh()
                failing.remove(source)
            } catch (failure: RuntimeException) {
                if (failing.add(source)) {
                    logger.warn("A metrics snapshot could not be refreshed; keeping its last value", failure)
                }
            }
        }
    }
}
