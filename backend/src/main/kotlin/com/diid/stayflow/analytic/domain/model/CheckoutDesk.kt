package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.CheckoutProcess as Bpmn

/** Money the folio moved since the invoice step was scheduled; [firstAt] and [lastAt] are null when none moved. */
data class CheckoutMoney(
    val collected: Long,
    val transferred: Long,
    val refunded: Long,
    val firstAt: Instant?,
    val lastAt: Instant?,
) {
    val net: Long get() = collected - refunded

    val attributes: Map<String, Any?> get() = mapOf("collected" to collected, "transferred" to transferred, "refunded" to refunded)
}

/**
 * The steps a version 2 checkout case takes at the desk, planned from the events it has so far. A step the case already
 * took, or one that does not follow from where it stands, plans nothing: the facts of the business arrive in whatever
 * order its screens are used and the log only observes them. The times are the moments the people did them: the
 * activity a person does completes when the fact says so; what the business derives later (a payment, a print nobody
 * confirmed) takes the time of the thing that happened, never earlier than the case's last event.
 *
 * ```text
 * opener ─► choice ─► SummarizeCharges ─► PrintInvoiceConfirm ─► Balance ─► payment? ─► ReturnKey ─► FinalizeCheckout ─► end
 *                                              ▲   Quay lại (ATE_ABORT, a screen's report) │
 *                                              └───────────────────────────────────────────┘ (a new instance)
 * ```
 */
