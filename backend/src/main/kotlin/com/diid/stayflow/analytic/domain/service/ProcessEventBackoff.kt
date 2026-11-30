package com.diid.stayflow.analytic.domain.service

import java.time.Duration

/** Retry delay after the n-th attempt: min(base x 2^(n-1), cap). Unsent events are retried forever. */
class ProcessEventBackoff(
    private val base: Duration = Duration.ofSeconds(10),
    private val cap: Duration = Duration.ofMinutes(5),
) {
    init {
        require(!base.isNegative && !base.isZero && cap >= base) { "Backoff base must be positive and not above cap" }
    }

    fun delayAfter(attempt: Int): Duration {
        require(attempt >= 1) { "Attempt must be positive" }
        var delay = base
        repeat(attempt - 1) {
            if (delay >= cap) return cap
            delay = delay.multipliedBy(2)
        }
        return if (delay > cap) cap else delay
    }
}
