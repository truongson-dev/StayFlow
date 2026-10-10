package com.diid.stayflow.analytic.adapter.inbound.scheduling

import com.diid.stayflow.analytic.application.port.inbound.DispatchProcessEventsUseCase
import com.diid.stayflow.analytic.application.result.DispatchProcessEventsResult
import org.slf4j.LoggerFactory
import org.springframework.scheduling.TaskScheduler
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ScheduledFuture

/**
 * Runs dispatch on demand instead of polling: when new events are committed, and once at the earliest
 * next attempt returned by the previous run. Requests arriving during a run coalesce into one rerun.
 */
class ProcessEventDispatchTrigger(
    private val dispatch: DispatchProcessEventsUseCase,
    private val scheduler: TaskScheduler,
    private val clock: Clock,
    private val failureDelay: Duration = Duration.ofSeconds(10),
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private var running = false
    private var rerun = false
    private var pausedUntil: Instant? = null
    private var timer: ScheduledFuture<*>? = null

    /** New events or a (re)connected listener; ignored while DiFlow is known to be unreachable. */
    @Synchronized fun wake() {
        val paused = pausedUntil
        if (paused != null && clock.instant() < paused) return
        request()
    }

    @Synchronized private fun due() = request()

    private fun request() {
        if (running) {
            rerun = true
            return
        }
        running = true
        scheduler.schedule(::run, clock.instant())
    }

    private fun run() {
        val result =
            try {
                dispatch.execute()
            } catch (failure: Exception) {
                log.warn("DiFlow dispatch will retry: {}", failure.javaClass.simpleName)
                DispatchProcessEventsResult(clock.instant().plus(failureDelay), true)
            }
        synchronized(this) {
            timer?.cancel(false)
            timer = null
            pausedUntil = if (result.paused) result.nextAttemptAt else null
            if (rerun && !result.paused) {
                rerun = false
                scheduler.schedule(::run, clock.instant())
                return
            }
            rerun = false
            running = false
            result.nextAttemptAt?.let { at -> timer = scheduler.schedule(::due, at) }
        }
    }
}
