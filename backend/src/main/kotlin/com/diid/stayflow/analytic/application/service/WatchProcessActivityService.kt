package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.WatchProcessActivityUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivityListener
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivitySink
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepLifecycleSource
import com.diid.stayflow.analytic.application.query.WatchProcessActivityQuery
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/**
 * Relays DiFlow's live feed of one accommodation. Access is checked when the stream opens and again before every write
 * (activity or DiFlow's keep-alive), so a viewer who loses the permission or whose hotel's plan ends is cut off at the
 * next keep-alive. When DiFlow is lost the client stream ends, so the client's own reconnect decides when to try again.
 */
class WatchProcessActivityService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val insights: ProcessInsightSource,
    private val boundary: AnalyticBoundary,
    private val lifecycles: ProcessStepLifecycleSource,
) : WatchProcessActivityUseCase {
    override fun execute(
        query: WatchProcessActivityQuery,
        sink: ProcessActivitySink,
    ) = boundary.execute {
        val actor = identity.current()
        val permitted = { authorization.require(actor, query.accommodationId, ProcessMapAccess.PERMISSION) }
        permitted()
        analyticRequire(
            processes.activeVersion(query.processId) != null,
            AnalyticFailureKind.NOT_FOUND,
            "Process is not active",
            "ANALYTIC_PROCESS_INACTIVE",
        )
        val watch =
            insights.watch(
                query.processId,
                query.accommodationId,
                Relay(sink, permitted) { activity ->
                    val facts = lifecycles.read(query.processId, query.accommodationId, activity)
                    activity.copy(
                        cases =
                            activity.cases.map { case ->
                                case.copy(
                                    steps =
                                        case.steps.map { step ->
                                            val fact = facts[ProcessStepKey(case.caseId, step.sequence)]
                                            step.copy(
                                                lifecycle = fact?.lifecycle,
                                                instanceId = fact?.instanceId ?: step.instanceId,
                                                leftAt = fact?.leftAt?.toString() ?: step.leftAt,
                                                taskId = fact?.taskId,
                                                assigneeId = fact?.assigneeId,
                                                assignmentKnown = fact?.assignmentKnown ?: false,
                                                processingElapsedSeconds = fact?.processingElapsedSeconds,
                                                processingThresholdSeconds = fact?.processingThresholdSeconds,
                                                actorId = fact?.actorId,
                                            )
                                        },
                                )
                            },
                    )
                },
            )
        sink.onClose(watch::close)
    }

    /** DiFlow reports every projected step; a client only needs the activity when it moves. */
    private class Relay(
        private val sink: ProcessActivitySink,
        private val permitted: () -> Unit,
        private val enrich: (ProcessActivity) -> ProcessActivity,
    ) : ProcessActivityListener {
        private var last: ProcessActivity? = null

        override fun activity(activity: ProcessActivity) {
            if (activity == last) return
            last = activity
            deliver { sink.send(enrich(activity)) }
        }

        override fun idle() = deliver(sink::keepAlive)

        override fun lost() = sink.close()

        /**
         * A refused access check or a failed write ends the stream (the client is gone, or may no longer watch);
         * closing the sink releases the DiFlow watch. The check runs on DiFlow's thread with the actor captured at open.
         */
        private fun deliver(write: () -> Unit) =
            try {
                permitted()
                write()
            } catch (_: Exception) {
                sink.close()
            }
    }
}
