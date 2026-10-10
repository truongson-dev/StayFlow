package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.REASSIGN
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.RESUME
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SUSPEND
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.WITHDRAW
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.CheckoutProcess as Bpmn

/** Who asked the room to leave: the guest in the PWA, the desk for the whole booking, or the desk for this room alone. */
enum class CheckoutOpening(
    val code: String,
) {
    GUEST("guest"),
    RECEPTION("reception"),
    ROOM("room"),
    ;

    companion object {
        fun parse(code: String?): CheckoutOpening {
            val opening = entries.firstOrNull { it.code == code }
            analyticRequire(opening != null, AnalyticFailureKind.INVALID_INPUT, "Unknown checkout trigger")
            return opening!!
        }
    }
}

/** Progress a checkout inspection task reports into its room's checkout case; any other task step is not drawn. */
enum class CheckoutInspectionStep {
    REMINDED,
    ESCALATED,
    PROCESSING_REMINDED,
    PROCESSING_OVERDUE,
    CLAIMED,
    ASSIGNED,

    /** Reception assigned the inspection before its escalation deadline: the timers it skipped are marked so. */
    DISPATCHED,
    RELEASED,
    REASSIGNED,
    COMPLETED,
    ;

    companion object {
        /** Null for a task step the checkout process does not draw (cancelled, withdrawn, ...). */
        fun parse(code: String): CheckoutInspectionStep? = entries.firstOrNull { it.name.lowercase() == code }
    }
}

enum class CheckoutPosition {
    /** The checkout is open and reception has not yet chosen whether the room is inspected first. */
    AWAITING_CHOICE,
    AWAITING_FIRST,
    AWAITING_SECOND,
    AWAITING_RECEPTION,
    CHECKING,

    /** The housekeeper released the inspection unfinished; the room check waits for the next holder. */
    SUSPENDED,
    SUMMARIZING,
    INVOICING,
    FINALIZING,

    /** Version 2 only: the desk works from the invoice step on, driven by its own reports ([CheckoutDesk]). */
    DESK,
    COMPLETED,
    ABORTED,
    ;

    val inspecting: Boolean get() = this in setOf(AWAITING_FIRST, AWAITING_SECOND, AWAITING_RECEPTION, CHECKING, SUSPENDED)
    val closed: Boolean get() = this == COMPLETED || this == ABORTED
    val open: Boolean get() = !closed
}

/** The departing booking room a checkout case follows; every event carries it. */
data class CheckoutRoom(
    val bookingId: String?,
    val bookingRoomId: String,
    val roomId: String,
) {
    init {
        analyticRequire(
            (bookingId == null || bookingId.isNotBlank()) && bookingRoomId.isNotBlank() && roomId.isNotBlank(),
            AnalyticFailureKind.INVALID_INPUT,
            "Checkout room is incomplete",
        )
    }

    val attributes: Map<String, Any?> get() = mapOf("booking_id" to bookingId, "booking_room_id" to bookingRoomId, "room_id" to roomId)
}

/**
 * How the folio was settled for the invoice: money moved since the invoice step began ([CheckoutCase.invoiceStartedAt]),
 * when the invoice was printed (null: skipped) and when the key came back.
 */
data class CheckoutSettlement(
    val invoicePrintedAt: Instant?,
    val collected: Long,
    val transferred: Long,
    val refunded: Long,
    val lastMovementAt: Instant?,
    val keyReturnedAt: Instant,
) {
    init {
        analyticRequire(
            collected >= 0 && transferred >= 0 && refunded >= 0,
            AnalyticFailureKind.INVALID_INPUT,
            "Money moved is not negative",
        )
    }
}

/**
 * One case of [CheckoutProcess] per departing booking room (BPMN-04), rebuilt from its recorded events. The room's
 * inspection task moves it through the housekeeping lane; the booking's checkout steps move every room case of the
 * booking through the desk lane, each event of a booking-level step carrying `booking_rooms` so the booking is counted
 * once. A step out of position is not drawn; a terminal booking fact aborts a case out of position (`out_of_sync`).
 */
