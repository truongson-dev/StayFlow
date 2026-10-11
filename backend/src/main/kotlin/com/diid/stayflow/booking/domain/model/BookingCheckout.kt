package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import java.time.Instant

/** Who started the checkout: the front desk, or the guest from the PWA of its stay. */
enum class CheckoutTrigger {
    RECEPTION,
    GUEST,
}

/** A checkout inspection task as task reports it. */
enum class InspectionStatus {
    PENDING,
    COMPLETED,
    CANCELLED,
}

/**
 * The VAT of one checkout extra line (CO-02). Prices are before VAT and billing adds it per line:
 *
 * ```text
 * HOTEL_RATE ─► the accommodation's tax.vat: minibar water and snacks, laundry, other services (8 % until 31/12/2026)
 * FULL_RATE  ─► 10 % while VAT is on: beer, spirits, tobacco; goods under special consumption tax keep the standard
 *               rate (NQ 204/2025/QH15, NĐ 174/2025/NĐ-CP)
 * NONE       ─► no VAT (KCT): compensation for damage or loss is not a sale (TT 219/2013 Art. 5.2)
 * ```
 */
enum class ExtraVat {
    HOTEL_RATE,
    FULL_RATE,
    NONE,
    ;

    companion object {
        fun parse(
            value: String,
            field: String,
        ): ExtraVat = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown VAT treatment")
    }
}

data class InspectionOutcome(
    val taskId: String,
    val status: InspectionStatus,
    val completedAt: Instant?,
)

/**
 * The checkout workflow of a booking (contract 03 §2 `booking_checkouts`, Q15):
 *
 * ```text
 * initiate ─► inspection: sent and done, or skipped ─► charges (re-recordable) ─► invoice-printed? ─► key-returned ─► finalize
 * ```
 *
 * Whether the rooms are inspected is the receptionist's choice, never a policy: the workflow starts undecided, then the
 * desk sends the rooms to inspection ([inspectionRequired]: their tasks are [inspectionTaskIds]) or skips it
 * ([inspectionSkippedAt]); the first choice stands, so a skipped workflow is not sent afterwards. Only an inspection
 * that was sent and is not completed holds the workflow ([inspected]).
 *
 * Every milestone keeps its first instant except charges, which a re-record moves until the key is returned. `*By`
 * columns hold the actor id (for a guest-initiated workflow, its reservation id).
 */
