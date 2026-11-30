package com.diid.stayflow.booking.adapter.outbound.metrics

import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class MicrometerBookingStayCounterTest {
    @Test fun `check-ins and checkouts feed their own counters`() {
        val registry = SimpleMeterRegistry()
        val counter = MicrometerBookingStayCounter(OperationalMetrics(registry))
        counter.checkedIn()
        counter.checkedIn()
        counter.checkedOut()
        assertEquals(2.0, registry.get("stayflow.checkins").counter().count())
        assertEquals(1.0, registry.get("stayflow.checkouts").counter().count())
    }
}
