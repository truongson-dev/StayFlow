package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.port.inbound.OpenProcessCaseUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticCaseSubjects
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.OpenedProcessCaseResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import java.time.Clock
import java.time.temporal.ChronoUnit

/**
 * The case starts when the screen opens it: the process's start event completes at that moment, which is the case's T0.
 * A process whose case follows a business record (a checkout, one case per booking room) registers it, and a screen
 * opening it while that record has a case open takes that case up ([OpenedProcessCaseResult.created] false). The one
 * case it does not take up is the checkout attempt a guest began and never confirmed: the desk opening the room's checkout
 * ends it ([GuestCheckoutAttempts]) and starts a case of its own.
 */
class OpenProcessCaseService(
    private val work: AnalyticUnitOfWork,
    private val identity: AnalyticIdentity,
    private val access: ProcessCaseAccess,
    private val subscription: AnalyticSubscription,
    private val subjects: AnalyticCaseSubjects,
    private val processes: BpmnProcessRepository,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val caseSubjects: ProcessCaseSubjectRepository,
) : OpenProcessCaseUseCase {
    private val guestAttempts = GuestCheckoutAttempts(recorder, caseSubjects)

    override fun execute(command: OpenProcessCaseCommand): OpenedProcessCaseResult =
        boundary.execute {
            val subject = ProcessCaseReference(ProcessCaseReferenceType.parse(command.subjectType), command.subjectId)
            analyticRequire(
                subject.type != ProcessCaseReferenceType.ARRIVAL || subject.id == command.accommodationId,
                AnalyticFailureKind.INVALID_INPUT,
                "An arrival is about the accommodation that opens it",
            )
            val actor = identity.current()
            access.requireOpen(actor, command.accommodationId, command.processId)
            subscription.requireAssigned(command.accommodationId)
            requireSubject(actor, command.accommodationId, subject)
            val follows = access.followsSubject(command.processId, subject.type)
            work.execute {
                if (follows) {
                    caseSubjects.lockOpening(command.processId, subject.id)
                    caseSubjects.findOpen(command.accommodationId, command.processId, subject.id)?.let {
                        if (!unconfirmedGuestAttempt(actor, command, it)) {
                            return@execute OpenedProcessCaseResult(
                                command.processId,
                                it.processVersion,
                                it.caseId,
                                it.openedAt,
                                created = false,
                            )
                        }
                    }
                }
                val version = processes.activeVersion(command.processId)
                analyticRequire(version != null, AnalyticFailureKind.UNAVAILABLE, "Process ${command.processId} is not active")
                val starts = graphs.of(command.processId, version!!).startEvents()
                analyticRequire(
                    starts.size == 1,
                    AnalyticFailureKind.CONFLICT,
                    "Process ${command.processId} must have exactly one start event",
                )
                val caseId = recorder.newId()
                val openedAt = clock.instant().truncatedTo(ChronoUnit.MICROS)
                recorder.record(command.accommodationId, command.processId, version, caseId, openedAt) {
                    listOf(
                        ProcessEventDraft(
                            starts.single().id,
                            recorder.newId(),
                            ProcessLifecycle.COMPLETE,
                            emptyList(),
                            actor.id,
                            subject.attributes(),
                        ),
                    )
                }
                if (follows) {
                    caseSubjects.open(ProcessCaseSubject(command.processId, subject.id, caseId, version, command.accommodationId, openedAt))
                }
                OpenedProcessCaseResult(command.processId, version, caseId, openedAt)
            }
        }

    /** Whether the desk finds the guest's unconfirmed checkout attempt, which it ends instead of taking it up. */
    private fun unconfirmedGuestAttempt(
        actor: AnalyticActor,
        command: OpenProcessCaseCommand,
        open: ProcessCaseSubject,
    ): Boolean =
        actor.type != GUEST &&
            command.processId == CheckoutProcess.ID &&
            guestAttempts.abandon(
                command.accommodationId,
                open.processVersion,
                open.caseId,
                CheckoutCase.REASON_GUEST_UNCONFIRMED,
                null,
                clock.instant(),
            )

    /**
     * A booking, booking room or stay must be one of the accommodation, and a guest opens only a case about their own
     * stay: its booking, its room or itself. Anything else is not found, so a guest learns nothing of other stays.
     */
    private fun requireSubject(
        actor: AnalyticActor,
        accommodationId: String,
        subject: ProcessCaseReference,
    ) {
        val guest = actor.type == GUEST
        if (!guest && !subject.type.booked) return
        analyticRequire(
            subject.type.booked && subjects.exists(accommodationId, subject, if (guest) actor.id else null),
            AnalyticFailureKind.NOT_FOUND,
            "Process case subject not found",
            "ANALYTIC_PROCESS_SUBJECT_NOT_FOUND",
        )
    }

    private companion object {
        const val GUEST = "GUEST"
    }
}
