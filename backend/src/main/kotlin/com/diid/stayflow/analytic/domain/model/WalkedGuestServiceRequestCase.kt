package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.OBSERVE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.REASSIGN
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.RESUME
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SUSPEND
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess as Bpmn

/**
 * One case of [GuestServiceRequestProcess] from [GuestServiceRequestProcess.WALKED_FROM_VERSION] on. The guest's screens
 * report the steps they do themselves (the form shown, the first pick or keystroke, "Quay lại", the notice opened) to
 * the [ProcessTokenWalker]; this class is what the business facts of the request's task say about the rest, and it walks
 * the very same token: the typing task completes when the task is created, the machine steps follow, reminder and
 * escalation come due, a housekeeper claims or reception assigns, the service completes and the guest's notice waits.
 * What the walker has no lifecycle for (a released, reassigned or watched service, a request cancelled or withdrawn) is
 * drawn directly at the activity the token stands at.
 *
 * The case is rebuilt from its recorded events; the token position is the last recorded node. A fact happens at the
 * time it gives, but never before an event already recorded: a screen's step can reach StayFlow a moment after the task
 * the guest sent.
 */
class WalkedGuestServiceRequestCase private constructor(
    val accommodationId: String,
    val processVersion: Int,
    val caseId: String,
    val guestId: String,
    val position: GuestServiceRequestPosition,
    private val graph: ProcessGraph,
    private val history: List<ProcessEvent>,
) {
    /** A task reports into this case only for the hotel and definition version the case was started with. */
    fun requireLink(
        accommodationId: String,
        processVersion: Int,
    ) = analyticRequire(
        this.accommodationId == accommodationId && this.processVersion == processVersion,
        AnalyticFailureKind.INVALID_INPUT,
        "Process case does not belong to this request",
    )

    fun advance(
        step: GuestServiceRequestStep,
        progress: GuestServiceRequestProgress,
        occurredAt: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        analyticRequire(progress.taskId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Task ID is required")
        val at = maxOf(occurredAt, history.maxOf { it.occurredAt })
        val path = Path(progress.taskId, ProcessTokenWalker(graph, history, newInstanceId), at)
        when (step) {
            GuestServiceRequestStep.PROCESSING_REMINDED, GuestServiceRequestStep.PROCESSING_OVERDUE -> {
                requireAt(GuestServiceRequestPosition.IN_SERVICE)
                path.observed(progress, step == GuestServiceRequestStep.PROCESSING_OVERDUE)
            }

            GuestServiceRequestStep.SUBMITTED -> {
                path.submitted(progress)
            }

            // A released task's pool deadlines run on from creation, but its service was already started: no BPMN path.
            GuestServiceRequestStep.REMINDED -> {
                if (position != GuestServiceRequestPosition.SUSPENDED) {
                    requireAt(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM)
                    path.reminded(false)
                }
            }

            GuestServiceRequestStep.ESCALATED -> {
                if (position != GuestServiceRequestPosition.SUSPENDED) path.escalatedFrom(position)
            }

            GuestServiceRequestStep.CLAIMED -> {
                if (position == GuestServiceRequestPosition.SUSPENDED) {
                    path.resumed(required(progress.actorId))
                } else {
                    path.claimed(required(progress.actorId))
                }
            }

            GuestServiceRequestStep.ASSIGNED, GuestServiceRequestStep.DISPATCHED -> {
                if (position == GuestServiceRequestPosition.SUSPENDED) {
                    path.reassigned(required(progress.actorId), required(progress.staffId), progress.previousStaffId)
                    path.resumed(required(progress.staffId))
                } else {
                    path.assigned(
                        position,
                        required(progress.actorId),
                        required(progress.staffId),
                        step == GuestServiceRequestStep.DISPATCHED,
                    )
                }
            }

            GuestServiceRequestStep.RELEASED -> {
                requireAt(GuestServiceRequestPosition.IN_SERVICE)
                path.suspended(progress.actorId, progress.previousStaffId)
            }

            GuestServiceRequestStep.REASSIGNED -> {
                requireAt(GuestServiceRequestPosition.IN_SERVICE)
                path.reassigned(required(progress.actorId), required(progress.staffId), progress.previousStaffId)
            }

            GuestServiceRequestStep.COMPLETED -> {
                requireAt(GuestServiceRequestPosition.IN_SERVICE)
                path.completed(required(progress.actorId))
            }

            GuestServiceRequestStep.CANCELLED -> {
                path.cancelled(position, progress.actorId)
            }

            GuestServiceRequestStep.WITHDRAWN -> {
                path.withdrawn(position, required(progress.actorId))
            }

            GuestServiceRequestStep.STAY_ENDED -> {
                path.withdrawn(position, null, mapOf("reason" to GuestServiceRequestCase.REASON_STAY_ENDED))
            }

            GuestServiceRequestStep.COMPLETION_SEEN -> {
                path.completionSeen()
            }
        }
        return path.drafts.map { draft ->
            if (draft.elementId == Bpmn.PERFORM_SERVICE && (progress.staffId != null || draft.lifecycle == SUSPEND)) {
                draft.copy(attributes = draft.attributes + ("assignee_id" to if (draft.lifecycle == SUSPEND) null else progress.staffId))
            } else {
                draft
            }
        }
    }

    /**
     * BPMN-02: the guest opened the request form but never sent it; the system aborts the case where its token waits,
     * at the step the guest is at (beginning the request or typing it), with no actor and the [reason] (idle timeout or
     * stay ended) in its attributes.
     */
    fun abandon(reason: String): List<ProcessEventDraft> {
        requireAt(GuestServiceRequestPosition.ENTERING)
        analyticRequire(reason.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Abandon reason is required")
        val waiting = if (history.last().elementId == Bpmn.TYPE_TEXT_REQUEST) Bpmn.TYPE_TEXT_REQUEST else Bpmn.BEGIN_REQUEST
        return listOf(ProcessEventDraft(waiting, instances().getValue(waiting), PI_ABORT, emptyList(), null, mapOf("reason" to reason)))
    }

    private fun instances() = history.associate { it.elementId to it.elementInstanceId }

    private fun requireAt(vararg positions: GuestServiceRequestPosition) =
        analyticRequire(position in positions, AnalyticFailureKind.CONFLICT, "Process case cannot take this step from $position")

    private fun required(value: String?): String {
        analyticRequire(!value.isNullOrBlank(), AnalyticFailureKind.INVALID_INPUT, "Process actor is required")
        return value!!
    }

    private inner class Path(
        taskId: String,
        private val walker: ProcessTokenWalker,
        private val at: Instant,
    ) {
        val drafts = mutableListOf<ProcessEventDraft>()
        private val task = mapOf("task_id" to taskId)
        private val instances = instances()

        /** Sending the request completes the typing; the machine finds the staff and broadcasts it. */
        fun submitted(progress: GuestServiceRequestProgress) {
            requireAt(GuestServiceRequestPosition.ENTERING)
            analyticRequire(progress.actorId == guestId, AnalyticFailureKind.FORBIDDEN, "Only the case guest can submit it")
            analyticRequire(!progress.category.isNullOrBlank(), AnalyticFailureKind.INVALID_INPUT, "Task category is required")
            val attributes = task + ("category" to progress.category)
            step(Bpmn.TYPE_TEXT_REQUEST, COMPLETE, guestId, attributes)
            machine(Bpmn.LOCATE_ROOM_AND_FILTER_STAFF, attributes)
            machine(Bpmn.BROADCAST_REQUEST, attributes)
        }

        /** [skipped] marks a reminder the hotel never sent (disabled, or escalation came due first). */
        fun reminded(skipped: Boolean) {
            machine(Bpmn.SEND_REMINDER, if (skipped) task + ("reminder_skipped" to true) else task)
        }

        /** [skipped] marks an escalation deadline that never came: reception dispatched the request before it. */
        fun escalatedFrom(
            from: GuestServiceRequestPosition,
            skipped: Boolean = false,
        ) {
            requireAt(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, GuestServiceRequestPosition.AWAITING_SECOND_CLAIM)
            if (from == GuestServiceRequestPosition.AWAITING_FIRST_CLAIM) reminded(true)
            step(Bpmn.RECEPTION_ASSIGN_STAFF, SCHEDULE, null, if (skipped) task + ("escalation_skipped" to true) else task)
        }

        fun claimed(staffId: String) {
            requireAt(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, GuestServiceRequestPosition.AWAITING_SECOND_CLAIM)
            step(Bpmn.PERFORM_SERVICE, START, staffId, task)
        }

        /**
         * Reception may assign at any time (REQ-03): once escalation is due, before the deadline scheduler has recorded
         * it, or [early], before the deadline, when the escalation path is recorded as skipped. Reception's step begins
         * and completes at the assignment: the fact is the one moment StayFlow knows.
         */
        fun assigned(
            from: GuestServiceRequestPosition,
            receptionistId: String,
            staffId: String,
            early: Boolean,
        ) {
            requireAt(
                GuestServiceRequestPosition.AWAITING_FIRST_CLAIM,
                GuestServiceRequestPosition.AWAITING_SECOND_CLAIM,
                GuestServiceRequestPosition.AWAITING_RECEPTION,
            )
            if (from != GuestServiceRequestPosition.AWAITING_RECEPTION) escalatedFrom(from, early)
            step(Bpmn.RECEPTION_ASSIGN_STAFF, COMPLETE, receptionistId, task + ("assignee_id" to staffId))
            step(Bpmn.PERFORM_SERVICE, START, staffId, task)
        }

        /** [actorId] is who released it: the holder, reception, or null when the holder's shift ended. */
        fun suspended(
            actorId: String?,
            previousStaffId: String?,
        ) {
            performService(SUSPEND, actorId, task + holder("from_staff_id", previousStaffId))
        }

        fun resumed(staffId: String) {
            performService(RESUME, staffId, task)
        }

        fun reassigned(
            receptionistId: String,
            staffId: String,
            previousStaffId: String?,
        ) {
            performService(REASSIGN, receptionistId, task + ("assignee_id" to staffId) + holder("from_staff_id", previousStaffId))
        }

        fun observed(
            progress: GuestServiceRequestProgress,
            overdue: Boolean,
        ) {
            drafts +=
                ProcessingSlaObservation
                    .draft(
                        Bpmn.PERFORM_SERVICE,
                        instance(Bpmn.PERFORM_SERVICE),
                        progress.taskId,
                        overdue,
                        progress.staffId,
                    ).copy(occurredAt = at)
        }

        /** The service completes; the guest's notice is now due. */
        fun completed(staffId: String) {
            step(Bpmn.PERFORM_SERVICE, COMPLETE, staffId, task)
        }

        /**
         * The guest saw the completion: the notice starts and completes at that fact and the case ends. The notice is
         * only taken while it is due; a case that has not got there, or whose notice was seen, takes no second fact.
         */
        fun completionSeen() {
            val last = history.last()
            if (last.elementId != Bpmn.NOTIFY_GUEST_COMPLETION || last.lifecycle !in setOf(SCHEDULE, START)) return
            if (last.lifecycle == SCHEDULE) step(Bpmn.NOTIFY_GUEST_COMPLETION, START, guestId, task)
            step(Bpmn.NOTIFY_GUEST_COMPLETION, COMPLETE, guestId, task)
        }

        fun cancelled(
            from: GuestServiceRequestPosition,
            actorId: String?,
        ) {
            analyticRequire(actorId == guestId, AnalyticFailureKind.FORBIDDEN, "Only the case guest can cancel it")
            requireAt(
                GuestServiceRequestPosition.AWAITING_FIRST_CLAIM,
                GuestServiceRequestPosition.AWAITING_SECOND_CLAIM,
                GuestServiceRequestPosition.AWAITING_RECEPTION,
                GuestServiceRequestPosition.SUSPENDED,
            )
            // The instance is aborted while its token waits at this node.
            val waiting =
                when (from) {
                    GuestServiceRequestPosition.AWAITING_FIRST_CLAIM -> Bpmn.AWAIT_FIRST_CLAIM
                    GuestServiceRequestPosition.AWAITING_SECOND_CLAIM -> Bpmn.AWAIT_SECOND_CLAIM
                    GuestServiceRequestPosition.SUSPENDED -> Bpmn.PERFORM_SERVICE
                    else -> Bpmn.RECEPTION_ASSIGN_STAFF
                }
            abort(waiting, guestId, task)
        }

        /**
         * Reception withdraws an open request (a guest order it cancelled), even one a housekeeper is serving; with no
         * [receptionistId] the system withdrew it, for the [reason] in its attributes.
         */
        fun withdrawn(
            from: GuestServiceRequestPosition,
            receptionistId: String?,
            reason: Map<String, Any?> = emptyMap(),
        ) {
            requireAt(
                GuestServiceRequestPosition.AWAITING_FIRST_CLAIM,
                GuestServiceRequestPosition.AWAITING_SECOND_CLAIM,
                GuestServiceRequestPosition.AWAITING_RECEPTION,
                GuestServiceRequestPosition.IN_SERVICE,
                GuestServiceRequestPosition.SUSPENDED,
            )
            val waiting =
                when (from) {
                    GuestServiceRequestPosition.AWAITING_FIRST_CLAIM -> Bpmn.AWAIT_FIRST_CLAIM
                    GuestServiceRequestPosition.AWAITING_SECOND_CLAIM -> Bpmn.AWAIT_SECOND_CLAIM
                    GuestServiceRequestPosition.AWAITING_RECEPTION -> Bpmn.RECEPTION_ASSIGN_STAFF
                    else -> Bpmn.PERFORM_SERVICE
                }
            abort(waiting, receptionistId, task + reason)
        }

        /** A machine step starts and completes at the fact. */
        private fun machine(
            elementId: String,
            attributes: Map<String, Any?>,
        ) {
            step(elementId, START, null, attributes)
            step(elementId, COMPLETE, null, attributes)
        }

        private fun step(
            elementId: String,
            lifecycle: ProcessLifecycle,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            drafts += walker.apply(ProcessStep(elementId, lifecycle, attributes = attributes), ProcessStepOrigin.SERVER, actorId, at)
        }

        private fun performService(
            lifecycle: ProcessLifecycle,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            drafts +=
                ProcessEventDraft(Bpmn.PERFORM_SERVICE, instance(Bpmn.PERFORM_SERVICE), lifecycle, emptyList(), actorId, attributes, at)
        }

        private fun abort(
            elementId: String,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            drafts += ProcessEventDraft(elementId, instance(elementId), PI_ABORT, emptyList(), actorId, attributes, at)
        }

        private fun instance(elementId: String): String {
            val instance = instances[elementId]
            analyticRequire(instance != null, AnalyticFailureKind.CONFLICT, "Process activity $elementId was never started")
            return instance!!
        }

        private fun holder(
            key: String,
            staffId: String?,
        ) = if (staffId == null) emptyMap() else mapOf(key to staffId)
    }

    companion object {
        /** The guest's first interaction: the need arises. The form being shown begins the request ([formShown]). */
        fun start(
            guestId: String,
            newInstanceId: () -> String,
        ): List<ProcessEventDraft> {
            analyticRequire(guestId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Guest is required")
            return listOf(ProcessEventDraft(Bpmn.START_SERVICE_NEEDED, newInstanceId(), COMPLETE, emptyList(), guestId))
        }

        /** The request form is shown to the guest of a case that has just started: the guest begins the request. */
        fun formShown(
            graph: ProcessGraph,
            history: List<ProcessEvent>,
            guestId: String,
            at: Instant,
            newInstanceId: () -> String,
        ): List<ProcessEventDraft> =
            ProcessTokenWalker(graph, history, newInstanceId)
                .apply(ProcessStep(Bpmn.BEGIN_REQUEST, START), ProcessStepOrigin.SERVER, guestId, at)

        fun rehydrate(
            graph: ProcessGraph,
            events: List<ProcessEvent>,
        ): WalkedGuestServiceRequestCase? {
            val first = events.firstOrNull() ?: return null
            analyticRequire(
                first.processId == Bpmn.ID && first.elementId == Bpmn.START_SERVICE_NEEDED && first.actorId != null,
                AnalyticFailureKind.INVALID_INPUT,
                "Not a guest service request case",
            )
            val last = events.last()
            val position =
                when {
                    last.lifecycle == PI_ABORT -> {
                        GuestServiceRequestPosition.ABORTED
                    }

                    last.elementId in ENTERING_AT -> {
                        GuestServiceRequestPosition.ENTERING
                    }

                    last.elementId == Bpmn.AWAIT_FIRST_CLAIM -> {
                        GuestServiceRequestPosition.AWAITING_FIRST_CLAIM
                    }

                    last.elementId == Bpmn.AWAIT_SECOND_CLAIM -> {
                        GuestServiceRequestPosition.AWAITING_SECOND_CLAIM
                    }

                    last.elementId == Bpmn.RECEPTION_ASSIGN_STAFF &&
                        last.lifecycle in setOf(SCHEDULE, START) -> {
                        GuestServiceRequestPosition.AWAITING_RECEPTION
                    }

                    last.elementId == Bpmn.PERFORM_SERVICE &&
                        last.lifecycle in setOf(SCHEDULE, START, RESUME, REASSIGN, OBSERVE) -> {
                        GuestServiceRequestPosition.IN_SERVICE
                    }

                    last.elementId == Bpmn.PERFORM_SERVICE && last.lifecycle == SUSPEND -> {
                        GuestServiceRequestPosition.SUSPENDED
                    }

                    // The service is done: the guest's notice is due, or was received and the case ended.
                    last.elementId == Bpmn.NOTIFY_GUEST_COMPLETION || last.elementId == Bpmn.END_REQUEST_COMPLETED -> {
                        GuestServiceRequestPosition.COMPLETED
                    }

                    else -> {
                        null
                    }
                }
            analyticRequire(position != null, AnalyticFailureKind.CONFLICT, "Process case position is unknown")
            return WalkedGuestServiceRequestCase(
                first.accommodationId,
                first.processVersion,
                first.caseId,
                first.actorId!!,
                position!!,
                graph,
                events,
            )
        }

        /** The nodes the token is at while the guest enters the request: beginning it or typing it. */
        private val ENTERING_AT =
            setOf(Bpmn.START_SERVICE_NEEDED, Bpmn.REQUEST_ENTRY, Bpmn.BEGIN_REQUEST, Bpmn.INPUT_METHOD, Bpmn.TYPE_TEXT_REQUEST)
    }
}
