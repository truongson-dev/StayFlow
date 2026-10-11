package com.diid.stayflow.guest.adapter.outbound.metrics

import com.diid.stayflow.guest.adapter.outbound.realtime.CheckinHandoffSseConnections
import com.diid.stayflow.shared.infrastructure.metrics.MetricNames
import com.diid.stayflow.shared.infrastructure.metrics.SseStream
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.binder.MeterBinder

/** `stayflow_sse_connections{stream="checkin_handoff"}`: the check-in hand-off streams open on this instance. */
class CheckinHandoffStreamMetrics(
    private val connections: CheckinHandoffSseConnections,
) : MeterBinder {
    override fun bindTo(registry: MeterRegistry) {
        Gauge
            .builder(MetricNames.SSE_CONNECTIONS, connections) { it.openCount().toDouble() }
            .tag("stream", SseStream.CHECKIN_HANDOFF.tag)
            .register(registry)
    }
}
