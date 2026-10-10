package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import java.time.Instant

/**
 * A persisted departure attempt; the captured room price is restored when the desk cancels it. A money-free stay
 * ([StayKind.priced] false) has no price, so its [originalPrice] is null and it [finish]es without recorded charges.
 *
 * Whether the room is inspected is the receptionist's choice, never a policy: an attempt starts undecided, then the desk
 * sends the room to inspection ([inspectionRequired], the stay's task is [inspectionTaskId]) or skips it
 * ([inspectionSkippedAt]); the first choice stands, so a skipped room is not sent afterwards. Only an inspection that
 * was sent and is still open holds the attempt ([inspectionPending]).
 */
data class ReservationCheckoutIntent(
    val accommodationId: String,
    val reservationId: String,
    val requestedAt: Instant,
    val trigger: CheckoutTrigger,
    val inspectionRequired: Boolean,
    val originalPrice: StayPrice?,
    val inspectionTaskId: String? = null,
    val inspectionCompletedAt: Instant? = null,
    val chargesRecordedAt: Instant? = null,
    val keyReturnedAt: Instant? = null,
    val finalizedAt: Instant? = null,
    val cancelledAt: Instant? = null,
    val inspectionSkippedAt: Instant? = null,
    val reviewNote: String? = null,
    val reviewedAt: Instant? = null,
    val reviewVersion: Long = 0,
) {
    val active get() = finalizedAt == null && cancelledAt == null

    /** Sent to inspection and not completed yet: the only state that stops the desk from moving on. */
    val inspectionPending get() = inspectionRequired && inspectionCompletedAt == null

    /** The desk has chosen: sent the room to inspection, or skipped it. */
    val inspectionDecided get() = inspectionRequired || inspectionSkippedAt != null

    /**
     * The desk sends the room to inspection; [taskId] is the task now created for it. A repeat or a room already
     * skipped is unchanged (a skipped room is not sent afterwards).
     */
    fun inspectionSent(
        taskId: String,
        completedAt: Instant?,
    ): ReservationCheckoutIntent {
        requireActive()
        if (inspectionSkippedAt != null || inspectionRequired) return this
        return copy(inspectionRequired = true, inspectionTaskId = taskId, inspectionCompletedAt = completedAt)
    }

    /**
     * The desk goes on without inspecting, also while a sent inspection is still open (its task is then cancelled by the
     * caller). A room already inspected or skipped is unchanged.
     */
    fun inspectionSkipped(now: Instant): ReservationCheckoutIntent {
        requireActive()
        if (inspectionSkippedAt != null || inspectionCompletedAt != null) return this
        return copy(inspectionRequired = false, inspectionTaskId = null, inspectionSkippedAt = now)
    }

    fun inspected(
        taskId: String,
        completedAt: Instant?,
    ): ReservationCheckoutIntent {
        requireActive()
        if (inspectionSkippedAt != null) return this
        return copy(inspectionTaskId = taskId, inspectionCompletedAt = completedAt ?: inspectionCompletedAt)
    }

    fun reviewed(
        note: String,
        expectedVersion: Long?,
        now: Instant,
    ): ReservationCheckoutIntent {
        requireActive()
        if (expectedVersion != null && expectedVersion < 0) invalidField("expectedReviewVersion", "Version must be nonnegative")
        if (expectedVersion != reviewVersion) conflict("Checkout review changed; reload before saving", "BOOKING_CONFLICT")
        val reason = note.trim()
        if (reason.isEmpty() ||
            reason.length > 500
        ) {
            invalidField("reviewNote", "Use 1 to 500 characters")
        }
        if (inspectionPending) conflict("Inspection is incomplete", "RESERVATION_INSPECTION_PENDING")
        return copy(reviewNote = reason, reviewedAt = now, reviewVersion = Math.addExact(reviewVersion, 1))
    }

    /** The stay's charges are on its folio; a money-free attempt has none to record. */
    val moneyFree get() = originalPrice == null

    fun priced(now: Instant): ReservationCheckoutIntent {
        requireActive()
        check(!moneyFree) { "A money-free checkout records no charges" }
        return if (chargesRecordedAt == null) copy(chargesRecordedAt = now) else this
    }

    fun finish(now: Instant): ReservationCheckoutIntent {
        if (finalizedAt != null) return this
        requireActive()
        if (inspectionPending) conflict("Inspection is incomplete", "RESERVATION_INSPECTION_PENDING")
        if (!moneyFree && chargesRecordedAt == null) conflict("Charges have not been recorded", "RESERVATION_CHARGES_PENDING")
        return copy(keyReturnedAt = now, finalizedAt = now)
    }

    /**
     * The property PMS checked the room out before the desk finished (T11): the attempt ends with the stay at whatever
     * step it reached, without a key return or charges.
     */
    fun endedByPms(now: Instant): ReservationCheckoutIntent = if (active) copy(finalizedAt = now) else this

    fun cancel(now: Instant): ReservationCheckoutIntent {
        if (cancelledAt != null) return this
        requireActive()
        return copy(cancelledAt = now)
    }

    private fun requireActive() {
        if (!active) conflict("Checkout attempt is no longer active", "RESERVATION_CHECKOUT_NOT_ACTIVE")
    }
}
