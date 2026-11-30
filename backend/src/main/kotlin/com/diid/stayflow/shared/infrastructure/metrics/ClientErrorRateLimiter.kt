package com.diid.stayflow.shared.infrastructure.metrics

import java.time.Clock
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * In-memory limiter for the client-error telemetry endpoint. The endpoint is public so that a crashed app can still
 * report, which makes it the one place a script could inflate counters; the limit stops that without storing anything.
 * The caller names the budget in [retryAfterSeconds]: a signed-in caller is limited on its own principal, an anonymous
 * one on its address, so a hotel's Wi-Fi (one address, many staff) never uses up a budget shared with strangers.
 *
 * All budgets share one fixed window: when it ends the table is cleared, which is the whole eviction (constant work per
 * call, one bulk clear per window). The table is bounded by [maxKeys]; when it is full, only a key already in it is
 * served, so a flood from very many addresses is refused instead of growing memory. Counters are per instance.
 */
class ClientErrorRateLimiter(
    private val clock: Clock,
    private val windowSeconds: Long,
    private val limit: Int,
    private val maxKeys: Int = MAX_KEYS,
) {
    private val windowMillis = windowSeconds * 1000
    private val windowStart = AtomicLong(clock.millis())
    private val counts = ConcurrentHashMap<String, AtomicInteger>()

    /** Null when [key] may report now, else the seconds to wait before it may. */
    fun retryAfterSeconds(key: String): Long? {
        val now = clock.millis()
        val start = windowStart.get()
        if (now - start >= windowMillis && windowStart.compareAndSet(start, now)) counts.clear()
        val wait = maxOf(1L, (windowStart.get() + windowMillis - now + 999) / 1000)
        if (counts.size >= maxKeys && !counts.containsKey(key)) return wait
        return if (counts.computeIfAbsent(key) { AtomicInteger() }.incrementAndGet() > limit) wait else null
    }

    private companion object {
        const val MAX_KEYS = 10_000
    }
}
