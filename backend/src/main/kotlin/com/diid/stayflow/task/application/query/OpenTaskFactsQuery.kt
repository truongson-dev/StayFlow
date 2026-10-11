package com.diid.stayflow.task.application.query

import java.time.Instant

/**
 * [staleCategories] are task category codes; at most [limit] (1..200) stale tasks, oldest first. With [openAt] the stale
 * tasks are those still open at that past instant (R6-web-05), else those open now.
 */
data class OpenTaskFactsQuery(
    val accommodationId: String,
    val staleCategories: Set<String>,
    val staleBefore: Instant,
    val limit: Int,
    val openAt: Instant? = null,
)
