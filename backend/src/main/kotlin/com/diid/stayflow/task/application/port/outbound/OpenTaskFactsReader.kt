package com.diid.stayflow.task.application.port.outbound

import com.diid.stayflow.task.application.result.OpenTaskFactResult
import java.time.Instant

/** Read-only projection of open tasks, always filtered by accommodation. */
interface OpenTaskFactsReader {
    fun countOpenByCategory(accommodationId: String): Map<String, Long>

    fun countStale(
        accommodationId: String,
        categories: Set<String>,
        createdBefore: Instant,
        openAt: Instant?,
    ): Long

    /** Open now, or with [openAt] open at that instant: not closed by a closing activity at or before it. */
    fun oldestOpen(
        accommodationId: String,
        categories: Set<String>,
        createdBefore: Instant,
        limit: Int,
        openAt: Instant?,
    ): List<OpenTaskFactResult>
}
