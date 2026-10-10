package com.diid.stayflow.shared.infrastructure.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class MetricsSnapshotSchedulerTest {
    private class Source(
        var fail: Boolean = false,
    ) : MetricsSnapshotSource {
        var refreshes = 0

        override fun refresh() {
            refreshes++
            if (fail) throw IllegalStateException("database down")
        }
    }

    @Test fun `every source is refreshed on each run`() {
        val first = Source()
        val second = Source()
        val scheduler = MetricsSnapshotScheduler(listOf(first, second))
        scheduler.run()
        scheduler.run()
        assertEquals(2, first.refreshes)
        assertEquals(2, second.refreshes)
    }

    @Test fun `one source failing neither stops the others nor the next run`() {
        val broken = Source(fail = true)
        val healthy = Source()
        val scheduler = MetricsSnapshotScheduler(listOf(broken, healthy))
        scheduler.run()
        scheduler.run()
        assertEquals(2, broken.refreshes)
        assertEquals(2, healthy.refreshes)
        broken.fail = false
        scheduler.run()
        assertEquals(3, broken.refreshes)
    }

    @Test fun `with no source there is nothing to do`() {
        MetricsSnapshotScheduler(emptyList()).run()
    }
}