class CheckoutCase private constructor(
    val accommodationId: String,
    val processVersion: Int,
    val caseId: String,
    val room: CheckoutRoom,
    val position: CheckoutPosition,
    /** When its latest event happened: the start of the invoice step while [CheckoutPosition.INVOICING]. */
    val lastAt: Instant,
    private val instances: Map<String, String>,
    /** The element its latest event is about: where the token of a version 2 case waits before the choice and at the desk. */
    private val lastElementId: String,
    /** Whether reception's assignment, scheduled at the escalation, has been started by the person who works it. */
    private val assignStarted: Boolean,
) {
    val invoiceStartedAt: Instant? get() = lastAt.takeIf { position == CheckoutPosition.INVOICING }

    /** Version 2 records the desk's steps at the moments the screens report them; version 1 draws whole stretches at once. */
    val stepTimes: Boolean get() = processVersion >= Bpmn.STEP_TIMES_VERSION

    fun requireAccommodation(accommodationId: String) =
        analyticRequire(
            this.accommodationId == accommodationId,
            AnalyticFailureKind.INVALID_INPUT,
            "Process case does not belong to this request",
        )

    /** The inspection task's progress; a step out of position (late, stray or after reception skipped it) is not drawn. */
    fun inspection(
        step: CheckoutInspectionStep,
        taskId: String,
        actorId: String?,
        staffId: String?,
        previousStaffId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        val path = path(room.attributes + ("task_id" to taskId), now, newInstanceId)
        when (step) {
            CheckoutInspectionStep.PROCESSING_REMINDED, CheckoutInspectionStep.PROCESSING_OVERDUE -> {
                // Reception can already have gone on without the inspection; late steps never reopen that activity.
                if (position != CheckoutPosition.CHECKING) return emptyList()
                path.drafts +=
                    ProcessingSlaObservation.draft(
                        Bpmn.CHECK_ROOM,
                        instances.getValue(Bpmn.CHECK_ROOM),
                        taskId,
                        step == CheckoutInspectionStep.PROCESSING_OVERDUE,
                        staffId,
                    )
            }

            CheckoutInspectionStep.REMINDED -> {
                if (position == CheckoutPosition.AWAITING_FIRST) path.reminded(false)
            }

            CheckoutInspectionStep.ESCALATED -> {
                if (position == CheckoutPosition.AWAITING_FIRST || position == CheckoutPosition.AWAITING_SECOND) path.escalated(false)
            }

            CheckoutInspectionStep.CLAIMED -> {
                when (position) {
                    CheckoutPosition.AWAITING_FIRST -> {
                        path.claimed(
                            Bpmn.ASSIGNED_FIRST,
                            Bpmn.FLOW_FIRST_TO_ASSIGNED,
                            Bpmn.FLOW_ASSIGNED_FIRST_TO_MERGE,
                            actorId,
                        )
                    }

                    CheckoutPosition.AWAITING_SECOND -> {
                        path.claimed(
                            Bpmn.ASSIGNED_SECOND,
                            Bpmn.FLOW_SECOND_TO_ASSIGNED,
                            Bpmn.FLOW_ASSIGNED_SECOND_TO_MERGE,
                            actorId,
                        )
                    }

                    CheckoutPosition.AWAITING_RECEPTION -> {
                        path.assigned(actorId, actorId, mapOf("self_claimed" to true))
                    }

                    CheckoutPosition.SUSPENDED -> {
                        path.transition(Bpmn.CHECK_ROOM, RESUME, actorId)
                    }

                    else -> {
                        Unit
                    }
                }
            }

            CheckoutInspectionStep.ASSIGNED, CheckoutInspectionStep.DISPATCHED -> {
                val early = step == CheckoutInspectionStep.DISPATCHED
                when (position) {
                    CheckoutPosition.AWAITING_FIRST, CheckoutPosition.AWAITING_SECOND -> {
                        path.escalated(early)
                        path.assigned(actorId, staffId)
                    }

                    CheckoutPosition.AWAITING_RECEPTION -> {
                        path.assigned(actorId, staffId)
                    }

                    CheckoutPosition.SUSPENDED -> {
                        path.transition(Bpmn.CHECK_ROOM, REASSIGN, actorId, holders(staffId, previousStaffId))
                        path.transition(Bpmn.CHECK_ROOM, RESUME, staffId)
                    }

                    else -> {
                        Unit
                    }
                }
            }

            CheckoutInspectionStep.RELEASED -> {
                if (position ==
                    CheckoutPosition.CHECKING
                ) {
                    path.transition(Bpmn.CHECK_ROOM, SUSPEND, actorId, holders(null, previousStaffId))
                }
            }

            CheckoutInspectionStep.REASSIGNED -> {
                if (position ==
                    CheckoutPosition.CHECKING
                ) {
                    path.transition(Bpmn.CHECK_ROOM, REASSIGN, actorId, holders(staffId, previousStaffId))
                }
            }

            CheckoutInspectionStep.COMPLETED -> {
                if (position == CheckoutPosition.CHECKING) path.inspected(actorId)
            }
        }
        return path.drafts.map { draft ->
            if (draft.elementId == Bpmn.CHECK_ROOM && (staffId != null || draft.lifecycle == SUSPEND)) {
                draft.copy(attributes = draft.attributes + ("assignee_id" to if (draft.lifecycle == SUSPEND) null else staffId))
            } else {
                draft
            }
        }
    }

    /**
     * The room was inspected before this case could follow it: its inspection task was already completed when the case
     * opened (a checkout started again after a cancel reuses it). Drawn as claimed and checked at once, no actor.
     */
    fun inspectedBefore(
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position != CheckoutPosition.AWAITING_FIRST) return emptyList()
        val path = path(room.attributes + REUSED, now, newInstanceId)
        path.claimed(Bpmn.ASSIGNED_FIRST, Bpmn.FLOW_FIRST_TO_ASSIGNED, Bpmn.FLOW_ASSIGNED_FIRST_TO_MERGE, null)
        path.inspected(null)
        return path.drafts
    }

    /**
     * Reception chose to have the room inspected: the gateway takes "có", the inspection is broadcast to housekeeping and
     * the case waits for the first assignment. Not drawn once the choice is made.
     */
    fun inspectionRequested(
        attributes: Map<String, Any?>,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position != CheckoutPosition.AWAITING_CHOICE) return emptyList()
        requireWholeStretches()
        val path = path(room.attributes + attributes, now, newInstanceId)
        path.inspectionChosen(true, receptionistId)
        path.activity(Bpmn.BROADCAST_HOUSEKEEPING, Bpmn.FLOW_INSPECTION_YES, null)
        path.node(Bpmn.WAIT_FIRST_ASSIGNMENT, Bpmn.FLOW_BROADCAST_TO_FIRST, null)
        return path.drafts
    }

    /**
     * Reception went on without inspecting: the gateway takes "không" and the case goes to the charges summary. An
     * inspection still open is left along the model's own flows, wherever the housekeeping lane stands. Not drawn once the room is
     * past the choice.
     */
    fun inspectionSkipped(
        attributes: Map<String, Any?>,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position != CheckoutPosition.AWAITING_CHOICE && !position.inspecting) return emptyList()
        if (position == CheckoutPosition.AWAITING_CHOICE) requireWholeStretches()
        val path = path(room.attributes + attributes, now, newInstanceId)
        path.skipInspection(position, receptionistId)
        return path.drafts
    }

    /**
     * The first record of the booking's charges; a re-record is not drawn. A room whose inspection was never chosen goes
     * on without one.
     */
    fun chargesRecorded(
        attributes: Map<String, Any?>,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position != CheckoutPosition.SUMMARIZING && position != CheckoutPosition.AWAITING_CHOICE) return emptyList()
        requireWholeStretches()
        val path = path(room.attributes + attributes, now, newInstanceId)
        if (position == CheckoutPosition.AWAITING_CHOICE) path.skipInspection(position, receptionistId)
        path.complete(Bpmn.SUMMARIZE_CHARGES, receptionistId)
        path.node(Bpmn.CHECKOUT_SCOPE, Bpmn.FLOW_SUMMARIZE_TO_SCOPE, receptionistId, mapOf("scope" to "booking"))
        path.start(Bpmn.PRINT_INVOICE, Bpmn.FLOW_SCOPE_BOOKING, receptionistId)
        return path.drafts
    }

    /**
     * The key came back on a settled folio: invoice, payment and key are drawn back-dated to when they happened (see
     * [settle]); the case then waits at finalize. Not drawn out of the invoice step.
     */
    fun keyReturned(
        attributes: Map<String, Any?>,
        settlement: CheckoutSettlement,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position != CheckoutPosition.INVOICING) return emptyList()
        requireWholeStretches()
        val path = path(room.attributes + attributes, now, newInstanceId)
        settle(path, settlement, receptionistId, now)
        return path.drafts
    }

    /**
     * The booking checked out: a settlement the key left pending (a refund due) is drawn first, then the e-invoice draft
     * request, the room turned DIRTY and the end. A case anywhere else is aborted `out_of_sync`.
     */
    fun finalized(
        attributes: Map<String, Any?>,
        settlement: CheckoutSettlement?,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position.closed) return emptyList()
        requireWholeStretches()
        val path = path(room.attributes + attributes, now, newInstanceId)
        if (position == CheckoutPosition.INVOICING && settlement != null) {
            settle(path, settlement, receptionistId, now)
            path.at(now)
        } else if (position != CheckoutPosition.FINALIZING) {
            path.abort(position, REASON_OUT_OF_SYNC, null)
            return path.drafts
        }
        path.complete(Bpmn.FINALIZE_CHECKOUT, receptionistId)
        path.activity(Bpmn.REQUEST_EINVOICE_DRAFT, Bpmn.FLOW_FINALIZE_TO_EINVOICE, null)
        path.node(Bpmn.MERGE_SCOPE, Bpmn.FLOW_EINVOICE_TO_MERGE_SCOPE, null)
        path.cleaned()
        return path.drafts
    }

    /**
     * The desk checked this room out alone (B40): what the room consumed is summarized, the scope gateway takes "trả
     * riêng" past invoice and payment (the folio stays open for the last room), the room turns DIRTY and the case ends.
     * A room whose inspection was never chosen goes on without one; an inspection still drawn open was completed before
     * this case could follow it. A case anywhere else is aborted `out_of_sync`.
     */
    fun roomCheckedOut(
        attributes: Map<String, Any?>,
        receptionistId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position.closed) return emptyList()
        requireWholeStretches()
        val path = path(room.attributes, now, newInstanceId)
        var at = position
        if (at == CheckoutPosition.AWAITING_CHOICE) {
            path.skipInspection(at, receptionistId)
            at = CheckoutPosition.SUMMARIZING
        } else if (at == CheckoutPosition.AWAITING_FIRST) {
            path.claimed(Bpmn.ASSIGNED_FIRST, Bpmn.FLOW_FIRST_TO_ASSIGNED, Bpmn.FLOW_ASSIGNED_FIRST_TO_MERGE, null, REUSED)
            path.inspected(null, REUSED)
            at = CheckoutPosition.SUMMARIZING
        }
        if (at != CheckoutPosition.SUMMARIZING) {
            path.abort(at, REASON_OUT_OF_SYNC, null)
            return path.drafts
        }
        path.complete(Bpmn.SUMMARIZE_CHARGES, receptionistId, attributes)
        path.node(Bpmn.CHECKOUT_SCOPE, Bpmn.FLOW_SUMMARIZE_TO_SCOPE, receptionistId, mapOf("scope" to "room"))
        path.node(Bpmn.MERGE_SCOPE, Bpmn.FLOW_SCOPE_ROOM, null)
        path.cleaned()
        return path.drafts
    }

    /** The checkout stopped before its end: its token is aborted where it waits, for [reason]. A closed case is unchanged. */
    fun abort(
        attributes: Map<String, Any?>,
        reason: String,
        actorId: String?,
        now: Instant,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        if (position.closed) return emptyList()
        val path = path(room.attributes + attributes, now, newInstanceId)
        path.abort(position, reason, actorId)
        return path.drafts
    }

    /**
     * Settlement, as it happened (Q2): the invoice is confirmed when printed (or at the invoice step's start when the
     * desk skipped printing), the balance gateway takes the branch the money moved since that start decides, the payment
     * task lasts until the last movement, and the key is handed back no earlier than the payment.
     *
     * ```text
     * transferred > 0 ─► Chuyển công nợ   collected − refunded > 0 ─► Thu tiền   < 0 ─► Hoàn tiền   else ─► = 0
     * ```
     */
    private fun settle(
        path: Path,
        settlement: CheckoutSettlement,
        receptionistId: String?,
        now: Instant,
    ) {
        val started = invoiceStartedAt ?: now
        val invoiced = (settlement.invoicePrintedAt ?: started).coerceIn(started, maxOf(started, now))
        val paid = maxOf(invoiced, settlement.lastMovementAt ?: invoiced).coerceAtMost(maxOf(invoiced, now))
        val net = settlement.collected - settlement.refunded
        val money =
            mapOf(
                "collected" to settlement.collected,
                "transferred" to settlement.transferred,
                "refunded" to settlement.refunded,
                "invoice_printed" to (settlement.invoicePrintedAt != null),
            )
        path.at(invoiced)
        path.complete(Bpmn.PRINT_INVOICE, receptionistId, money)
        path.node(Bpmn.BALANCE, Bpmn.FLOW_PRINT_TO_BALANCE, receptionistId, money)
        val branch =
            when {
                settlement.transferred > 0 -> Triple(Bpmn.TRANSFER_TO_RECEIVABLE, Bpmn.FLOW_BALANCE_TRANSFER, Bpmn.FLOW_TRANSFER_TO_MERGE)
                net > 0 -> Triple(Bpmn.COLLECT_PAYMENT, Bpmn.FLOW_BALANCE_COLLECT, Bpmn.FLOW_COLLECT_TO_MERGE)
                net < 0 -> Triple(Bpmn.REFUND_PAYMENT, Bpmn.FLOW_BALANCE_REFUND, Bpmn.FLOW_REFUND_TO_MERGE)
                else -> null
            }
        val merged =
            if (branch == null) {
                path.node(Bpmn.MERGE_PAYMENT, Bpmn.FLOW_BALANCE_SETTLED, receptionistId)
                invoiced
            } else {
                path.start(branch.first, branch.second, receptionistId)
                path.at(paid)
                path.complete(branch.first, receptionistId)
                path.node(Bpmn.MERGE_PAYMENT, branch.third, receptionistId)
                paid
            }
        val key = maxOf(merged, settlement.keyReturnedAt).coerceAtMost(maxOf(merged, now))
        path.start(Bpmn.RETURN_KEY, Bpmn.FLOW_MERGE_TO_RETURN_KEY, receptionistId)
        path.at(key)
        path.complete(Bpmn.RETURN_KEY, receptionistId, mapOf("key_returned_before_settlement" to settlement.keyReturnedAt.isBefore(merged)))
        path.start(Bpmn.FINALIZE_CHECKOUT, Bpmn.FLOW_RETURN_KEY_TO_FINALIZE, receptionistId)
    }

    /** Version 1 draws the desk's stretches whole; a version 2 case takes its desk steps from [CheckoutDesk]. */
    private fun requireWholeStretches() =
        analyticRequire(!stepTimes, AnalyticFailureKind.CONFLICT, "A step-timed checkout case takes its desk steps one by one")

    private fun holders(
        staffId: String?,
        previousStaffId: String?,
    ): Map<String, Any?> = listOfNotNull(staffId?.let { "assignee_id" to it }, previousStaffId?.let { "from_staff_id" to it }).toMap()

    private fun path(
        base: Map<String, Any?>,
        now: Instant,
        newInstanceId: () -> String,
    ) = Path(ProcessPath(base, instances.toMutableMap(), newInstanceId, now))

    /** The checkout lanes' recurring fragments on top of [ProcessPath]. */
    private inner class Path(
        private val path: ProcessPath,
    ) {
        val drafts get() = path.drafts
        private var assignOpened = false

        fun at(instant: Instant) = path.at(instant)

        fun node(
            elementId: String,
            flow: String?,
            actorId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) = path.node(elementId, flow, actorId, attributes)

        fun start(
            elementId: String,
            flow: String,
            actorId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) = path.start(elementId, flow, actorId, attributes)

        fun complete(
            elementId: String,
            actorId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) = path.complete(elementId, actorId, attributes)

        fun activity(
            elementId: String,
            flow: String,
            actorId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) = path.activity(elementId, flow, actorId, attributes)

        fun transition(
            elementId: String,
            lifecycle: ProcessLifecycle,
            actorId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) = path.transition(elementId, lifecycle, actorId, attributes)

        /** [skipped] marks a reminder never sent: escalation or reception came first. */
        fun reminded(skipped: Boolean) {
            val attributes = if (skipped) mapOf("reminder_skipped" to true) else emptyMap()
            node(Bpmn.REMINDER_DUE, Bpmn.FLOW_FIRST_TO_REMINDER, null, attributes)
            activity(Bpmn.SEND_REMINDER, Bpmn.FLOW_REMINDER_TO_SEND, null, attributes)
            node(Bpmn.WAIT_SECOND_ASSIGNMENT, Bpmn.FLOW_SEND_TO_SECOND, null, attributes)
        }

        /** From either wait to reception's assignment; [skipped] marks an escalation deadline that never came. */
        fun escalated(skipped: Boolean) {
            if (position == CheckoutPosition.AWAITING_FIRST) reminded(true)
            val attributes = if (skipped) mapOf("escalation_skipped" to true) else emptyMap()
            node(Bpmn.ESCALATION_DUE, Bpmn.FLOW_SECOND_TO_ESCALATION, null, attributes)
            activity(Bpmn.NOTIFY_RECEPTION, Bpmn.FLOW_ESCALATION_TO_NOTIFY, null, attributes)
            if (stepTimes) {
                path.schedule(Bpmn.RECEPTION_ASSIGN, Bpmn.FLOW_NOTIFY_TO_ASSIGN, null)
            } else {
                start(Bpmn.RECEPTION_ASSIGN, Bpmn.FLOW_NOTIFY_TO_ASSIGN, null)
            }
        }

        /**
         * Reception's assignment ends. Version 2 scheduled it at the escalation and has nobody's start for it yet (the
         * assignment screen's own report is a later job), so the assignment starts and completes at this one moment.
         */
        private fun completeAssignment(
            actorId: String?,
            attributes: Map<String, Any?>,
        ) {
            if (stepTimes && !assignStarted && !assignOpened) transition(Bpmn.RECEPTION_ASSIGN, START, actorId)
            assignOpened = true
            complete(Bpmn.RECEPTION_ASSIGN, actorId, attributes)
        }

        fun claimed(
            event: String,
            flow: String,
            merge: String,
            staffId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) {
            node(event, flow, staffId, attributes)
            node(Bpmn.MERGE_ASSIGNMENT, merge, staffId, attributes)
            start(Bpmn.CHECK_ROOM, Bpmn.FLOW_MERGE_TO_CHECK_ROOM, staffId, attributes)
        }

        /** Reception's assignment, completed by [receptionistId] (or the housekeeper who claimed it), "Phân công" taken. */
        fun assigned(
            receptionistId: String?,
            staffId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) {
            val assignee = listOfNotNull(staffId?.let { "assignee_id" to it }).toMap() + attributes
            completeAssignment(receptionistId, assignee)
            node(Bpmn.RECEPTION_DECISION, Bpmn.FLOW_ASSIGN_TO_DECISION, receptionistId, assignee)
            node(Bpmn.MERGE_ASSIGNMENT, Bpmn.FLOW_DECISION_ASSIGN, receptionistId)
            start(Bpmn.CHECK_ROOM, Bpmn.FLOW_MERGE_TO_CHECK_ROOM, staffId)
        }

        fun inspected(
            staffId: String?,
            attributes: Map<String, Any?> = emptyMap(),
        ) {
            complete(Bpmn.CHECK_ROOM, staffId, attributes)
            node(Bpmn.MERGE_INSPECTION, Bpmn.FLOW_CHECK_ROOM_TO_MERGE, staffId, attributes)
            summarizeDue()
        }

        /** The "Kiểm tra phòng?" gateway: reception's answer to whether the room is inspected before the charges. */
        fun inspectionChosen(
            required: Boolean,
            actorId: String?,
        ) = node(Bpmn.INSPECTION_REQUIRED, Bpmn.FLOW_MERGE_TO_INSPECTION_REQUIRED, actorId, mapOf("inspection_required" to required))

        /**
         * The room goes on without an inspection, every time along a flow the checkout model has:
         *
         * ```text
         * the choice itself          ─► "Không" (Flow_31) ─► merge
         * room check open or paused  ─► the activity is withdrawn ─► its flow (Flow_15) ─► merge
         * any wait before the check  ─► the skipped timers and reception's decision (as when reception takes over,
         *                               Flow_33) ─► merge
         * ```
         *
         * The model has no flow from the housekeeping waits to the merge, so the log fills the escalation the timers never
         * reached with `*_skipped` marks (the same drawing as a reception that takes over before its deadline) rather than
         * jumping to the merge from the gateway the sent choice already left. Then the charges summary starts.
         */
        fun skipInspection(
            from: CheckoutPosition,
            receptionistId: String?,
        ) {
            val skipped = mapOf("inspection_skipped" to true)
            when (from) {
                CheckoutPosition.AWAITING_CHOICE -> {
                    inspectionChosen(false, receptionistId)
                    node(Bpmn.MERGE_INSPECTION, Bpmn.FLOW_INSPECTION_NO, receptionistId)
                }

                CheckoutPosition.CHECKING, CheckoutPosition.SUSPENDED -> {
                    transition(Bpmn.CHECK_ROOM, WITHDRAW, receptionistId, mapOf("reason" to REASON_INSPECTION_SKIPPED))
                    node(Bpmn.MERGE_INSPECTION, Bpmn.FLOW_CHECK_ROOM_TO_MERGE, receptionistId, skipped)
                }

                else -> {
                    // Flow_33 is taken on `${deskConfirmed}`.
                    val confirmed = skipped + ("desk_confirmed" to true)
                    if (from != CheckoutPosition.AWAITING_RECEPTION) escalated(true)
                    completeAssignment(receptionistId, confirmed)
                    node(Bpmn.RECEPTION_DECISION, Bpmn.FLOW_ASSIGN_TO_DECISION, receptionistId, confirmed)
                    node(Bpmn.MERGE_INSPECTION, Bpmn.FLOW_DECISION_CONFIRMED, receptionistId, confirmed)
                }
            }
            summarizeDue()
        }

        /**
         * The charges summary is due once the inspection is done or skipped. Version 2 schedules it, for its person to
         * start when they see it; version 1 starts it at once.
         */
        private fun summarizeDue() {
            if (!stepTimes) return start(Bpmn.SUMMARIZE_CHARGES, Bpmn.FLOW_MERGE_TO_SUMMARIZE, null)
            node(Bpmn.MERGE_SUMMARIZE, Bpmn.FLOW_INSPECTION_MERGE_TO_SUMMARIZE_MERGE, null)
            path.schedule(Bpmn.SUMMARIZE_CHARGES, Bpmn.FLOW_MERGE_TO_SUMMARIZE, null)
        }

        /** The room turns DIRTY with its cleaning task, and the case ends. */
        fun cleaned() {
            activity(Bpmn.UPDATE_ROOM_NEED_CLEANING, Bpmn.FLOW_MERGE_SCOPE_TO_CLEANING, null)
            node(Bpmn.END_CHECKOUT, Bpmn.FLOW_CLEANING_TO_END, null)
        }

        /** PI_ABORT names the token where it waits. */
        fun abort(
            at: CheckoutPosition,
            reason: String,
            actorId: String?,
        ) {
            if (at.closed) return
            transition(waitingAt(at), PI_ABORT, actorId, mapOf("reason" to reason))
        }

        /** The element the token waits at in [at]: a waiting event-based gateway, the activity in progress, or the merge it stopped at before the choice. */
        private fun waitingAt(at: CheckoutPosition): String =
            when (at) {
                CheckoutPosition.AWAITING_CHOICE -> if (stepTimes) lastElementId else Bpmn.MERGE_TRIGGER
                CheckoutPosition.AWAITING_FIRST -> Bpmn.WAIT_FIRST_ASSIGNMENT
                CheckoutPosition.AWAITING_SECOND -> Bpmn.WAIT_SECOND_ASSIGNMENT
                CheckoutPosition.AWAITING_RECEPTION -> Bpmn.RECEPTION_ASSIGN
                CheckoutPosition.CHECKING, CheckoutPosition.SUSPENDED -> Bpmn.CHECK_ROOM
                CheckoutPosition.SUMMARIZING -> Bpmn.SUMMARIZE_CHARGES
                CheckoutPosition.INVOICING -> Bpmn.PRINT_INVOICE
                CheckoutPosition.FINALIZING -> Bpmn.FINALIZE_CHECKOUT
                CheckoutPosition.DESK -> lastElementId
                CheckoutPosition.COMPLETED, CheckoutPosition.ABORTED -> error("A closed case waits nowhere")
            }
    }

    companion object {
        /** `reason` of a PI_ABORT: the desk cancelled the booking's checkout (B73). */
        const val REASON_CHECKOUT_CANCELLED = "checkout_cancelled"

        /** `reason` of a PI_ABORT: the desk cancelled the guest's request for this room alone (B73). */
        const val REASON_ROOM_REQUEST_CANCELLED = "room_request_cancelled"

        /** `reason` of a PI_ABORT: the property PMS checked the stay out outside the checkout workflow (Q6). */
        const val REASON_PMS_CHECKOUT = "pms_checkout"

        /** `reason` of a PI_ABORT: the stay ended while the case stood where that end cannot be drawn from. */
        const val REASON_OUT_OF_SYNC = "out_of_sync"

        /** `reason` of a PI_ABORT: the guest dismissed the checkout confirmation without confirming (Q295). */
        const val REASON_GUEST_CANCELLED = "guest_cancelled"

        /** `reason` of a PI_ABORT: the desk opened the checkout while the guest's attempt was never confirmed nor cancelled (Q295). */
        const val REASON_GUEST_UNCONFIRMED = "guest_unconfirmed"

        /** `reason` of a WITHDRAW: reception went on without the inspection it had sent the room to. */
        const val REASON_INSPECTION_SKIPPED = "inspection_skipped"

        private val REUSED = mapOf("reused_inspection" to true)

        /**
         * A room's checkout begins: the trigger lane up to the merge, where the case waits for reception to choose
         * whether the room is inspected ([inspectionRequested] or [inspectionSkipped]). [attributes] (`booking_rooms`)
         * mark an opening of the whole booking.
         */
        fun open(
            room: CheckoutRoom,
            opening: CheckoutOpening,
            actorId: String?,
            now: Instant,
            newInstanceId: () -> String,
            attributes: Map<String, Any?> = emptyMap(),
        ): List<ProcessEventDraft> {
            val path = ProcessPath(room.attributes + attributes, mutableMapOf(), newInstanceId, now)
            val trigger = mapOf("trigger" to opening.code)
            val (task, flow, merge) =
                when (opening) {
                    CheckoutOpening.GUEST -> Triple(Bpmn.GUEST_REQUEST_PWA, Bpmn.FLOW_TRIGGER_GUEST, Bpmn.FLOW_GUEST_TO_MERGE)
                    CheckoutOpening.RECEPTION -> Triple(Bpmn.RECEPTION_INITIATE, Bpmn.FLOW_TRIGGER_RECEPTION, Bpmn.FLOW_RECEPTION_TO_MERGE)
                    CheckoutOpening.ROOM -> Triple(Bpmn.RECEPTION_CHECK_OUT_ROOM, Bpmn.FLOW_TRIGGER_ROOM, Bpmn.FLOW_ROOM_TO_MERGE)
                }
            path.node(Bpmn.START_CHECKOUT_REQUEST, null, actorId, trigger)
            path.node(Bpmn.TRIGGER, Bpmn.FLOW_START_TO_TRIGGER, actorId, trigger)
            path.activity(task, flow, actorId)
            path.node(Bpmn.MERGE_TRIGGER, merge, actorId)
            return path.drafts
        }

        /**
         * A version 2 case's beginning: the start event alone. The opener, the choice and everything after come as the
         * screens and the business report them.
         */
        fun start(
            room: CheckoutRoom,
            actorId: String?,
            now: Instant,
            newInstanceId: () -> String,
            attributes: Map<String, Any?> = emptyMap(),
        ): List<ProcessEventDraft> {
            val path = ProcessPath(room.attributes + attributes, mutableMapOf(), newInstanceId, now)
            path.node(Bpmn.START_CHECKOUT_REQUEST, null, actorId)
            return path.drafts
        }

        /**
         * Null for a case never recorded. A case a screen opened carries only its subject on the start event, so [room]
         * names the departing room when the caller knows it better; otherwise the room comes from the events.
         */
        fun rehydrate(
            events: List<ProcessEvent>,
            room: CheckoutRoom? = null,
        ): CheckoutCase? {
            val first = events.firstOrNull() ?: return null
            analyticRequire(
                first.processId == Bpmn.ID && first.elementId == Bpmn.START_CHECKOUT_REQUEST,
                AnalyticFailureKind.INVALID_INPUT,
                "Not a checkout case",
            )
            val last = events.last()
            val steps = first.processVersion >= Bpmn.STEP_TIMES_VERSION
            val position =
                when {
                    last.lifecycle == PI_ABORT -> {
                        CheckoutPosition.ABORTED
                    }

                    last.elementId == Bpmn.END_CHECKOUT -> {
                        CheckoutPosition.COMPLETED
                    }

                    last.elementId == Bpmn.MERGE_TRIGGER || (steps && last.elementId in BEFORE_CHOICE) -> {
                        CheckoutPosition.AWAITING_CHOICE
                    }

                    last.elementId == Bpmn.WAIT_FIRST_ASSIGNMENT -> {
                        CheckoutPosition.AWAITING_FIRST
                    }

                    last.elementId == Bpmn.WAIT_SECOND_ASSIGNMENT -> {
                        CheckoutPosition.AWAITING_SECOND
                    }

                    last.elementId == Bpmn.RECEPTION_ASSIGN && last.lifecycle in if (steps) setOf(SCHEDULE, START) else setOf(START) -> {
                        CheckoutPosition.AWAITING_RECEPTION
                    }

                    last.elementId == Bpmn.CHECK_ROOM && last.lifecycle in
                        setOf(
                            START,
                            RESUME,
                            REASSIGN,
                            ProcessLifecycle.OBSERVE,
                        )
                    -> {
                        CheckoutPosition.CHECKING
                    }

                    last.elementId == Bpmn.CHECK_ROOM && last.lifecycle == SUSPEND -> {
                        CheckoutPosition.SUSPENDED
                    }

                    last.elementId == Bpmn.SUMMARIZE_CHARGES && last.lifecycle in if (steps) setOf(SCHEDULE, START) else setOf(START) -> {
                        CheckoutPosition.SUMMARIZING
                    }

                    steps -> {
                        CheckoutPosition.DESK
                    }

                    last.elementId == Bpmn.PRINT_INVOICE && last.lifecycle == START -> {
                        CheckoutPosition.INVOICING
                    }

                    last.elementId == Bpmn.FINALIZE_CHECKOUT && last.lifecycle == START -> {
                        CheckoutPosition.FINALIZING
                    }

                    else -> {
                        null
                    }
                }
            analyticRequire(position != null, AnalyticFailureKind.CONFLICT, "Process case position is unknown")

            fun attribute(key: String) = events.firstNotNullOfOrNull { it.attributes[key]?.toString() }
            val departing =
                room ?: CheckoutRoom(
                    attribute("booking_id"),
                    attribute("booking_room_id").orEmpty(),
                    attribute("room_id").orEmpty(),
                )
            return CheckoutCase(
                first.accommodationId,
                first.processVersion,
                first.caseId,
                departing,
                position!!,
                events.maxOf { it.occurredAt },
                events.associate { it.elementId to it.elementInstanceId },
                last.elementId,
                events.lastOrNull { it.elementId == Bpmn.RECEPTION_ASSIGN }?.lifecycle == START,
            )
        }

        /** Where a version 2 case stands until reception chooses about the inspection: the start, the trigger and the opener. */
        private val BEFORE_CHOICE =
            setOf(
                Bpmn.START_CHECKOUT_REQUEST,
                Bpmn.TRIGGER,
                Bpmn.GUEST_REQUEST_PWA,
                Bpmn.RECEPTION_INITIATE,
                Bpmn.RECEPTION_CHECK_OUT_ROOM,
                Bpmn.INSPECTION_REQUIRED,
            )
    }
}
