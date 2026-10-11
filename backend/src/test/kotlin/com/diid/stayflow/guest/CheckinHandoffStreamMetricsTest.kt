package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.outbound.metrics.CheckinHandoffStreamMetrics
import com.diid.stayflow.guest.adapter.outbound.realtime.CheckinHandoffSseConnections
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class CheckinHandoffStreamMetricsTest {
    private class Sink : CheckinHandoffSink {
        private var closed: (() -> Unit)? = null

        override fun send(event: CheckinHandoffResult) = Unit

        override fun pulse(ready: Boolean) = Unit

        override fun close() {
            closed?.invoke()
        }

        override fun onClose(action: () -> Unit) {
            closed = action
        }
    }

    @Test fun `the hand-off stream gauge follows the open desk streams`() {
        val registry = SimpleMeterRegistry()
        val connections = CheckinHandoffSseConnections()
        CheckinHandoffStreamMetrics(connections).bindTo(registry)
        val gauge = registry.get("stayflow.sse.connections").tag("stream", "checkin_handoff").gauge()
        assertEquals(0.0, gauge.value())
        val desk = Sink()
        connections.register("hotel", GuestActor("STAFF", "a", "hotel"), desk)
        assertEquals(1.0, gauge.value())
        desk.close()
        assertEquals(0.0, gauge.value())
    }
}
