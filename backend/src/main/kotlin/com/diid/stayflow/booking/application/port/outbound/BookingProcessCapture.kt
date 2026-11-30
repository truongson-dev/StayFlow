package com.diid.stayflow.booking.application.port.outbound

import java.time.Instant

/** A guest declaration a room was checked in from, with the server's own stamps of when the desk opened and corrected it. */
data class CheckInDeclarationFact(
    val declaredAt: Instant,
    val deskOpenedAt: Instant?,
    val correctedAt: Instant?,
    val members: Int,
)

/**
 * One committed room check-in. [declarations] are the bound guest declarations, empty when the desk typed the guests;
 * [preArrival] tells a declaration made on an earlier business date; [assignedAtCheckIn] that the desk chose the room
 * at check-in. With [processCaseId] the commit continues the check-in case the receptionist's screen walked, which the
 * first commit binds when it was opened before the people were known.
 */
data class CheckInFact(
    val accommodationId: String,
    val bookingId: String?,
    val bookingRoomId: String,
    val roomId: String,
    val reservationId: String,
    val source: String,
    val staffId: String?,
    val checkedInAt: Instant,
    val declarations: List<CheckInDeclarationFact>,
    val preArrival: Boolean,
    val assignedAtCheckIn: Boolean,
    val adults: Int,
    val children: Int,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
    val processCaseId: String? = null,
    /** The guest declarations that supplied a person of this room, which a case opened for a declaration code follows. */
    val checkinGroupIds: List<String> = emptyList(),
    /** The other rooms of the same commit, when it checks several rooms into one pass of the case. */
    val alongside: List<CheckInRoomFact> = emptyList(),
)

/** A room checked in by the same commit as the room of a [CheckInFact]. */
data class CheckInRoomFact(
    val bookingId: String?,
    val bookingRoomId: String,
    val reservationId: String,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
)

/** The booking checkout facts the checkout process follows. */
enum class CheckoutFactKind(
    val code: String,
) {
    /** Checkout began for the rooms: the guest's request, the desk's checkout of the booking, or of one room alone. */
    OPENED("opened"),

    /** Reception sent the rooms to inspection: the rooms' cases take the inspection path and answer the case each task reports into. */
    INSPECTION_REQUESTED("inspection_requested"),

    /** Reception went on without the inspection, also while a sent one was open. */
    INSPECTION_SKIPPED("inspection_skipped"),

    /** The rooms' reused inspection task was already completed when it was sent. */
    INSPECTED_BEFORE("inspected_before"),

    /** The booking's charges were recorded: every time the desk sends them, also after it went back to change them. */
    CHARGES_RECORDED("charges_recorded"),

    /** The invoice was printed the first time ([CheckoutFact.invoicePrintedAt]). */
    INVOICE_PRINTED("invoice_printed"),
    KEY_RETURNED("key_returned"),
    FINALIZED("finalized"),
    ROOM_CHECKED_OUT("room_checked_out"),
    CANCELLED("cancelled"),
    ROOM_REQUEST_CANCELLED("room_request_cancelled"),

    /** The property PMS checked the stay out outside the checkout workflow. */
    PMS_CHECKED_OUT("pms_checked_out"),
}

/** Who opened a room's checkout. */
enum class CheckoutOpener(
    val code: String,
) {
    GUEST("guest"),
    RECEPTION("reception"),
    ROOM("room"),
}

data class CheckoutRoomFact(
    val bookingRoomId: String,
    val roomId: String,
    val inspectionCompleted: Boolean = false,
)

/**
 * One booking checkout fact for [rooms]. [bookingRooms] is set on the facts about the whole booking: how many rooms its
 * checkout covers. The other fields belong to the kinds that use them (see [CheckoutFactKind]).
 */
data class CheckoutFact(
    val accommodationId: String,
    val bookingId: String?,
    val kind: CheckoutFactKind,
    val rooms: List<CheckoutRoomFact>,
    val actorId: String?,
    val occurredAt: Instant,
    val bookingRooms: Int? = null,
    val opener: CheckoutOpener? = null,
    val balance: Long? = null,
    val invoicePrintedAt: Instant? = null,
    val keyReturnedAt: Instant? = null,
    val lines: Int? = null,
    val extrasTotal: Long? = null,
    val lateSurcharge: Long? = null,
    val reservationId: String? = null,
)

/** The process case a room's checkout reports into; its inspection task carries it. */
data class CheckoutProcessLink(
    val bookingRoomId: String,
    val caseId: String,
)

/**
 * Analytic's BPMN capture of check-in and checkout (BPMN-04), inside the booking transaction: the facts and the process
 * events commit or roll back together. A refused checkout capture fails the booking step. A check-in is done whatever
 * the process log makes of it: a case that cannot take it records nothing and the check-in commits; only a failing
 * infrastructure fails the step. Nothing is captured while the process is not active.
 */
interface BookingProcessCapture {
    fun checkedIn(fact: CheckInFact)

    /** The case each room reports into; a room without one is absent. */
    fun checkout(fact: CheckoutFact): List<CheckoutProcessLink>
}
