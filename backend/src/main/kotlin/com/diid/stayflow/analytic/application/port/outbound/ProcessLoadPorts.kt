package com.diid.stayflow.analytic.application.port.outbound

import java.time.Instant

/**
 * Which cases are counted: the cases of [processId] whose first event lies in [from, until). [endElements] are the
 * `processId/elementId` pairs whose completion ends a case, and [standardElements] the steps that have a standard, the
 * only ones whose length is measured. At most [limit] cases are read, the latest starts first.
 */
data class ProcessLoadScope(
    val accommodationId: String,
    val processId: String,
    val endElements: Set<String>,
    val standardElements: Set<String>,
    val from: Instant,
    val until: Instant,
    val limit: Int,
)

/** Wall-clock seconds one step instance took from its first event; a still-open one runs to the end of its case, or to [ProcessLoadScope.until]. */
data class ProcessLoadVisit(
    val elementId: String,
    val seconds: Double,
)

data class ProcessLoadCase(
    val caseId: String,
    val startedAt: Instant,
    val visits: List<ProcessLoadVisit>,
)

fun interface ProcessLoadSource {
    /** The cases that started in the window with the length of each visit of a step that has a standard, in one read. */
    fun cases(scope: ProcessLoadScope): List<ProcessLoadCase>
}
