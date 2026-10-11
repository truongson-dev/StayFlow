package com.diid.stayflow.task.application.result

import java.time.Instant

/** [openByCategory] maps a category code to its open task count; categories without one are absent. */
data class OpenTaskFactsResult(
    val openByCategory: Map<String, Long>,
    val stale: List<OpenTaskFactResult>,
    val staleTotal: Long = stale.size.toLong(),
)

data class OpenTaskFactResult(
    val taskId: String,
    val category: String,
    val status: String,
    val roomId: String?,
    val createdAt: Instant,
)
