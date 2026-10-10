package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.application.result.CompletedProcessWork
import java.time.Instant

data class ProcessStaffFact(
    val id: String,
    val name: String,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val roleCodes: List<String>,
)

fun interface ProcessStaffDirectory {
    fun read(
        accommodationId: String,
        at: Instant,
    ): List<ProcessStaffFact>
}

data class StaffCompletionWindow(
    val staffId: String,
    val from: Instant,
)

data class ProcessWorkCandidate(
    val staffId: String,
    val work: CompletedProcessWork,
    val occurredAt: Instant,
)

data class ProcessTaskOutcome(
    val completedAt: Instant?,
    val completedByStaffId: String?,
)

fun interface ProcessTaskOutcomeReader {
    fun read(
        accommodationId: String,
        taskIds: Set<String>,
    ): Map<String, ProcessTaskOutcome>
}

fun interface ProcessWorkforceSource {
    fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        windows: List<StaffCompletionWindow>,
        until: Instant,
    ): List<ProcessWorkCandidate>
}
