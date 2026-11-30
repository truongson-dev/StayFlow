package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.ApplyProcessStepsCommand
import com.diid.stayflow.analytic.application.command.ProcessStepInput
import com.diid.stayflow.analytic.application.command.RecordCheckInProcessCommand
import com.diid.stayflow.analytic.application.port.inbound.ApplyProcessStepsUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckInProcessUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.model.CheckInCase
import com.diid.stayflow.analytic.domain.model.CheckInDeclaration
import com.diid.stayflow.analytic.domain.model.CheckInFacts
import com.diid.stayflow.analytic.domain.model.CheckInProcess
import com.diid.stayflow.analytic.domain.model.CheckedInRoom
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/**
 * The calling context has already committed to the check-in; this records it in the process. With the case the
 * receptionist's screen walked ([RecordCheckInProcessCommand.processCaseId]) the commit takes that case's next steps,
 * which must be a case about this booking or booking room, about a declaration code one of its guests came with, or an
 * arrival no commit has bound yet, which this commit binds. Without one it records the path as one new case, drawn with
 * version 1's flows ([CheckInProcess.WHOLE_CASE_VERSION]), whichever version is active for the cases screens open, so
 * the check-in stays recorded as it always was.
 *
 * The check-in is a fact of the business and the process only observes it: a case that cannot take it is
 * [ProcessFactOutcome.Refused], recording nothing, and never fails the check-in.
 */
class RecordCheckInProcessService(
    private val work: AnalyticUnitOfWork,
    private val processes: BpmnProcessRepository,
    private val steps: ApplyProcessStepsUseCase,
    private val recorder: ProcessEventRecorder,
) : RecordCheckInProcessUseCase {
    override fun execute(command: RecordCheckInProcessCommand): ProcessFactOutcome =
        work.execute {
            val caseId = command.processCaseId ?: recorder.newId()
            try {
                record(command, caseId)
            } catch (refusal: AnalyticFailure) {
                // Caught here, inside the transaction: an exception through the unit of work would doom the check-in's own.
                ProcessFactOutcome.Refused(caseId, refusal.code, refusal.message ?: refusal.code)
            }
        }

    private fun record(
        command: RecordCheckInProcessCommand,
        caseId: String,
    ): ProcessFactOutcome {
        processes.activeVersion(CheckInProcess.ID) ?: return ProcessFactOutcome.Accepted
        val facts = facts(command)
        if (command.processCaseId != null) {
            return steps.execute(
                ApplyProcessStepsCommand(
                    command.accommodationId,
                    CheckInProcess.ID,
                    caseId,
                    subjects(command),
                    command.staffId,
                    command.checkedInAt,
                    CheckInCase
                        .commitSteps(
                            facts,
                        ).map { ProcessStepInput(it.elementId, it.lifecycle.name, it.next, it.attributes, it.via) },
                ),
            )
        }
        val refusal =
            recorder.tryRecord(command.accommodationId, CheckInProcess.ID, CheckInProcess.WHOLE_CASE_VERSION, caseId, command.checkedInAt) {
                CheckInCase.record(facts, recorder::newId)
            }
        return refusal?.let { ProcessFactOutcome.Refused(caseId, it.code, it.message ?: it.code) } ?: ProcessFactOutcome.Accepted
    }

    /** What the commit is about: its bookings and rooms and the declarations its guests came from. */
    private fun subjects(command: RecordCheckInProcessCommand): List<ProcessCaseReference> {
        val bookings = (listOf(command.bookingId) + command.alongside.map { it.bookingId }).filterNotNull().distinct()
        val rooms = listOf(command.bookingRoomId) + command.alongside.map { it.bookingRoomId }
        return bookings.map { ProcessCaseReference(ProcessCaseReferenceType.BOOKING, it) } +
            rooms.map { ProcessCaseReference(ProcessCaseReferenceType.BOOKING_ROOM, it) } +
            command.checkinGroupIds.map { ProcessCaseReference(ProcessCaseReferenceType.CHECKIN_GROUP, it) }
    }

    private fun facts(command: RecordCheckInProcessCommand) =
        CheckInFacts(
            command.bookingId,
            command.bookingRoomId,
            command.roomId,
            command.reservationId,
            command.source,
            command.staffId,
            command.checkedInAt,
            command.declarations.map { CheckInDeclaration(it.declaredAt, it.deskOpenedAt, it.correctedAt, it.members) },
            command.preArrival,
            command.assignedAtCheckIn,
            command.adults,
            command.children,
            command.earlyCheckInSurcharge,
            command.credentialExpiresAt,
            command.checkinGroupIds,
            command.alongside.map {
                CheckedInRoom(it.bookingId, it.bookingRoomId, it.reservationId, it.earlyCheckInSurcharge, it.credentialExpiresAt)
            },
        )
}
