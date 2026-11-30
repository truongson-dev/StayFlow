package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.REASSIGN
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.RESUME
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SUSPEND
import java.time.Duration
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess as Bpmn

/** Business progress a guest service request task reports into its process case. */
enum class GuestServiceRequestStep(
    val code: String,
) {
    SUBMITTED("submitted"),
    REMINDED("reminded"),
    ESCALATED("escalated"),
    PROCESSING_REMINDED("processing_reminded"),
    PROCESSING_OVERDUE("processing_overdue"),
    CLAIMED("claimed"),
    ASSIGNED("assigned"),

    /** Reception assigned the request before its escalation deadline: the timers it skipped are marked so. */
    DISPATCHED("dispatched"),
    COMPLETED("completed"),
    CANCELLED("cancelled"),
    WITHDRAWN("withdrawn"),
    RELEASED("released"),
    REASSIGNED("reassigned"),

    /** The stay ended (checkout finalized) with the request still open; the system aborts it, no actor. */
    STAY_ENDED("stay_ended"),

    /** The guest saw their completed request is done: the notice of the walked versions, which version 1 never drew. */
    COMPLETION_SEEN("completion_seen"),
    ;

    companion object {
        fun parse(code: String): GuestServiceRequestStep {
            val step = entries.firstOrNull { it.code == code }
            analyticRequire(step != null, AnalyticFailureKind.INVALID_INPUT, "Unknown guest service request step")
            return step!!
        }
    }
}

enum class GuestServiceRequestPosition {
    ENTERING,
    AWAITING_FIRST_CLAIM,
    AWAITING_SECOND_CLAIM,
    AWAITING_RECEPTION,
    IN_SERVICE,

    /** The holder released the task unfinished; Perform Service waits for the next holder. */
    SUSPENDED,
    COMPLETED,
    ABORTED,
}

/**
 * Progress facts of one guest service request; only Analytics allocates the case and its element instances.
 * [previousStaffId] is who held the task before a release or reassignment.
 */
data class GuestServiceRequestProgress(
    val taskId: String,
    val actorId: String?,
    val staffId: String?,
    val category: String?,
    val previousStaffId: String? = null,
)

/**
 * One case of [GuestServiceRequestProcess], rebuilt from its recorded events. The token position is the last recorded
 * node; each step appends the BPMN path the business transition took. Guest requests are always typed text.
 */
