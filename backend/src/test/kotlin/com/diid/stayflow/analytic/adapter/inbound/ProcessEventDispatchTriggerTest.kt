package com.diid.stayflow.analytic.adapter.inbound

import com.diid.stayflow.analytic.adapter.inbound.scheduling.ProcessEventDispatchTrigger
import com.diid.stayflow.analytic.application.port.inbound.DispatchProcessEventsUseCase
import com.diid.stayflow.analytic.application.result.DispatchProcessEventsResult
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler
import java.time.Clock
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

class ProcessEventDispatchTriggerTest {
    private val clock = Clock.systemUTC()
    private val scheduler =
        ThreadPoolTaskScheduler().apply {
            poolSize = 1
            initialize()
        }
    private val runs = LinkedBlockingQueue<Long>()

    @AfterEach fun stop() = scheduler.shutdown()

    private fun trigger(
        results: (Int) -> DispatchProcessEventsResult,
        gate: CountDownLatch? = null,
    ): ProcessEventDispatchTrigger {
        var count = 0
        return ProcessEventDispatchTrigger(
            DispatchProcessEventsUseCase {
                val run = ++count
                runs += System.nanoTime()
                gate?.await(5, TimeUnit.SECONDS)
                results(run)
            },
            scheduler,
            clock,
            Duration.ofMillis(300),
        )
    }

    private fun nextRun(ms: Long = 3000) = runs.poll(ms, TimeUnit.MILLISECONDS)

    @Test fun `wakes during a run coalesce into exactly one rerun`() {
        val gate = CountDownLatch(1)
        val trigger = trigger({ DispatchProcessEventsResult(null, false) }, gate)
        trigger.wake()
        assertNotNull(nextRun())
        repeat(5) { trigger.wake() }
        gate.countDown()
        assertNotNull(nextRun())
        assertNull(nextRun(300))
    }

    @Test fun `next attempt schedules a single timed run without polling`() {
        val trigger = trigger({ run -> DispatchProcessEventsResult(if (run == 1) clock.instant().plusMillis(400) else null, false) })
        trigger.wake()
        val first = nextRun()!!
        val second = nextRun()!!
        assertTrue(Duration.ofNanos(second - first) >= Duration.ofMillis(350))
        assertNull(nextRun(600))
    }

    @Test fun `unreachable diflow ignores wakes until its retry time`() {
        val trigger =
            trigger({ run ->
                if (run ==
                    1
                ) {
                    DispatchProcessEventsResult(clock.instant().plusMillis(500), true)
                } else {
                    DispatchProcessEventsResult(null, false)
                }
            })
        trigger.wake()
        val first = nextRun()!!
        Thread.sleep(50)
        repeat(3) { trigger.wake() }
        val retry = nextRun()!!
        assertTrue(Duration.ofNanos(retry - first) >= Duration.ofMillis(450))
        assertNull(nextRun(300))
        trigger.wake()
        assertNotNull(nextRun())
    }

    @Test fun `dispatch failure retries after the failure delay`() {
        val trigger = trigger({ run -> if (run == 1) error("database down") else DispatchProcessEventsResult(null, false) })
        trigger.wake()
        val first = nextRun()!!
        trigger.wake()
        val retry = nextRun()!!
        assertTrue(Duration.ofNanos(retry - first) >= Duration.ofMillis(250))
    }
}
