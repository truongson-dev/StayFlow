package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import java.time.Instant

/**
 * The business record a process case follows, e.g. the departing booking room of a checkout case (BPMN-04): a later fact
 * about that record finds its case here. A subject holds at most one open case per process.
 */
data class ProcessCaseSubject(
    val processId: String,
    val subjectId: String,
    val caseId: String,
    val processVersion: Int,
    val accommodationId: String,
    val openedAt: Instant,
) {
    init {
        analyticRequire(
            listOf(processId, subjectId, caseId, accommodationId).all { it.isNotBlank() } && processVersion > 0,
            AnalyticFailureKind.INVALID_INPUT,
            "Invalid process case subject",
        )
    }
}
