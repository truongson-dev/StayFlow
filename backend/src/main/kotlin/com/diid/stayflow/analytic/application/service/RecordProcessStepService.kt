package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordProcessStepUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.RecordedProcessStepResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseClientStepRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import java.time.Clock

/**
 * A screen's step happens when the server receives it. A step that waited in the screen's queue arrives with how long
 * after the case opened it happened by the screen's clock, and takes that time, but never before the case's last event
 * nor after now. A number the case already applied records nothing, and a step that does not fit the process records
 * nothing at all, its number included.
 */
class RecordProcessStepService(
    private val work: AnalyticUnitOfWork,
    private val identity: AnalyticIdentity,
    private val access: ProcessCaseAccess,
    private val subscription: AnalyticSubscription,
    private val events: ProcessEventRepository,
    private val clientSteps: ProcessCaseClientStepRepository,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    preparations: List<ProcessStepPreparation> = emptyList(),
) : RecordProcessStepUseCase {
    private val preparations = preparations.associateBy { it.processId }

    override fun execute(command: RecordProcessStepCommand): RecordedProcessStepResult =
        boundary.execute {
            val lifecycle = ProcessLifecycle.parse(command.lifecycle)
            val clientSeq =
                command.clientSeq
                    ?: throw AnalyticFailure("ANALYTIC_INVALID_INPUT", AnalyticFailureKind.INVALID_INPUT, "Client sequence is required")
            analyticRequire(clientSeq >= 0, AnalyticFailureKind.INVALID_INPUT, "Client sequence cannot be negative")
            analyticRequire(
                command.clientElapsedMs == null || command.clientElapsedMs >= 0,
                AnalyticFailureKind.INVALID_INPUT,
                "Client elapsed time cannot be negative",
            )
            val actor = identity.current()
            val opening = events.caseEvents(command.processId, command.caseId).firstOrNull()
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
                graph.node(command.elementId)?.lane,
                opening.actorId,
            )
            subscription.requireAssigned(command.accommodationId)
            val step = ProcessStep(command.elementId, lifecycle, command.next)
            var applied = false
            work.execute {
                recorder.record(
                    command.accommodationId,
                    command.processId,
                    opening.processVersion,
                    command.caseId,
                    clock.instant(),
                ) { history ->
                    val now = clock.instant()
                    applied = clientSteps.claim(command.processId, command.caseId, actor.id, clientSeq, now)
                    if (applied) {
                        val at = clientStepTime(history, command.clientElapsedMs, now)
                        val walker = ProcessTokenWalker(graph, history, recorder::newId)
                        // What the business already settled stands first, so the screen's step finds the token where it means it to be.
                        var latest = history.maxOf { it.occurredAt }
                        val prepared =
                            preparations[command.processId]?.before(history, step, at).orEmpty().flatMap { prior ->
                                val person = graph.node(prior.step.elementId)?.kind?.human == true
                                val moment = prior.at.coerceIn(latest, maxOf(at, latest))
                                walker.apply(prior.step, ProcessStepOrigin.SERVER, if (person) actor.id else null, moment).also {
                                    latest =
                                        moment
                                }
                            }
                        prepared + walker.apply(step, ProcessStepOrigin.CLIENT, actor.id, maxOf(at, latest))
                    } else {
                        emptyList()
                    }
                }
            }
            RecordedProcessStepResult(command.processId, command.caseId, clientSeq, applied)
        }
}
