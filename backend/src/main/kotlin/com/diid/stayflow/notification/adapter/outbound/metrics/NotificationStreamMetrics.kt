package com.diid.stayflow.notification.adapter.outbound.metrics

import com.diid.stayflow.notification.adapter.outbound.realtime.NotificationSseConnections
import com.diid.stayflow.shared.infrastructure.metrics.MetricNames
import com.diid.stayflow.shared.infrastructure.metrics.SseStream
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.binder.MeterBinder

/** `stayflow_sse_connections{stream="notification"}`: the notification streams open on this instance. */
class NotificationStreamMetrics(
    private val connections: NotificationSseConnections,
) : MeterBinder {
    override fun bindTo(registry: MeterRegistry) {
        Gauge
            .builder(MetricNames.SSE_CONNECTIONS, connections) { it.openCount().toDouble() }
            .tag("stream", SseStream.NOTIFICATION.tag)
            .register(registry)
    }
}
