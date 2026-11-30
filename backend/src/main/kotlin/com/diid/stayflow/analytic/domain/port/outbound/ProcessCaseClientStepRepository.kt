package com.diid.stayflow.analytic.domain.port.outbound

import java.time.Instant

interface ProcessCaseClientStepRepository {
    /**
     * Keeps that [clientSeq] was applied to the case for [actorId], and tells whether it is the first time. Every screen
     * numbers its own steps, so two people on one case (the guest who asked to leave, the desk who answers) number
     * theirs apart. Called while the case is locked, so two sends of the same step never both apply.
     */
    fun claim(
        processId: String,
        caseId: String,
        actorId: String,
        clientSeq: Long,
        appliedAt: Instant,
    ): Boolean
}
