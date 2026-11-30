package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadProcessWorkforceUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffFact
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcomeReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkforceSource
import com.diid.stayflow.analytic.application.port.outbound.StaffCompletionWindow
import com.diid.stayflow.analytic.application.result.ProcessStaffWorkload
import com.diid.stayflow.analytic.application.result.ProcessWorkforceResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.time.Clock
import java.time.temporal.ChronoUnit

class ReadProcessWorkforceService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val directory: ProcessStaffDirectory,
    private val source: ProcessWorkforceSource,
    private val taskOutcomes: ProcessTaskOutcomeReader,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
) : ReadProcessWorkforceUseCase {
    override fun read(
        accommodationId: String,
        processId: String,
        page: Int,
        size: Int,
        onDuty: Boolean?,
    ): ProcessWorkforceResult =
        boundary.execute {
            authorization.require(identity.current(), accommodationId, ProcessMapAccess.PERMISSION)
            analyticRequire(page in 0..100000 && size in 1..50, AnalyticFailureKind.INVALID_INPUT, "Invalid pagination")
            val version = processes.activeVersion(processId)
            analyticRequire(version != null, AnalyticFailureKind.NOT_FOUND, "Process is not active", "ANALYTIC_PROCESS_INACTIVE")
            val now = clock.instant()
            val people =
                directory
                    .read(accommodationId, now)
                    .filter { onDuty == null || it.onDuty == onDuty }
                    .sortedWith(compareByDescending<ProcessStaffFact> { it.onDuty }.thenBy { it.name.lowercase() }.thenBy { it.id })
                    .drop(page * size)
                    .take(size + 1)
            val visible = people.take(size)
            val windows =
                visible.map {
                    StaffCompletionWindow(it.id, it.shiftStartedAt ?: now.minus(24, ChronoUnit.HOURS))
                }
            val candidates = source.read(accommodationId, processId, version!!, windows, now)
            val candidateTaskIds = candidates.map { it.work.taskId }.toSet()
            val outcomes =
                candidateTaskIds
                    .chunked(100)
                    .flatMap { taskIds ->
                        taskOutcomes.read(accommodationId, taskIds.toSet()).entries
                    }.associate { it.toPair() }
            ProcessWorkforceResult(
                visible.map { person ->
                    val window = windows.first { it.staffId == person.id }
                    val completed =
                        candidates
                            .asSequence()
                            .filter { it.staffId == person.id }
                            .mapNotNull { candidate ->
                                val outcome = outcomes[candidate.work.taskId] ?: return@mapNotNull null
                                val completedAt = outcome.completedAt ?: return@mapNotNull null
                                if (outcome.completedByStaffId != person.id || completedAt < window.from || completedAt >= now) {
                                    return@mapNotNull null
                                }
                                candidate.work.copy(completedAt = completedAt)
                            }.distinctBy { it.taskId }
                            .sortedByDescending { it.completedAt }
                            .toList()
                    ProcessStaffWorkload(
                        person.id,
                        person.name,
                        person.onDuty,
                        person.shiftStartedAt,
                        person.shiftEndsAt,
                        window.from,
                        completed.size.toLong(),
                        completed.take(10),
                        person.roleCodes,
                    )
                },
                page,
                size,
                people.size > size,
                now,
            )
        }
}
