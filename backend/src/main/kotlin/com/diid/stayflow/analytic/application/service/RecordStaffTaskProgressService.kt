package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.RecordStaffTaskProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordStaffTaskProgressUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.StaffTaskCase
import com.diid.stayflow.analytic.domain.model.StaffTaskProcess
import com.diid.stayflow.analytic.domain.model.StaffTaskStep

class RecordStaffTaskProgressService(
    private val work: AnalyticUnitOfWork,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
) : RecordStaffTaskProgressUseCase {
    override fun execute(command: RecordStaffTaskProgressCommand) =
        boundary.execute {
            work.execute {
                // A new case opens at the current definition; a recorded one keeps the version it began with.
                val version = recorder.versionOf(StaffTaskProcess.ID, command.caseId) ?: StaffTaskProcess.VERSION
                recorder.record(
                    command.accommodationId,
                    StaffTaskProcess.ID,
                    version,
                    command.caseId,
                    command.occurredAt,
                ) { history ->
                    analyticRequire(
                        history.all { it.accommodationId == command.accommodationId && it.processVersion == version },
                        AnalyticFailureKind.CONFLICT,
                        "Staff task case belongs to another accommodation or version",
                    )
                    StaffTaskCase.advance(
                        history,
                        StaffTaskStep.parse(command.step),
                        command.taskId,
                        command.actorId,
                        command.staffId,
                        command.previousStaffId,
                        command.origin,
                        recorder::newId,
                    )
                }
            }
        }
}
