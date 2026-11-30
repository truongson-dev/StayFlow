package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.Meter
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate

class OperationalMetricsTest {
    private val registry = SimpleMeterRegistry()
    private val metrics = OperationalMetrics(registry)
    private val transaction =
        TransactionTemplate(
            DataSourceTransactionManager(DriverManagerDataSource("jdbc:h2:mem:operational-metrics;DB_CLOSE_DELAY=-1", "sa", "")),
        )

    private fun MeterRegistry.value(
        name: String,
        vararg tags: String,
    ) = find(name).tags(*tags).counter()?.count()

    @AfterEach fun close() = registry.close()

    @Test fun `check-ins, checkouts and chat messages are counted when the transaction commits, not before`() {
        transaction.executeWithoutResult {
            metrics.checkedIn()
            metrics.checkedOut()
            metrics.chatMessageSent(ChatSender.GUEST)
            assertEquals(0.0, registry.value(MetricNames.CHECKINS))
            assertEquals(0.0, registry.value(MetricNames.CHECKOUTS))
        }
        assertEquals(1.0, registry.value(MetricNames.CHECKINS))
        assertEquals(1.0, registry.value(MetricNames.CHECKOUTS))
        assertEquals(1.0, registry.value(MetricNames.CHAT_MESSAGES, "sender", "guest"))
        assertEquals(0.0, registry.value(MetricNames.CHAT_MESSAGES, "sender", "staff"))
    }

    @Test fun `a rolled back transaction counts nothing`() {
        transaction.executeWithoutResult { status ->
            metrics.checkedIn()
            metrics.checkedOut()
            metrics.chatMessageSent(ChatSender.STAFF)
            status.setRollbackOnly()
        }
        assertEquals(0.0, registry.value(MetricNames.CHECKINS))
        assertEquals(0.0, registry.value(MetricNames.CHECKOUTS))
        assertEquals(0.0, registry.value(MetricNames.CHAT_MESSAGES, "sender", "staff"))
    }

    @Test fun `outside a transaction an event is counted at once`() {
        metrics.checkedIn()
        assertEquals(1.0, registry.value(MetricNames.CHECKINS))
    }

    @Test fun `deliveries are counted per channel and result`() {
        metrics.pushDelivery(PushChannel.FCM, true)
        metrics.pushDelivery(PushChannel.FCM, false)
        metrics.pushDelivery(PushChannel.WEBPUSH, true)
        metrics.mailDelivery(true)
        metrics.mailDelivery(false)
        metrics.mailDelivery(false)
        assertEquals(1.0, registry.value(MetricNames.PUSH_DELIVERIES, "result", "delivered", "channel", "fcm"))
        assertEquals(1.0, registry.value(MetricNames.PUSH_DELIVERIES, "result", "failed", "channel", "fcm"))
        assertEquals(1.0, registry.value(MetricNames.PUSH_DELIVERIES, "result", "delivered", "channel", "webpush"))
        assertEquals(0.0, registry.value(MetricNames.PUSH_DELIVERIES, "result", "failed", "channel", "webpush"))
        assertEquals(1.0, registry.value(MetricNames.MAIL_DELIVERIES, "result", "sent"))
        assertEquals(2.0, registry.value(MetricNames.MAIL_DELIVERIES, "result", "failed"))
    }

    @Test fun `client errors are counted per app and kind`() {
        metrics.clientError("extension", ClientErrorKind.JS_ERROR)
        metrics.clientError("extension", ClientErrorKind.JS_ERROR)
        metrics.clientError("pwa", ClientErrorKind.NETWORK)
        assertEquals(2.0, registry.value(MetricNames.CLIENT_ERRORS, "client", "extension", "kind", "js_error"))
        assertEquals(1.0, registry.value(MetricNames.CLIENT_ERRORS, "client", "pwa", "kind", "network"))
    }

    @Test fun `recording never throws into the flow it observes`() {
        val registry = BrokenRegistry()
        val broken = OperationalMetrics(registry)
        registry.armed = true
        assertDoesNotThrow {
            broken.exception("X", "other")
            broken.clientError("other", ClientErrorKind.NETWORK)
        }
    }

    @Test fun `the closed vocabularies are what the contract names`() {
        assertEquals(
            listOf("js_error", "unhandled_rejection", "render_error", "api_5xx", "network"),
            ClientErrorKind.entries.map { it.tag },
        )
        assertEquals(ClientErrorKind.API_5XX, ClientErrorKind.of("api_5xx"))
        assertEquals(null, ClientErrorKind.of("anything else"))
        assertEquals(null, ClientErrorKind.of(null))
    }

    /** Fails to create any counter once armed, as a registry would when a backend rejects a meter. */
    private class BrokenRegistry : SimpleMeterRegistry() {
        var armed = false

        override fun newCounter(id: Meter.Id): Counter {
            if (armed) throw IllegalStateException("registry broke")
            return super.newCounter(id)
        }
    }
}
