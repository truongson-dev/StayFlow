package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Duration

class RequestActivityTest {
    private val clock = SteppingClock()
    private val registry = SimpleMeterRegistry()
    private val names = mutableMapOf<String, String?>("acc-1" to "Hotel Sông Hàn", "acc-2" to "Hotel Mỹ Khê")
    private var nameLookups = 0
    private val activity =
        RequestActivity(registry, clock) {
            nameLookups++
            names[it]
        }

    private fun staff(
        id: String,
        role: String = "receptionist",
        accommodation: String? = "acc-1",
    ) = ActivityActor("STAFF:$id", role, accommodation)

    private fun online(role: String) =
        registry
            .find(MetricNames.USERS_ONLINE)
            .tag("role", role)
            .gauge()!!
            .value()

    private fun activeAccommodations() = registry.find(MetricNames.ACCOMMODATIONS_ACTIVE).gauge()!!.value()

    @Test fun `distinct principals are counted per role for five minutes after their last request`() {
        activity.record(staff("1"))
        activity.record(staff("1"))
        activity.record(staff("2"))
        activity.record(staff("3", role = "housekeeper"))
        activity.record(ActivityActor("OWNER:9", "owner", null))
        assertEquals(2.0, online("receptionist"))
        assertEquals(1.0, online("housekeeper"))
        assertEquals(1.0, online("owner"))
        assertEquals(0.0, online("guest"))

        clock.advance(Duration.ofMinutes(4))
        activity.record(staff("2"))
        clock.advance(Duration.ofMinutes(2))
        assertEquals(1.0, online("receptionist"))
        assertEquals(0.0, online("housekeeper"))
        assertEquals(0.0, online("owner"))
    }

    @Test fun `every fixed role has a gauge from the start so a dashboard sees zero instead of nothing`() {
        listOf("owner", "agency", "admin", "guest", "staff").forEach { assertEquals(0.0, online(it)) }
    }

    @Test fun `hotels are active for fifteen minutes and a request without a hotel does not count one`() {
        activity.record(staff("1"))
        activity.record(staff("2", accommodation = "acc-2"))
        activity.record(ActivityActor("AGENCY:1", "agency", null))
        assertEquals(2.0, activeAccommodations())
        clock.advance(Duration.ofMinutes(14))
        assertEquals(2.0, activeAccommodations())
        activity.record(staff("1"))
        clock.advance(Duration.ofMinutes(2))
        assertEquals(1.0, activeAccommodations())
    }

    @Test fun `requests are counted per hotel and the info gauge names the hotel once`() {
        repeat(3) { activity.record(staff("1")) }
        activity.record(staff("2", accommodation = "acc-2"))
        assertEquals(
            3.0,
            registry
                .find(MetricNames.ACCOMMODATION_REQUESTS)
                .tag("accommodation_id", "acc-1")
                .counter()!!
                .count(),
        )
        assertEquals(
            1.0,
            registry
                .find(MetricNames.ACCOMMODATION_REQUESTS)
                .tag("accommodation_id", "acc-2")
                .counter()!!
                .count(),
        )
        val info = registry.find(MetricNames.ACCOMMODATION_INFO).tag("accommodation_id", "acc-1").gauge()!!
        assertEquals(1.0, info.value())
        assertEquals("Hotel Sông Hàn", info.id.getTag("name"))
        assertEquals(2, nameLookups) // one lookup per hotel, not per request
    }

    @Test fun `a name that could not be read is retried later, not on every request`() {
        names["acc-3"] = null
        repeat(5) { activity.record(staff("1", accommodation = "acc-3")) }
        assertNull(registry.find(MetricNames.ACCOMMODATION_INFO).gauge())
        assertEquals(1, nameLookups)
        names["acc-3"] = "Hotel Late"
        clock.advance(Duration.ofSeconds(61))
        activity.record(staff("1", accommodation = "acc-3"))
        assertEquals(
            "Hotel Late",
            registry
                .find(MetricNames.ACCOMMODATION_INFO)
                .gauge()!!
                .id
                .getTag("name"),
        )
    }

    @Test fun `many first requests of one hotel at the same moment look its name up once`() {
        val lookups =
            java.util.concurrent.atomic
                .AtomicInteger()
        val slow =
            RequestActivity(SimpleMeterRegistry(), clock) {
                lookups.incrementAndGet()
                Thread.sleep(50)
                "Hotel Slow"
            }
        val start = java.util.concurrent.CountDownLatch(1)
        val pool =
            java.util.concurrent.Executors
                .newFixedThreadPool(8)
        try {
            val calls =
                (1..8).map { n ->
                    pool.submit {
                        start.await()
                        slow.record(staff("$n", accommodation = "acc-slow"))
                    }
                }
            start.countDown()
            calls.forEach { it.get(5, java.util.concurrent.TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }
        assertEquals(1, lookups.get())
    }

    @Test fun `a failing name lookup never fails the request`() {
        val failing = RequestActivity(SimpleMeterRegistry(), clock) { throw IllegalStateException("db down") }
        failing.record(staff("1"))
        assertEquals(1, failing.online("receptionist"))
    }

    @Test fun `an open stream keeps its principal online past the window until it is released`() {
        val actor = staff("1")
        activity.record(actor)
        val release = activity.hold(actor)
        clock.advance(Duration.ofMinutes(30))
        assertEquals(1.0, online("receptionist"))
        release()
        release() // releasing twice must not go below zero or free another stream
        assertEquals(0.0, online("receptionist"))
    }

    @Test fun `two streams of one principal need both to close`() {
        val actor = staff("1")
        activity.record(actor)
        val first = activity.hold(actor)
        val second = activity.hold(actor)
        clock.advance(Duration.ofMinutes(10))
        first()
        assertEquals(1.0, online("receptionist"))
        second()
        assertEquals(0.0, online("receptionist"))
    }

    @Test fun `too many different roles cannot create unbounded series`() {
        repeat(100) { activity.record(staff("p$it", role = "role-$it")) }
        val series = registry.find(MetricNames.USERS_ONLINE).gauges().size
        assertEquals(true, series <= 32, "series: $series")
        assertEquals(100.0, registry.find(MetricNames.USERS_ONLINE).gauges().sumOf { it.value() })
    }
}
