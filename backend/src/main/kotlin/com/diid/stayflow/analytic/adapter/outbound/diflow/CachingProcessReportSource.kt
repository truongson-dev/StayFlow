package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardsEviction
import com.diid.stayflow.analytic.application.result.ProcessReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportSnapshot
import com.diid.stayflow.analytic.application.result.ProcessReportStandard
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionException

/**
 * Remembers DiFlow's time standards for a short while so that readers asking again and again do not load DiFlow.
 * Only a successful answer is kept (an unavailable source answers null and is never remembered, nor served stale),
 * concurrent readers of one key share a single DiFlow call, and a hand-set standard evicts its process at once.
 * Statistics (`read`, `snapshot`) are never cached. A ttl of zero or less disables the memory.
 */
class CachingProcessReportSource(
    private val delegate: ProcessReportSource,
    private val timeZones: AnalyticAccommodationTimeZone,
    private val clock: Clock,
    private val ttl: Duration,
    private val maxEntries: Int = DEFAULT_MAX_ENTRIES,
) : ProcessReportSource,
    ProcessStandardsEviction {
    private data class Key(
        val accommodationId: String,
        val processId: String,
        val processVersion: Int,
        val from: LocalDate,
        val until: LocalDate,
    )

    private class Entry(
        val standards: List<ProcessReportStandard>,
        val expiresAt: Instant,
    )

    private val lock = Any()
    private val entries =
        object : LinkedHashMap<Key, Entry>(16, 0.75f, true) {
            override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Key, Entry>) = size > maxEntries
        }
    private val inflight = HashMap<Key, CompletableFuture<List<ProcessReportStandard>?>>()
    private var epoch = 0L

    init {
        require(maxEntries > 0)
    }

    override fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): List<ProcessReportRow> = delegate.read(accommodationId, processId, processVersion, from, until)

    override fun snapshot(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): ProcessReportSnapshot? = delegate.snapshot(accommodationId, processId, processVersion, from, until)

    override fun standards(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): List<ProcessReportStandard>? {
        if (ttl.isZero || ttl.isNegative) return delegate.standards(accommodationId, processId, processVersion, from, until)
        // DiFlow is asked by hotel-local day, so the day, not the instant, is what the answer depends on.
        val zone =
            timeZones.timeZone(accommodationId)?.let(ZoneId::of)
                ?: return delegate.standards(accommodationId, processId, processVersion, from, until)
        val key = Key(accommodationId, processId, processVersion, from.atZone(zone).toLocalDate(), until.atZone(zone).toLocalDate())
        val future = CompletableFuture<List<ProcessReportStandard>?>()
        var running: CompletableFuture<List<ProcessReportStandard>?>? = null
        var startedAt = 0L
        synchronized(lock) {
            val now = clock.instant()
            entries[key]?.let { if (now.isBefore(it.expiresAt)) return it.standards else entries.remove(key) }
            running = inflight[key]
            if (running == null) {
                inflight[key] = future
                startedAt = epoch
            }
        }
        running?.let { return await(it) }
        return try {
            val standards = delegate.standards(accommodationId, processId, processVersion, from, until)
            synchronized(lock) {
                inflight.remove(key, future)
                // An eviction during the call means the answer may predate the save: share it, but do not keep it.
                if (standards != null && startedAt == epoch) entries[key] = Entry(standards, clock.instant().plus(ttl))
            }
            future.complete(standards)
            standards
        } catch (failure: Throwable) {
            synchronized(lock) { inflight.remove(key, future) }
            future.completeExceptionally(failure)
            throw failure
        }
    }

    override fun evict(
        accommodationId: String,
        processId: String,
    ) {
        synchronized(lock) {
            epoch++
            entries.keys.removeIf { it.accommodationId == accommodationId && it.processId == processId }
            inflight.keys.removeIf { it.accommodationId == accommodationId && it.processId == processId }
        }
    }

    private fun await(running: CompletableFuture<List<ProcessReportStandard>?>): List<ProcessReportStandard>? =
        try {
            running.join()
        } catch (failure: CompletionException) {
            throw failure.cause ?: failure
        }

    companion object {
        const val DEFAULT_MAX_ENTRIES = 256
    }
}
