package com.diid.stayflow.notification.adapter.outbound.metrics

import com.diid.stayflow.notification.adapter.outbound.realtime.NotificationSseConnections
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.result.NotificationStreamEvent
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class NotificationMetricsTest {
    private val registry = SimpleMeterRegistry()

    private class Sink : NotificationStreamSink {
        private var closed: (() -> Unit)? = null

        override fun send(event: NotificationStreamEvent) = Unit

        override fun close() {
            closed?.invoke()
        }

        override fun onClose(action: () -> Unit) {
            closed = action
        }
    }

    @Test fun `push sends are counted per channel and outcome`() {
        val counter = MicrometerPushDeliveryCounter(OperationalMetrics(registry))
        counter.fcm(true)
        counter.fcm(false)
        counter.fcm(false)
        counter.webPush(true)

        fun value(
            channel: String,
            result: String,
        ) = registry
            .get("stayflow.push.deliveries")
            .tag("channel", channel)
            .tag("result", result)
            .counter()
            .count()
        assertEquals(1.0, value("fcm", "delivered"))
        assertEquals(2.0, value("fcm", "failed"))
        assertEquals(1.0, value("webpush", "delivered"))
        assertEquals(0.0, value("webpush", "failed"))
    }

    @Test fun `the notification stream gauge follows the open streams`() {
        val connections = NotificationSseConnections()
        NotificationStreamMetrics(connections).bindTo(registry)
        val gauge = registry.get("stayflow.sse.connections").tag("stream", "notification").gauge()
        assertEquals(0.0, gauge.value())
        val first = Sink()
        connections.register("hotel", NotificationRecipient.staff("a"), first)
        connections.register("hotel", NotificationRecipient.staff("b"), Sink())
        assertEquals(2.0, gauge.value())
        first.close()
        assertEquals(1.0, gauge.value())
    }
}
