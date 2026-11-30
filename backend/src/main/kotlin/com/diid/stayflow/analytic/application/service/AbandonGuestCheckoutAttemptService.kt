package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.AbandonGuestCheckoutAttemptCommand
import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestCheckoutAttemptUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.AbandonedGuestCheckoutAttemptResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import java.time.Clock

/**
 * The guest dismissed the checkout confirmation without confirming. Only the guest who began the case may say so, from a
 * valid stay, as for any step of the guest's lane; the attempt then ends as [GuestCheckoutAttempts] says. Asking again,
 * or for a case that is no longer an unconfirmed attempt, records nothing and is no error: the desk may have taken the
 * attempt's room over, and a report that waited in the screen's queue arrives late.
 */
class AbandonGuestCheckoutAttemptService(
    private val work: AnalyticUnitOfWork,
    private val identity: AnalyticIdentity,
    private val access: ProcessCaseAccess,
    private val subscription: AnalyticSubscription,
    private val events: ProcessEventRepository,
    private val graphs: ProcessGraphs,
    recorder: ProcessEventRecorder,
    subjects: ProcessCaseSubjectRepository,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
) : AbandonGuestCheckoutAttemptUseCase {
    private val attempts = GuestCheckoutAttempts(recorder, subjects)

    override fun execute(command: AbandonGuestCheckoutAttemptCommand): AbandonedGuestCheckoutAttemptResult =
        boundary.execute {
            analyticRequire(
                command.processId == CheckoutProcess.ID,
                AnalyticFailureKind.INVALID_INPUT,
                "Only a checkout attempt can be abandoned",
            )
            analyticRequire(
                command.reason == CheckoutCase.REASON_GUEST_CANCELLED,
                AnalyticFailureKind.INVALID_INPUT,
                "A guest's screen abandons an attempt for the reason ${CheckoutCase.REASON_GUEST_CANCELLED}",
            )
            analyticRequire(
                command.clientElapsedMs == null || command.clientElapsedMs >= 0,
                AnalyticFailureKind.INVALID_INPUT,
                "Client elapsed time cannot be negative",
            )
            val actor = identity.current()
            val history = events.caseEvents(command.processId, command.caseId)
            val opening = history.firstOrNull()
            analyticRequire(
                opening != null && opening.accommodationId == command.accommodationId,
                AnalyticFailureKind.NOT_FOUND,
                "Process case not found",
                "ANALYTIC_PROCESS_CASE_NOT_FOUND",
            )
            val graph = graphs.of(command.processId, opening!!.processVersion)
            access.requireStep(
                actor,
                command.accommodationId,
                command.processId,
                opening.processVersion,
                graph.node(CheckoutProcess.GUEST_REQUEST_PWA)?.lane,
                opening.actorId,
            )
            subscription.requireAssigned(command.accommodationId)
            val at = clientStepTime(history, command.clientElapsedMs, clock.instant())
            val abandoned =
                work.execute {
                    attempts.abandon(command.accommodationId, opening.processVersion, command.caseId, command.reason, actor.id, at)
                }
            AbandonedGuestCheckoutAttemptResult(command.processId, command.caseId, abandoned)
        }
}