class CheckoutDesk(
    private val events: List<ProcessEvent>,
) {
    private fun latest(elementId: String): ProcessEvent? =
        events.lastOrNull { it.elementId == elementId && it.lifecycle in ACTIVITY_LIFECYCLES }

    private fun firstScheduledAt(elementId: String): Instant? =
        events.firstOrNull { it.elementId == elementId && it.lifecycle == SCHEDULE }?.occurredAt

    private fun standing(elementId: String) = latest(elementId)?.lifecycle in STANDING

    private fun done(elementId: String) = latest(elementId)?.lifecycle == COMPLETE

    private val floor: Instant = events.maxOf { it.occurredAt }

    /** The booking and the reservation the case's facts are about, which the folio's movements are read for. */
    val bookingId: String? get() = attribute("booking_id")
    val reservationId: String? get() = attribute("reservation_id")

    /** The room and booking every event of the case is about. */
    val roomAttributes: Map<String, Any?>
        get() =
            listOf("booking_id", "booking_room_id", "room_id", "reservation_id")
                .mapNotNull { key ->
                    attribute(key)?.let { key to it }
                }.toMap()

    private fun attribute(key: String) = events.firstNotNullOfOrNull { it.attributes[key]?.toString() }

    /** Whether the invoice step waits for its person or for its confirmation: the settlement has not been drawn. */
    val invoiceOpen: Boolean get() = standing(Bpmn.PRINT_INVOICE)

    /**
     * When the invoice step first became due, the first time the charges were sent: money moved from then on settles it
     * (Q293), however many times the desk went back and sent the charges again.
     */
    val invoiceDueAt: Instant? get() = firstScheduledAt(Bpmn.PRINT_INVOICE)

    /**
     * The guest began the checkout request and nothing came of it: the guest's step started, not completed, and no other
     * step of the case has happened. Such an attempt belongs to the guest alone; the desk never takes it up.
     */
    val guestAttemptUnconfirmed: Boolean
        get() =
            latest(Bpmn.GUEST_REQUEST_PWA)?.lifecycle == START &&
                events.all { it.elementId in GUEST_ATTEMPT && it.lifecycle != ProcessLifecycle.PI_ABORT }

    /**
     * Ends such an attempt where the guest's step waits: `PI_ABORT` at [at] with the [reason]. Nothing for a case that is
     * not an unconfirmed attempt. A case a screen opened carries no room on its events, so this needs none.
     */
    fun abandonGuestAttempt(
        reason: String,
        actorId: String?,
        at: Instant,
    ): List<ProcessEventDraft> {
        val waiting = latest(Bpmn.GUEST_REQUEST_PWA)?.takeIf { guestAttemptUnconfirmed } ?: return emptyList()
        return listOf(
            ProcessEventDraft(
                waiting.elementId,
                waiting.elementInstanceId,
                ProcessLifecycle.PI_ABORT,
                emptyList(),
                actorId,
                mapOf("reason" to reason),
                at,
            ),
        )
    }

    /** Reception has said who opened it, or the opener is on its way: nothing more to open. */
    private val openerDone get() = OPENERS.any { done(it) }

    /** The opener the screen began (or the guest scheduled), if its completion is still due. */
    private val standingOpener get() = OPENERS.firstOrNull { standing(it) }

    fun openerSteps(
        opening: CheckoutOpening,
        attributes: Map<String, Any?>,
        at: Instant,
    ): List<TimedProcessStep> {
        if (openerDone) return emptyList()
        val task = standingOpener ?: openerOf(opening)
        return listOf(step(task, COMPLETE, at, attributes + ("trigger" to triggerOf(task))))
    }

    /** Reception sent the room to inspection: the opener is done and the housekeeping broadcast goes out. */
    fun inspectionRequested(
        opening: CheckoutOpening,
        attributes: Map<String, Any?>,
        at: Instant,
    ): List<TimedProcessStep> =
        openerSteps(opening, attributes, at) +
            step(Bpmn.BROADCAST_HOUSEKEEPING, COMPLETE, at, attributes + ("inspection_required" to true))

    /** Reception went on without inspecting: the opener is done and the charges summary is due. */
    fun inspectionSkipped(
        opening: CheckoutOpening,
        attributes: Map<String, Any?>,
        at: Instant,
    ): List<TimedProcessStep> =
        openerSteps(opening, attributes, at) +
            step(Bpmn.SUMMARIZE_CHARGES, SCHEDULE, at, attributes + mapOf("inspection_required" to false, "inspection_skipped" to true))

    /**
     * The charges were sent: the summary ends and the invoice step is due. [ahead] when the summary is due in the steps
     * planned just before (the choice not made yet), not yet in the events.
     */
    fun chargesSent(
        attributes: Map<String, Any?>,
        at: Instant,
        ahead: Boolean = false,
    ): List<TimedProcessStep> =
        if (!ahead &&
            !standing(Bpmn.SUMMARIZE_CHARGES)
        ) {
            emptyList()
        } else {
            listOf(
                step(
                    Bpmn.SUMMARIZE_CHARGES,
                    COMPLETE,
                    at,
                    attributes + ("scope" to "booking"),
                    next = Bpmn.PRINT_INVOICE,
                ),
            )
        }

    /**
     * The payment step is shown while the charges summary waits again (the desk went back from payment, left, and the
     * dialog reopened on payment, the charges being recorded): the desk moved on to payment with the charges as they
     * stand, so the summary ends at [at] with the attributes of the charges that were sent, and the invoice step is due.
     * Plans nothing while the charges were never sent: then the payment step is not the next one.
     */
    fun chargesAccepted(at: Instant): List<TimedProcessStep> {
        val sent = events.lastOrNull { it.elementId == Bpmn.SUMMARIZE_CHARGES && it.lifecycle == COMPLETE } ?: return emptyList()
        val waiting = latest(Bpmn.SUMMARIZE_CHARGES)?.lifecycle
        if (waiting !in STANDING) return emptyList()
        return listOfNotNull(
            if (waiting == SCHEDULE) step(Bpmn.SUMMARIZE_CHARGES, START, at, sent.attributes) else null,
            step(Bpmn.SUMMARIZE_CHARGES, COMPLETE, at, sent.attributes, next = Bpmn.PRINT_INVOICE),
        )
    }

    /**
     * The invoice was printed at [printedAt]. The invoice step completes at the first of that print and the first payment
     * since the charges were sent ([firstPaymentAt]); once it completed, a later print or payment draws nothing.
     */
    fun invoicePrinted(
        printedAt: Instant,
        firstPaymentAt: Instant?,
        attributes: Map<String, Any?>,
    ): List<TimedProcessStep> {
        if (!invoiceOpen) return emptyList()
        val at = listOfNotNull(printedAt, firstPaymentAt).min().coerceAtLeast(floor)
        return listOf(step(Bpmn.PRINT_INVOICE, COMPLETE, at, attributes + ("invoice_printed" to true)))
    }

    /**
     * How the folio was settled, as it happened (Q293 = A). The invoice step completes at the print, else at the first
     * payment since the charges were sent, else, when nothing had to be paid, at [tickAt], the moment the desk went on to
     * the key. The balance gateway then takes the branch the money moved decides, the payment task lasts from there to the
     * last movement, and the key is due as soon as the payment merged.
     *
     * ```text
     * transferred > 0 ─► Chuyển công nợ   collected − refunded > 0 ─► Thu tiền   < 0 ─► Hoàn tiền   else ─► nothing to pay
     * ```
     *
     * Plans nothing once the key is due or done: the settlement is drawn only once.
     */
    fun settled(
        money: CheckoutMoney,
        printedAt: Instant?,
        tickAt: Instant,
        attributes: Map<String, Any?>,
    ): List<TimedProcessStep> {
        if (latest(Bpmn.RETURN_KEY) != null) return emptyList()
        val open = invoiceOpen
        if (!open && !done(Bpmn.PRINT_INVOICE)) return emptyList()
        val ceiling = maxOf(tickAt, floor)
        val invoiced =
            if (open) {
                (listOfNotNull(printedAt, money.firstAt).minOrNull() ?: tickAt).coerceIn(floor, ceiling)
            } else {
                events.last { it.elementId == Bpmn.PRINT_INVOICE && it.lifecycle == COMPLETE }.occurredAt
            }
        val moved = attributes + money.attributes
        val steps = mutableListOf<TimedProcessStep>()
        if (open) steps += step(Bpmn.PRINT_INVOICE, COMPLETE, invoiced, moved + ("invoice_printed" to (printedAt != null)))
        val branch =
            when {
                money.transferred > 0 -> Bpmn.TRANSFER_TO_RECEIVABLE
                money.net > 0 -> Bpmn.COLLECT_PAYMENT
                money.net < 0 -> Bpmn.REFUND_PAYMENT
                else -> null
            }
        if (branch == null) {
            steps += step(Bpmn.RETURN_KEY, SCHEDULE, invoiced, moved)
        } else {
            val paid = maxOf(invoiced, money.lastAt ?: invoiced).coerceAtMost(maxOf(invoiced, ceiling))
            steps += step(branch, START, invoiced, moved)
            steps += step(branch, COMPLETE, paid, moved)
        }
        return steps
    }

    /** The key came back at [keyAt]: it is handed back at that moment, and the checkout's last step begins with it. */
    fun keyReturned(
        keyAt: Instant,
        attributes: Map<String, Any?>,
    ): List<TimedProcessStep> {
        if (latest(Bpmn.RETURN_KEY)?.lifecycle !in STANDING) return emptyList()
        val at = keyAt.coerceAtLeast(floor)
        return listOf(
            step(Bpmn.RETURN_KEY, COMPLETE, at, attributes),
            step(Bpmn.FINALIZE_CHECKOUT, START, at, attributes),
        )
    }

    /**
     * The booking checked out at [at]: the finalize ends, the e-invoice draft is requested, the room turns DIRTY and the
     * case ends. Plans nothing for a case that never reached the invoice step.
     */
    fun finalized(
        at: Instant,
        attributes: Map<String, Any?>,
    ): List<TimedProcessStep> =
        if (!standing(Bpmn.FINALIZE_CHECKOUT)) {
            emptyList()
        } else {
            listOf(
                step(Bpmn.FINALIZE_CHECKOUT, COMPLETE, at, attributes),
                step(Bpmn.REQUEST_EINVOICE_DRAFT, COMPLETE, at, attributes),
                step(Bpmn.UPDATE_ROOM_NEED_CLEANING, COMPLETE, at, attributes),
            )
        }

    /**
     * The desk checked this room out alone: the summary ends past the invoice and payment (the folio stays open for the
     * last room), the room turns DIRTY and the case ends.
     */
    fun roomCheckedOut(
        at: Instant,
        attributes: Map<String, Any?>,
        ahead: Boolean = false,
    ): List<TimedProcessStep> =
        if (!ahead && !standing(Bpmn.SUMMARIZE_CHARGES)) {
            emptyList()
        } else {
            listOf(
                step(Bpmn.SUMMARIZE_CHARGES, COMPLETE, at, attributes),
                step(Bpmn.UPDATE_ROOM_NEED_CLEANING, COMPLETE, at, attributes + ("scope" to "room")),
            )
        }

    /** Whether the invoice is done or open and the key has not come into the case yet: the settlement is still to draw. */
    val settlementDue: Boolean get() = latest(Bpmn.RETURN_KEY) == null && (invoiceOpen || done(Bpmn.PRINT_INVOICE))

    private fun step(
        elementId: String,
        lifecycle: ProcessLifecycle,
        at: Instant,
        attributes: Map<String, Any?>,
        next: String? = null,
    ) = TimedProcessStep(ProcessStep(elementId, lifecycle, next, attributes), at)

    private fun triggerOf(task: String) =
        when (task) {
            Bpmn.GUEST_REQUEST_PWA -> CheckoutOpening.GUEST
            Bpmn.RECEPTION_INITIATE -> CheckoutOpening.RECEPTION
            else -> CheckoutOpening.ROOM
        }.code

    private fun openerOf(opening: CheckoutOpening) =
        when (opening) {
            CheckoutOpening.GUEST -> Bpmn.GUEST_REQUEST_PWA
            CheckoutOpening.RECEPTION -> Bpmn.RECEPTION_INITIATE
            CheckoutOpening.ROOM -> Bpmn.RECEPTION_CHECK_OUT_ROOM
        }

    private companion object {
        /** What a case holds while only the guest's request has begun. */
        val GUEST_ATTEMPT = setOf(Bpmn.START_CHECKOUT_REQUEST, Bpmn.TRIGGER, Bpmn.GUEST_REQUEST_PWA)
        val OPENERS = listOf(Bpmn.GUEST_REQUEST_PWA, Bpmn.RECEPTION_INITIATE, Bpmn.RECEPTION_CHECK_OUT_ROOM)
        val STANDING = setOf(SCHEDULE, START)
        val ACTIVITY_LIFECYCLES = setOf(SCHEDULE, START, COMPLETE, ATE_ABORT)
    }
}
