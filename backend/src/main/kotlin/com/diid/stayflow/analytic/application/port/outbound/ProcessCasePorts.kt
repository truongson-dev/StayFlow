package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import java.time.Instant

/**
 * Which cases are looked at: the cases of [processIds] with an event in [activeFrom, until). [endElements] are the
 * `processId/elementId` pairs whose completion ends a case, and [endless] the processes that draw none.
 */
data class ProcessCaseScope(
    val accommodationId: String,
    val processIds: Set<String>,
    val endElements: Set<String>,
    val endless: Set<String>,
    val activeFrom: Instant,
    val until: Instant,
    /** A case that ended before this is left out; an open case is listed whatever its age. */
    val endedFrom: Instant,
)

/** A case matches when its id starts with [idPrefix], it passed one of [elementIds] or one of [staffIds] held it. */
data class ProcessCaseSearch(
    val idPrefix: String,
    val elementIds: Set<String>,
    val staffIds: Set<String>,
)

data class ProcessCaseRow(
    val processId: String,
    val caseId: String,
    val status: ProcessCaseStatus,
    val startedAt: Instant,
    val endedAt: Instant?,
    /** The element of the latest recorded event: where the token stands, or stood when the case ended. */
    val lastElementId: String,
    /** The latest explicit assignee the case's events carry; null when it was released or never assigned. */
    val assigneeId: String?,
    val taskId: String?,
    /** `reason` of the `PI_ABORT` that aborted the case, when it named one. */
    val abortReason: String?,
    /** Who last acted on a case nobody was assigned to; it may be a guest, so it is a person only once the directory knows it. */
    val actorId: String? = null,
)

data class ProcessCasePage(
    val total: Long,
    val items: List<ProcessCaseRow>,
)

data class ProcessCaseKey(
    val processId: String,
    val caseId: String,
)

/** One visit of a flow element; [completedAt] is null while it is open or when it was aborted. */
data class ProcessCaseVisit(
    val elementId: String,
    val startedAt: Instant,
    val completedAt: Instant?,
    val assigneeId: String?,
    /** Who acted on a visit nobody was assigned to; it may be a guest, so it is a person only once the directory knows it. */
    val actorId: String? = null,
)

interface ProcessCaseSource {
    /** The page of cases open first (longest running first), then ended ones (latest end first); [ProcessCasePage.total] counts every match. */
    fun page(
        scope: ProcessCaseScope,
        status: ProcessCaseStatus?,
        search: ProcessCaseSearch?,
        page: Int,
        size: Int,
    ): ProcessCasePage

    /** Every element visit of each case in recorded order, in one read. */
    fun visits(
        accommodationId: String,
        cases: Collection<ProcessCaseKey>,
    ): Map<ProcessCaseKey, List<ProcessCaseVisit>>
}
