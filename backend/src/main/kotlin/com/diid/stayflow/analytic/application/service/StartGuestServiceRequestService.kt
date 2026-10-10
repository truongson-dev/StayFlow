package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.StartGuestServiceRequestCommand
import com.diid.stayflow.analytic.application.port.inbound.StartGuestServiceRequestUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.GuestServiceRequestCaseResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.WalkedGuestServiceRequestCase
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.time.Clock
import java.time.temporal.ChronoUnit

/**
 * A guest's first interaction with the request: its form is shown. A case of a version whose steps are walked
 * ([GuestServiceRequestProcess.WALKED_FROM_VERSION]) has the guest begin the request at that moment; a case of version 1
 * is drawn with its entry steps in one go, as it always was.
 */
class StartGuestServiceRequestService(
    private val work: AnalyticUnitOfWork,
    private val identity: AnalyticIdentity,
    private val reservations: AnalyticReservationAccess,
    private val processes: BpmnProcessRepository,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val subscription: com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription,
) : StartGuestServiceRequestUseCase {
    override fun execute(command: StartGuestServiceRequestCommand): GuestServiceRequestCaseResult =
        boundary.execute {
            val actor = identity.current()
            GuestServiceRequestCase.requireGuest(
                actor.type,
                actor.accommodationId,
                command.accommodationId,
                if (actor.type == "GUEST") reservations.expiresAt(actor.id) else null,
                clock.instant(),
            )
            subscription.requireAssigned(command.accommodationId)
            work.execute {
                val active = processes.activeVersion(GuestServiceRequestProcess.ID)
                analyticRequire(active != null, AnalyticFailureKind.UNAVAILABLE, "Guest service request process is not active")
                val version = active!!
                val caseId = recorder.newId()
                val openedAt = clock.instant().truncatedTo(ChronoUnit.MICROS)
                if (version >= GuestServiceRequestProcess.WALKED_FROM_VERSION) {
                    val graph = graphs.of(GuestServiceRequestProcess.ID, version)
                    recorder.record(command.accommodationId, GuestServiceRequestProcess.ID, version, caseId, openedAt) {
                        WalkedGuestServiceRequestCase.start(actor.id, recorder::newId)
                    }
                    recorder.record(command.accommodationId, GuestServiceRequestProcess.ID, version, caseId, openedAt) { history ->
                        WalkedGuestServiceRequestCase.formShown(graph, history, actor.id, openedAt, recorder::newId)
                    }
                } else {
                    recorder.record(command.accommodationId, GuestServiceRequestProcess.ID, version, caseId, openedAt) {
                        GuestServiceRequestCase.start(actor.id, recorder::newId)
                    }
                }
                GuestServiceRequestCaseResult(GuestServiceRequestProcess.ID, version, caseId)
            }
        }
}
