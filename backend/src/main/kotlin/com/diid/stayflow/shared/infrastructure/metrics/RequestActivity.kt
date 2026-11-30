package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/** Who made an authenticated request. [key] and [accommodationId] stay inside this process; only [role] ever reaches a tag. */
data class ActivityActor(
    val key: String,
    val role: String,
    val accommodationId: String?,
)

/**
 * What the authenticated traffic says about usage: who is online, which hotels are active and how busy each one is.
 * Everything is in memory and per instance (a restart or the other color starts from zero), bounded in size, and carries
 * no personal data in any tag: principals are counted by role, and hotels by their own id.
 *
 * - `stayflow_users_online{role}`: distinct principals with a request in the last [ONLINE_WINDOW], or a request still open
 *   (a long-lived SSE stream), so a connected but silent staff phone counts as online.
 * - `stayflow_accommodations_active`: distinct hotels with an authenticated request in the last [ACCOMMODATION_WINDOW].
 * - `stayflow_accommodation_requests_total{accommodation_id}` and `stayflow_accommodation_info{accommodation_id,name} 1`.
 *
 * [accommodationName] resolves a hotel's display name once, the first time the hotel is seen; it may return null or
 * throw, and is asked again later.
 */
class RequestActivity(
    private val registry: MeterRegistry,
    private val clock: Clock,
    private val accommodationName: (String) -> String?,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    private class Seen(
        @Volatile var at: Long,
        @Volatile var role: String,
    ) {
        val open = AtomicInteger()
    }

    private val principals = ConcurrentHashMap<String, Seen>()
    private val accommodations = ConcurrentHashMap<String, AtomicLong>()
    private val requestCounters = ConcurrentHashMap<String, Counter>()
    private val infoDueAt = ConcurrentHashMap<String, AtomicLong>()
    private val roles = ConcurrentHashMap.newKeySet<String>()

    init {
        Gauge
            .builder(MetricNames.ACCOMMODATIONS_ACTIVE, this) { it.activeAccommodations().toDouble() }
            .description("Hotels with a staff or guest request in the last 15 minutes; Owner, Agency and Admin calls belong to no hotel")
            .register(registry)
        FIXED_ROLES.forEach(::exposeRole)
    }

    /** Notes one authenticated request. Never throws. */
    fun record(actor: ActivityActor) {
        try {
            val now = clock.millis()
            touchPrincipal(actor, now)
            actor.accommodationId?.let { touchAccommodation(it, now) }
        } catch (failure: RuntimeException) {
            logger.debug("Request activity was not recorded", failure)
        }
    }

    /**
     * Marks the principal as connected until the returned action runs, for a request that outlives its filter (an SSE
     * stream). The action may be called more than once; only the first call counts.
     */
    fun hold(actor: ActivityActor): () -> Unit {
        val seen = principals[actor.key] ?: return {}
        seen.open.incrementAndGet()
        val released = AtomicBoolean(false)
        return {
            if (released.compareAndSet(false, true)) seen.open.updateAndGet { maxOf(0, it - 1) }
        }
    }

    fun online(role: String): Int {
        val now = clock.millis()
        return principals.values.count { it.role == role && (it.open.get() > 0 || now - it.at < ONLINE_WINDOW.toMillis()) }
    }

    fun activeAccommodations(): Int {
        val now = clock.millis()
        return accommodations.values.count { now - it.get() < ACCOMMODATION_WINDOW.toMillis() }
    }

    private fun touchPrincipal(
        actor: ActivityActor,
        now: Long,
    ) {
        val role = if (exposeRole(actor.role)) actor.role else FALLBACK_STAFF_ROLE
        val existing = principals[actor.key]
        if (existing != null) {
            existing.at = now
            existing.role = role
            return
        }
        if (principals.size >= MAX_PRINCIPALS) {
            principals.entries.removeIf { it.value.open.get() == 0 && now - it.value.at >= ONLINE_WINDOW.toMillis() }
            if (principals.size >= MAX_PRINCIPALS) return
        }
        principals.putIfAbsent(actor.key, Seen(now, role))?.let {
            it.at = now
            it.role = role
        }
    }

    private fun touchAccommodation(
        id: String,
        now: Long,
    ) {
        accommodations.computeIfAbsent(id) { AtomicLong() }.set(now)
        requestCounters
            .computeIfAbsent(id) {
                Counter
                    .builder(MetricNames.ACCOMMODATION_REQUESTS)
                    .description(
                        "Authenticated hotel staff and guest requests of one hotel; Owner, Agency and Admin calls are not counted here",
                    ).tag("accommodation_id", id)
                    .register(registry)
            }.increment()
        publishName(id, now)
    }

    /**
     * Looks the hotel's name up and publishes its info gauge. Concurrent first requests of one hotel race on a
     * compare-and-set of the next allowed attempt: exactly one wins and queries, the others return at once. A failed
     * lookup leaves the attempt pushed back by [NAME_RETRY]; a published name closes the gate for good.
     */
    private fun publishName(
        id: String,
        now: Long,
    ) {
        val gate = infoDueAt.computeIfAbsent(id) { AtomicLong() }
        val due = gate.get()
        if (now < due || !gate.compareAndSet(due, now + NAME_RETRY.toMillis())) return
        val name =
            try {
                accommodationName(id)
            } catch (failure: RuntimeException) {
                logger.debug("An accommodation name could not be read for the info metric", failure)
                null
            } ?: return
        Gauge
            .builder(MetricNames.ACCOMMODATION_INFO) { 1.0 }
            .description("The display name of a hotel, to join the per-hotel series on")
            .tag("accommodation_id", id)
            .tag("name", name)
            .strongReference(true)
            .register(registry)
        gate.set(Long.MAX_VALUE)
    }

    /** Registers the gauge of [role] once; false when too many different roles were seen (a defensive bound). */
    private fun exposeRole(role: String): Boolean {
        if (role in roles) return true
        if (roles.size >= MAX_ROLES) return false
        if (roles.add(role)) {
            Gauge
                .builder(MetricNames.USERS_ONLINE, this) { it.online(role).toDouble() }
                .description("Distinct authenticated principals of a role with a request or an open stream in the last 5 minutes")
                .tag("role", role)
                .register(registry)
        }
        return true
    }

    companion object {
        val ONLINE_WINDOW: Duration = Duration.ofMinutes(5)
        val ACCOMMODATION_WINDOW: Duration = Duration.ofMinutes(15)
        private val NAME_RETRY: Duration = Duration.ofSeconds(60)
        private const val MAX_PRINCIPALS = 50_000
        private const val MAX_ROLES = 32
        private const val FALLBACK_STAFF_ROLE = "staff"
        private val FIXED_ROLES = listOf("owner", "agency", "admin", "guest", FALLBACK_STAFF_ROLE)
    }
}