class GuestServiceRequestCase private constructor(
    val accommodationId: String,
    val processVersion: Int,
    val caseId: String,
    val guestId: String,
    val position: GuestServiceRequestPosition,
    private val instances: Map<String, String>,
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
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        analyticRequire(progress.taskId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Task ID is required")
        val path = Path(progress.taskId, instances.toMutableMap(), newInstanceId)
        when (step) {
            GuestServiceRequestStep.PROCESSING_REMINDED, GuestServiceRequestStep.PROCESSING_OVERDUE -> {
                requireAt(GuestServiceRequestPosition.IN_SERVICE)
                path.drafts +=
                    ProcessingSlaObservation.draft(
                        Bpmn.PERFORM_SERVICE,
                        instances.getValue(Bpmn.PERFORM_SERVICE),
                        progress.taskId,
                        step == GuestServiceRequestStep.PROCESSING_OVERDUE,
                        progress.staffId,
                    )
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
                    path.claimed(position, required(progress.actorId))
                }
            }

            GuestServiceRequestStep.ASSIGNED, GuestServiceRequestStep.DISPATCHED -> {
                if (position == GuestServiceRequestPosition.SUSPENDED) {
                    path.reassigned(required(progress.actorId), required(progress.staffId), progress.previousStaffId)
                    path.resumed(required(progress.staffId))
                } else {
                    val early = step == GuestServiceRequestStep.DISPATCHED
                    path.assigned(position, required(progress.actorId), required(progress.staffId), early)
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
                path.withdrawn(position, null, mapOf("reason" to REASON_STAY_ENDED))
            }

            // Version 1 ended the case at the completion: there is no notice left to see.
            GuestServiceRequestStep.COMPLETION_SEEN -> {}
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
     * BPMN-02: the guest opened the request form but never submitted it; the system aborts the case where its token
     * waits, at `Task_BeginRequest`, with no actor and the [reason] (idle timeout or stay ended) in its attributes.
     */
    fun abandon(reason: String): List<ProcessEventDraft> {
        requireAt(GuestServiceRequestPosition.ENTERING)
        analyticRequire(reason.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Abandon reason is required")
        val entry = instances.getValue(Bpmn.BEGIN_REQUEST)
        return listOf(ProcessEventDraft(Bpmn.BEGIN_REQUEST, entry, PI_ABORT, emptyList(), null, mapOf("reason" to reason)))
    }

    private fun requireAt(vararg positions: GuestServiceRequestPosition) =
        analyticRequire(position in positions, AnalyticFailureKind.CONFLICT, "Process case cannot take this step from $position")

    private fun required(value: String?): String {
        analyticRequire(!value.isNullOrBlank(), AnalyticFailureKind.INVALID_INPUT, "Process actor is required")
        return value!!
    }

    private inner class Path(
        taskId: String,
        val instances: MutableMap<String, String>,
        val newInstanceId: () -> String,
    ) {
        val drafts = mutableListOf<ProcessEventDraft>()
        private val task = mapOf("task_id" to taskId)

        fun submitted(progress: GuestServiceRequestProgress) {
            requireAt(GuestServiceRequestPosition.ENTERING)
            analyticRequire(progress.actorId == guestId, AnalyticFailureKind.FORBIDDEN, "Only the case guest can submit it")
            analyticRequire(!progress.category.isNullOrBlank(), AnalyticFailureKind.INVALID_INPUT, "Task category is required")
            val attributes = task + ("category" to progress.category)
            complete(Bpmn.BEGIN_REQUEST, guestId, attributes)
            node(Bpmn.INPUT_METHOD, Bpmn.FLOW_BEGIN_TO_INPUT_METHOD, guestId, attributes)
            activity(Bpmn.TYPE_TEXT_REQUEST, Bpmn.FLOW_INPUT_METHOD_TO_TEXT, guestId, attributes)
            node(Bpmn.MERGE_REQUEST_INPUT, Bpmn.FLOW_TEXT_TO_MERGE, guestId, attributes)
            activity(Bpmn.LOCATE_ROOM_AND_FILTER_STAFF, Bpmn.FLOW_MERGE_TO_LOCATE, null, attributes)
            activity(Bpmn.BROADCAST_REQUEST, Bpmn.FLOW_LOCATE_TO_BROADCAST, null, attributes)
            node(Bpmn.AWAIT_FIRST_CLAIM, Bpmn.FLOW_BROADCAST_TO_FIRST_CLAIM, null, attributes)
        }

        /** [skipped] marks a reminder the hotel never sent (disabled, or escalation came due first). */
        fun reminded(skipped: Boolean) {
            val attributes = if (skipped) task + ("reminder_skipped" to true) else task
            node(Bpmn.REMINDER_DUE, Bpmn.FLOW_FIRST_CLAIM_TO_REMINDER, null, attributes)
            activity(Bpmn.SEND_REMINDER, Bpmn.FLOW_REMINDER_TO_SEND, null, attributes)
            node(Bpmn.AWAIT_SECOND_CLAIM, Bpmn.FLOW_SEND_TO_SECOND_CLAIM, null, attributes)
        }

        /** [skipped] marks an escalation deadline that never came: reception dispatched the request before it. */
        fun escalatedFrom(
            from: GuestServiceRequestPosition,
            skipped: Boolean = false,
        ) {
            requireAt(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, GuestServiceRequestPosition.AWAITING_SECOND_CLAIM)
            if (from == GuestServiceRequestPosition.AWAITING_FIRST_CLAIM) reminded(true)
            val attributes = if (skipped) task + ("escalation_skipped" to true) else task
            node(Bpmn.ESCALATION_DUE, Bpmn.FLOW_SECOND_CLAIM_TO_ESCALATION, null, attributes)
            start(Bpmn.RECEPTION_ASSIGN_STAFF, Bpmn.FLOW_ESCALATION_TO_ASSIGN, null, task)
        }

        fun claimed(
            from: GuestServiceRequestPosition,
            staffId: String,
        ) {
            requireAt(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, GuestServiceRequestPosition.AWAITING_SECOND_CLAIM)
            val flow =
                if (from ==
                    GuestServiceRequestPosition.AWAITING_FIRST_CLAIM
                ) {
                    Bpmn.FLOW_FIRST_CLAIM_TO_CLAIMED
                } else {
                    Bpmn.FLOW_SECOND_CLAIM_TO_CLAIMED
                }
            node(Bpmn.TASK_CLAIMED, flow, staffId, task)
            start(Bpmn.PERFORM_SERVICE, Bpmn.FLOW_CLAIMED_TO_PERFORM, staffId, task)
        }

        /**
         * Reception may assign at any time (REQ-03): once escalation is due, before the deadline scheduler has recorded
         * it, or [early], before the deadline, when the escalation path is recorded as skipped.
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
            complete(Bpmn.RECEPTION_ASSIGN_STAFF, receptionistId, task + ("assignee_id" to staffId))
            start(Bpmn.PERFORM_SERVICE, Bpmn.FLOW_ASSIGN_TO_PERFORM, staffId, task)
        }

        /** [actorId] is who released it: the holder, reception, or null when the holder's shift ended. */
        fun suspended(
            actorId: String?,
            previousStaffId: String?,
        ) {
            drafts += performService(SUSPEND, actorId, task + holder("from_staff_id", previousStaffId))
        }

        fun resumed(staffId: String) {
            drafts += performService(RESUME, staffId, task)
        }

        fun reassigned(
            receptionistId: String,
            staffId: String,
            previousStaffId: String?,
        ) {
            drafts += performService(REASSIGN, receptionistId, task + ("assignee_id" to staffId) + holder("from_staff_id", previousStaffId))
        }

        private fun performService(
            lifecycle: ProcessLifecycle,
            actorId: String?,
            attributes: Map<String, Any?>,
        ): ProcessEventDraft {
            val instance = instances[Bpmn.PERFORM_SERVICE]
            analyticRequire(instance != null, AnalyticFailureKind.CONFLICT, "Process activity ${Bpmn.PERFORM_SERVICE} was never started")
            return ProcessEventDraft(Bpmn.PERFORM_SERVICE, instance!!, lifecycle, emptyList(), actorId, attributes)
        }

        private fun holder(
            key: String,
            staffId: String?,
        ) = if (staffId == null) emptyMap() else mapOf(key to staffId)

        fun completed(staffId: String) {
            complete(Bpmn.PERFORM_SERVICE, staffId, task)
            activity(Bpmn.NOTIFY_GUEST_COMPLETION, Bpmn.FLOW_PERFORM_TO_NOTIFY, guestId, task)
            node(Bpmn.END_REQUEST_COMPLETED, Bpmn.FLOW_NOTIFY_TO_END, null, task)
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
            drafts += ProcessEventDraft(waiting, instances.getValue(waiting), PI_ABORT, emptyList(), guestId, task)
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
            drafts += ProcessEventDraft(waiting, instances.getValue(waiting), PI_ABORT, emptyList(), receptionistId, task + reason)
        }

        /** Gateways and events pass the token in one completed transition. */
        fun node(
            elementId: String,
            flow: String,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            drafts += ProcessEventDraft(elementId, newInstance(elementId), COMPLETE, listOf(flow), actorId, attributes)
        }

        fun activity(
            elementId: String,
            flow: String,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            start(elementId, flow, actorId, attributes)
            complete(elementId, actorId, attributes)
        }

        fun start(
            elementId: String,
            flow: String,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            drafts += ProcessEventDraft(elementId, newInstance(elementId), START, listOf(flow), actorId, attributes)
        }

        fun complete(
            elementId: String,
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            val instance = instances[elementId]
            analyticRequire(instance != null, AnalyticFailureKind.CONFLICT, "Process activity $elementId was never started")
            drafts += ProcessEventDraft(elementId, instance!!, COMPLETE, emptyList(), actorId, attributes)
        }

        private fun newInstance(elementId: String) = newInstanceId().also { instances[elementId] = it }
    }

    companion object {
        /** The `reason` attribute of a PI_ABORT the system recorded because the guest's stay ended. */
        const val REASON_STAY_ENDED = "stay_ended"

        /** The `reason` attribute of a PI_ABORT the system recorded for a case left unsubmitted past [ENTRY_WINDOW]. */
        const val REASON_IDLE_TIMEOUT = "idle_timeout"

        /**
         * How long a case may wait at entry (BPMN-02). A guest request form is a minute's work; half an hour covers a
         * guest who is interrupted, and the PWA opens a new case for any form older than 25 minutes.
         */
        val ENTRY_WINDOW: Duration = Duration.ofMinutes(30)

        /** The guest's first interaction: the need arises and the guest begins entering the request. */
        fun start(
            guestId: String,
            newInstanceId: () -> String,
        ): List<ProcessEventDraft> {
            analyticRequire(guestId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Guest is required")
            return listOf(
                ProcessEventDraft(Bpmn.START_SERVICE_NEEDED, newInstanceId(), COMPLETE, emptyList(), guestId),
                ProcessEventDraft(Bpmn.BEGIN_REQUEST, newInstanceId(), START, listOf(Bpmn.FLOW_START_TO_BEGIN), guestId),
            )
        }

        /** A case is started only by a guest whose stay in [accommodationId] is still valid. */
        fun requireGuest(
            actorType: String,
            actorAccommodationId: String?,
            accommodationId: String,
            reservationExpiresAt: Instant?,
            now: Instant,
        ) {
            analyticRequire(
                actorType == "GUEST" && actorAccommodationId == accommodationId,
                AnalyticFailureKind.FORBIDDEN,
                "Only a guest of this accommodation can start a service request",
                "ANALYTIC_GUEST_REQUIRED",
            )
            analyticRequire(
                reservationExpiresAt != null && now.isBefore(reservationExpiresAt),
                AnalyticFailureKind.FORBIDDEN,
                "Guest stay is not active",
                "ANALYTIC_STAY_INACTIVE",
            )
        }

        fun rehydrate(events: List<ProcessEvent>): GuestServiceRequestCase? {
            val first = events.firstOrNull() ?: return null
            analyticRequire(
                first.processId == Bpmn.ID && first.elementId == Bpmn.START_SERVICE_NEEDED && first.actorId != null,
                AnalyticFailureKind.INVALID_INPUT,
                "Not a guest service request case",
            )
            val last = events.last()
            val position =
                when {
                    last.lifecycle == PI_ABORT -> GuestServiceRequestPosition.ABORTED

                    last.elementId == Bpmn.BEGIN_REQUEST && last.lifecycle == START -> GuestServiceRequestPosition.ENTERING

                    last.elementId == Bpmn.AWAIT_FIRST_CLAIM -> GuestServiceRequestPosition.AWAITING_FIRST_CLAIM

                    last.elementId == Bpmn.AWAIT_SECOND_CLAIM -> GuestServiceRequestPosition.AWAITING_SECOND_CLAIM

                    last.elementId == Bpmn.RECEPTION_ASSIGN_STAFF &&
                        last.lifecycle == START -> GuestServiceRequestPosition.AWAITING_RECEPTION

                    last.elementId == Bpmn.PERFORM_SERVICE &&
                        last.lifecycle in setOf(START, RESUME, REASSIGN, ProcessLifecycle.OBSERVE) -> GuestServiceRequestPosition.IN_SERVICE

                    last.elementId == Bpmn.PERFORM_SERVICE && last.lifecycle == SUSPEND -> GuestServiceRequestPosition.SUSPENDED

                    last.elementId == Bpmn.END_REQUEST_COMPLETED -> GuestServiceRequestPosition.COMPLETED

                    else -> null
                }
            analyticRequire(position != null, AnalyticFailureKind.CONFLICT, "Process case position is unknown")
            return GuestServiceRequestCase(
                first.accommodationId,
                first.processVersion,
                first.caseId,
                first.actorId!!,
                position!!,
                events.associate { it.elementId to it.elementInstanceId },
            )
        }
    }
}