data class BookingCheckout(
    val id: String,
    val accommodationId: String,
    val bookingId: String,
    val trigger: CheckoutTrigger,
    val inspectionRequired: Boolean,
    val inspectionTaskIds: List<String>,
    val inspectionCompletedAt: Instant?,
    val chargesRecordedAt: Instant?,
    val chargesRecordedBy: String?,
    val invoicePrintedAt: Instant?,
    val invoicePrintedBy: String?,
    val keyReturnedAt: Instant?,
    val keyReturnedBy: String?,
    val finalizedAt: Instant?,
    val finalizedBy: String?,
    val initiatedAt: Instant,
    val initiatedBy: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val inspectionSkippedAt: Instant? = null,
) {
    val finalized get() = finalizedAt != null

    val inspected get() = !inspectionRequired || inspectionCompletedAt != null

    /** The desk has chosen: sent the rooms to inspection, or skipped it. */
    val inspectionDecided get() = inspectionRequired || inspectionSkippedAt != null

    /**
     * The desk sends the rooms to inspection; [taskIds] are the tasks now created for them. A repeat, a workflow already
     * inspected or one already skipped is unchanged (a skipped workflow is not sent afterwards).
     */
    fun inspectionSent(
        taskIds: List<String>,
        now: Instant,
    ): BookingCheckout =
        if (inspectionSkippedAt != null ||
            inspectionRequired
        ) {
            this
        } else {
            copy(inspectionRequired = true, inspectionTaskIds = taskIds, updatedAt = now)
        }

    /**
     * The desk goes on without inspecting, also while a sent inspection is still open (its tasks are then cancelled by
     * the caller). A workflow already inspected or skipped is unchanged.
     */
    fun inspectionSkipped(now: Instant): BookingCheckout =
        if (inspectionSkippedAt != null ||
            inspectionCompletedAt != null
        ) {
            this
        } else {
            copy(inspectionRequired = false, inspectionSkippedAt = now, updatedAt = now)
        }

    /** Tasks recreated by a repeated initiate replace the cancelled ones. */
    fun withInspectionTasks(
        taskIds: List<String>,
        now: Instant,
    ): BookingCheckout = if (taskIds == inspectionTaskIds) this else copy(inspectionTaskIds = taskIds, updatedAt = now)

    /**
     * Records the inspection as done once every task is completed; returns this workflow unchanged while any task is
     * pending or cancelled.
     */
    fun inspectionProgress(
        outcomes: List<InspectionOutcome>,
        now: Instant,
    ): BookingCheckout {
        if (inspected) return this
        val byTask = outcomes.associateBy { it.taskId }
        val done = inspectionTaskIds.map { byTask[it] }
        if (done.any { it == null || it.status != InspectionStatus.COMPLETED }) return this
        val completedAt = done.mapNotNull { it?.completedAt }.maxOrNull() ?: now
        return copy(inspectionCompletedAt = completedAt, updatedAt = now)
    }

    /** `BOOKING_INSPECTION_PENDING` (`params.pending`) until every inspection task is completed. */
    fun requireInspected() {
        if (inspected) return
        conflict("Room inspection is not complete", "BOOKING_INSPECTION_PENDING", mapOf("pending" to inspectionTaskIds.size))
    }

    /** Reception may abandon checkout only before acknowledging the returned key. */
    fun requireCancellable() {
        if (finalized || keyReturnedAt != null) {
            conflict(
                "Checkout can no longer be cancelled",
                "BOOKING_INVALID_STATE",
                mapOf(
                    "status" to if (finalized) BookingStatus.CHECKED_OUT.name else BookingStatus.CHECKED_IN.name,
                    "reason" to if (finalized) "CHECKOUT_FINALIZED" else KEY_RETURNED,
                ),
            )
        }
    }

    /** Charges are re-recordable until the key is returned; each record moves the milestone to the latest one. */
    fun recordCharges(
        actorId: String,
        now: Instant,
    ): BookingCheckout {
        requireInspected()
        if (keyReturnedAt != null) {
            conflict(
                "Charges are closed once the key is returned",
                "BOOKING_INVALID_STATE",
                mapOf(
                    "status" to BookingStatus.CHECKED_IN.name,
                    "reason" to KEY_RETURNED,
                ),
            )
        }
        return inspectionSkipped(now).copy(chargesRecordedAt = now, chargesRecordedBy = actorId, updatedAt = now)
    }

    /** Optional step after the charges; a repeat keeps the first print. */
    fun printInvoice(
        actorId: String,
        now: Instant,
    ): BookingCheckout {
        requireInspected()
        requireCharges()
        if (invoicePrintedAt != null) return this
        return copy(invoicePrintedAt = now, invoicePrintedBy = actorId, updatedAt = now)
    }

    /** Needs the charges and a settled folio (`balance ≤ 0`); a repeat keeps the first return. */
    fun returnKey(
        actorId: String,
        balance: Long,
        now: Instant,
    ): BookingCheckout {
        if (keyReturnedAt != null) return this
        requireInspected()
        requireCharges()
        if (balance > 0) conflict("The folio still has a balance due", "BOOKING_BALANCE_DUE", mapOf("balance" to balance))
        return copy(keyReturnedAt = now, keyReturnedBy = actorId, updatedAt = now)
    }

    /**
     * Needs the key back and a folio at `balance = 0`: a balance due is paid first, an overpayment refunded first
     * (decision B8), because the folio closes here. A repeat keeps the first finalize.
     */
    fun finalize(
        actorId: String,
        balance: Long,
        now: Instant,
    ): BookingCheckout {
        if (finalized) return this
        if (keyReturnedAt == null) conflict("The key has not been returned", "BOOKING_KEY_NOT_RETURNED")
        if (balance > 0) conflict("The folio still has a balance due", "BOOKING_BALANCE_DUE", mapOf("balance" to balance))
        if (balance < 0) conflict("Refund the overpayment before checking out", "BOOKING_REFUND_DUE", mapOf("balance" to balance))
        return copy(finalizedAt = now, finalizedBy = actorId, updatedAt = now)
    }

    private fun requireCharges() {
        if (chargesRecordedAt == null) conflict("Checkout charges are not recorded", "BOOKING_CHARGES_REQUIRED")
    }

    companion object {
        const val KEY_RETURNED = "KEY_RETURNED"

        /** A workflow still undecided about the inspection: no task, nothing skipped. */
        fun start(
            id: String,
            booking: Booking,
            trigger: CheckoutTrigger,
            initiatedBy: String,
            now: Instant,
        ) = BookingCheckout(
            id,
            booking.accommodationId,
            booking.id,
            trigger,
            false,
            emptyList(),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            now,
            initiatedBy,
            now,
            now,
        )
    }
}
