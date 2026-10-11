package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.diflow.CachingProcessReportSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.result.ProcessReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportStandard
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class CachingProcessReportSourceTest {
    private class MutableClock(
        var now: Instant,
    ) : Clock() {
        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId?): Clock = this

        override fun instant(): Instant = now
    }

    private val start = Instant.parse("2026-10-29T10:00:00Z")
    private val clock = MutableClock(start)
    private val calls = AtomicInteger()
    private var answer: () -> List<ProcessReportStandard>? = { listOf(standard(30.0)) }
    private val delegate =
        object : ProcessReportSource {
            override fun read(
                accommodationId: String,
                processId: String,
                processVersion: Int,
                from: Instant,
                until: Instant,
            ) = emptyList<ProcessReportRow>()

            override fun standards(
                accommodationId: String,
                processId: String,
                processVersion: Int,
                from: Instant,
                until: Instant,
            ) = calls.incrementAndGet().let { answer() }
        }

    private fun standard(seconds: Double) =
        ProcessReportStandard("Task_A", "PROCESSING", "RECENT", seconds, null, null, null, listOf(20, 40, 60, 80))

    private fun cache(
        ttl: Duration = Duration.ofMinutes(5),
        max: Int = 256,
        zone: String? = "UTC",
    ) = CachingProcessReportSource(delegate, { zone }, clock, ttl, max)

    private fun CachingProcessReportSource.ask(
        hotel: String = "hotel",
        process: String = "Process_A",
        version: Int = 3,
        from: Instant = start.minusSeconds(86400),
        until: Instant = clock.instant(),
    ) = standards(hotel, process, version, from, until)

    @Test fun `a hit within the ttl does not ask DiFlow again, even though the instant moved on`() {
        val source = cache()
        val first = source.ask()
        clock.now = start.plusSeconds(299)
        assertSame(first, source.ask(from = start.plusSeconds(60).minusSeconds(86400)))
        assertEquals(1, calls.get())
    }

    @Test fun `after the ttl DiFlow is asked again`() {
        val source = cache()
        source.ask()
        clock.now = start.plus(Duration.ofMinutes(5))
        answer = { listOf(standard(45.0)) }
        assertEquals(45.0, source.ask()!!.single().referenceSeconds)
        assertEquals(2, calls.get())
    }

    @Test fun `hotel, process, version and window are separate keys`() {
        val source = cache()
        source.ask()
        source.ask(hotel = "other")
        source.ask(process = "Process_B")
        source.ask(version = 4)
        source.ask(from = start.minusSeconds(7 * 86400))
        assertEquals(5, calls.get())
        source.ask()
        source.ask(hotel = "other")
        source.ask(process = "Process_B")
        source.ask(version = 4)
        source.ask(from = start.minusSeconds(7 * 86400))
        assertEquals(5, calls.get())
    }

    @Test fun `the window is keyed by the hotel-local day`() {
        val source = cache(zone = "Asia/Ho_Chi_Minh")
        val late = Instant.parse("2026-10-29T16:30:00Z")
        val next = Instant.parse("2026-10-29T17:30:00Z") // 00:30 the next local day
        source.ask(from = late, until = late)
        source.ask(from = late.plusSeconds(60), until = late.plusSeconds(60))
        assertEquals(1, calls.get())
        source.ask(from = next, until = next)
        assertEquals(2, calls.get())
    }

    @Test fun `unavailable and failing answers are never kept`() {
        val source = cache()
        answer = { null }
        assertNull(source.ask())
        assertNull(source.ask())
        answer = { throw IllegalStateException("down") }
        assertThrows(IllegalStateException::class.java) { source.ask() }
        answer = { listOf(standard(30.0)) }
        assertEquals(30.0, source.ask()!!.single().referenceSeconds)
        assertEquals(4, calls.get())
        source.ask()
        assertEquals(4, calls.get())
    }

    @Test fun `an unknown hotel zone goes straight to DiFlow`() {
        val source = cache(zone = null)
        source.ask()
        source.ask()
        assertEquals(2, calls.get())
    }

    @Test fun `a ttl of zero or less disables the memory`() {
        listOf(Duration.ZERO, Duration.ofMinutes(-1)).forEach { ttl ->
            calls.set(0)
            val source = cache(ttl)
            source.ask()
            source.ask()
            assertEquals(2, calls.get())
        }
    }

    @Test fun `concurrent readers of one key trigger a single DiFlow call`() {
        val release = CountDownLatch(1)
        val entered = CountDownLatch(1)
        answer = {
            entered.countDown()
            release.await(5, TimeUnit.SECONDS)
            listOf(standard(30.0))
        }
        val source = cache()
        val pool = Executors.newFixedThreadPool(8)
        try {
            val first = pool.submit<List<ProcessReportStandard>?> { source.ask() }
            entered.await(5, TimeUnit.SECONDS)
            val others = (1..7).map { pool.submit<List<ProcessReportStandard>?> { source.ask() } }
            Thread.sleep(150)
            release.countDown()
            val all = listOf(first) + others
            all.forEach { assertEquals(30.0, it.get(5, TimeUnit.SECONDS)!!.single().referenceSeconds) }
            assertEquals(1, calls.get())
        } finally {
            pool.shutdownNow()
        }
    }

    @Test fun `a failure reaches every waiting reader and is not kept`() {
        val release = CountDownLatch(1)
        val entered = CountDownLatch(1)
        answer = {
            entered.countDown()
            release.await(5, TimeUnit.SECONDS)
            throw IllegalStateException("down")
        }
        val source = cache()
        val pool = Executors.newFixedThreadPool(4)
        try {
            val first = pool.submit<Any?> { source.ask() }
            entered.await(5, TimeUnit.SECONDS)
            val second = pool.submit<Any?> { source.ask() }
            Thread.sleep(150)
            release.countDown()
            listOf(first, second).forEach {
                assertEquals(
                    IllegalStateException::class.java,
                    assertThrows(java.util.concurrent.ExecutionException::class.java) {
                        it.get(5, TimeUnit.SECONDS)
                    }.cause!!::class.java,
                )
            }
            assertEquals(1, calls.get())
        } finally {
            pool.shutdownNow()
        }
        answer = { listOf(standard(30.0)) }
        assertEquals(30.0, source.ask()!!.single().referenceSeconds)
    }

    @Test fun `eviction drops every version and window of that hotel's process only`() {
        val source = cache()
        source.ask()
        source.ask(version = 4)
        source.ask(process = "Process_B")
        source.ask(hotel = "other")
        calls.set(0)
        source.evict("hotel", "Process_A")
        source.ask()
        source.ask(version = 4)
        assertEquals(2, calls.get())
        source.ask(process = "Process_B")
        source.ask(hotel = "other")
        assertEquals(2, calls.get())
    }

    @Test fun `an answer fetched across an eviction is shared but not kept`() {
        val release = CountDownLatch(1)
        val entered = CountDownLatch(1)
        answer = {
            entered.countDown()
            release.await(5, TimeUnit.SECONDS)
            listOf(standard(30.0))
        }
        val source = cache()
        val pool = Executors.newSingleThreadExecutor()
        try {
            val running = pool.submit<List<ProcessReportStandard>?> { source.ask() }
            entered.await(5, TimeUnit.SECONDS)
            source.evict("hotel", "Process_A") // the owner saved a standard while the old answer was in flight
            release.countDown()
            running.get(5, TimeUnit.SECONDS)
        } finally {
            pool.shutdownNow()
        }
        answer = { listOf(standard(90.0)) }
        assertEquals(90.0, source.ask()!!.single().referenceSeconds)
    }

    @Test fun `the memory is bounded`() {
        val source = cache(max = 2)
        source.ask(process = "A")
        source.ask(process = "B")
        source.ask(process = "C")
        assertEquals(3, calls.get())
        source.ask(process = "C")
        source.ask(process = "B")
        assertEquals(3, calls.get())
        source.ask(process = "A")
        assertEquals(4, calls.get())
    }

    @Test fun `statistics are never remembered`() {
        var reads = 0
        val source =
            CachingProcessReportSource(
                object : ProcessReportSource {
                    override fun read(
                        accommodationId: String,
                        processId: String,
                        processVersion: Int,
                        from: Instant,
                        until: Instant,
                    ): List<ProcessReportRow> {
                        reads++
                        return emptyList()
                    }
                },
                { "UTC" },
                clock,
                Duration.ofMinutes(5),
            )
        source.read("h", "p", 1, start, start)
        source.read("h", "p", 1, start, start)
        assertEquals(2, reads)
    }
}
