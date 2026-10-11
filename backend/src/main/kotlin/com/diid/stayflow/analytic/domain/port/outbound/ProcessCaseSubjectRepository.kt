package com.diid.stayflow.analytic.domain.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import java.time.Instant

interface ProcessCaseSubjectRepository {
    /** The case of [processId] still open for [subjectId] in [accommodationId], or null. */
    fun findOpen(
        accommodationId: String,
        processId: String,
        subjectId: String,
    ): ProcessCaseSubject?

    /**
     * Serializes the openers of the case of [processId] for [subjectId] until the transaction ends: the opener that takes
     * it second finds, when it looks after taking it, the case the first one opened, and adopts it. Every opener takes it
     * before it looks for the open case ([findOpen]), so two of them never both find none and both open one.
     */
    fun lockOpening(
        processId: String,
        subjectId: String,
    )

    /** Records the case now open for its subject; a second open case for the same subject is refused by the store. */
    fun open(subject: ProcessCaseSubject)

    /** The case reached its end or was aborted; its subject may open a new one. */
    fun close(
        processId: String,
        caseId: String,
        at: Instant,
    )
}
