package com.diid.stayflow.billing.application.command

import java.time.Instant

/** Authenticated caller of the billing HTTP API. */
data class BillingActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** Who triggered a system write in another context (check-out clerk, service order author); stored as the line's author. */
data class BillingActorReference(
    val type: String,
    val id: String,
)

data class AdjustFolioCommand(
    val accommodationId: String,
    val bookingId: String,
    val amount: Long,
    val reason: String?,
    val idempotencyKey: String? = null,
    /** The room the correction belongs to; a booking with several rooms must name it. */
    val reservationId: String? = null,
)

data class RecordPaymentCommand(
    val accommodationId: String,
    val bookingId: String,
    val idempotencyKey: String,
    val amount: Long,
    val method: String,
    val reference: String?,
    val note: String?,
)

/** "Chuyển công nợ": settles the folio's whole remaining [amount] with a receivable owed by [partyName]. */
data class TransferToReceivableCommand(
    val accommodationId: String,
    val bookingId: String,
    val idempotencyKey: String,
    val amount: Long,
    val partyName: String?,
    val note: String?,
    val contactName: String? = null,
    val contactPhone: String? = null,
    val contactEmail: String? = null,
)

data class RefundPaymentCommand(
    val accommodationId: String,
    val bookingId: String,
    val idempotencyKey: String,
    val amount: Long,
    val method: String,
    val reason: String?,
    val sourcePaymentId: String? = null,
)

/** Creates the booking's folio; calling it again returns the existing one. */
data class OpenFolioCommand(
    val accommodationId: String,
    val bookingId: String,
)

/** One priced room of the booking; `amount` is its `room_total`. */
data class RoomChargeLine(
    val bookingRoomId: String,
    val description: String,
    val amount: Long,
)

/** The booking's voucher discount as a positive amount; stored as a negative DISCOUNT line. */
data class DiscountChargeLine(
    val description: String,
    val amount: Long,
)

/** Replaces every ROOM and DISCOUNT line while the folio is open; other lines stay. */
data class ReplaceRoomChargesCommand(
    val accommodationId: String,
    val bookingId: String,
    val rooms: List<RoomChargeLine>,
    val discount: DiscountChargeLine?,
)

/**
 * Appends a SURCHARGE, SERVICE, EXTRA or CANCELLATION_FEE line. With a ref (e.g. `EARLY_CHECK_IN` / booking room id,
 * `SERVICE_ORDER` / order id) the line is written once: a repeat returns the stored line. The line carries the
 * accommodation's VAT rate unless it is a fee or [hasVat] is false (items without VAT); [vat], an `ExtraVat` name, sets
 * the VAT of a desk's EXTRA line instead (CO-04: a room leaving alone).
 */
data class PostChargeCommand(
    val accommodationId: String,
    val bookingId: String?,
    val type: String,
    val refType: String?,
    val refId: String?,
    val description: String,
    val quantity: Int,
    val unitAmount: Long,
    val actor: BillingActorReference? = null,
    val hasVat: Boolean = true,
    val vat: String? = null,
    /** Trusted service-order price snapshot; external callers do not supply this field. */
    val fixedVat: CapturedChargeVat? = null,
    /** The consuming stay: selects its folio and allocates the line to it. */
    val reservationId: String? = null,
    /** The room the line belongs to when the booking route posts it; only labels the line, unlike [reservationId]. */
    val originReservationId: String? = null,
)

/**
 * Rewrites the SERVICE line of a service order's items with ([hasVat]) or without VAT; a cancelled order sends
 * `amount = 0`. A null description keeps it. A part the order did not have yet is added.
 */
data class UpdateServiceChargeCommand(
    val accommodationId: String,
    val bookingId: String?,
    val orderId: String,
    val amount: Long,
    val description: String? = null,
    val hasVat: Boolean = true,
    /** The units [amount] is for (a one-item part of the order), so the line reads its real quantity; 1 otherwise. */
    val quantity: Int = 1,
    val fixedVat: CapturedChargeVat? = null,
    val reservationId: String? = null,
)

/** One EXTRA line of a checkout: minibar, damage and the like; [vat] is an `ExtraVat` name (CO-02). */
data class CheckoutExtraLine(
    val description: String,
    val quantity: Int,
    val unitAmount: Long,
    val vat: String = "HOTEL_RATE",
    /** The room that consumed it; a booking with several rooms must name it. */
    val bookingRoomId: String? = null,
)

/** The late check-out surcharge of one booking room leaving at the booking checkout. */
data class CheckoutLateSurchargeLine(
    val bookingRoomId: String,
    val amount: Long,
)

/**
 * Checkout charges of a booking: [extras] become EXTRA lines and every positive one of [lateSurcharges] a SURCHARGE line
 * (ref `LATE_CHECK_OUT` / booking room id); the previous checkout lines of the booking are replaced, other lines stay.
 * [keepExtras] (B73, a cancelled checkout; [extras] empty) keeps the recorded EXTRA lines as ordinary lines instead of
 * removing them. [lateOnly] (CO-08, the late surcharge quoted again at the key; [extras] empty) replaces the surcharges
 * alone and leaves the recorded EXTRA lines as they are.
 */
data class ReplaceCheckoutChargesCommand(
    val accommodationId: String,
    val bookingId: String,
    val extras: List<CheckoutExtraLine>,
    val lateSurcharges: List<CheckoutLateSurchargeLine>,
    val lateSurchargeDescription: String,
    val actor: BillingActorReference? = null,
    val keepExtras: Boolean = false,
    val lateOnly: Boolean = false,
)

/** Check-out: closes the folio when `balance = 0`. */
data class CloseFolioCommand(
    val accommodationId: String,
    val bookingId: String,
)

/**
 * Booking cancellation and no-show: drops the ROOM and DISCOUNT lines; with [keepPaid] the money paid beyond the lines
 * left becomes CANCELLATION_FEE lines, one per room by room price. The folio closes when the balance is then exactly 0.
 */
data class CancelFolioCommand(
    val accommodationId: String,
    val bookingId: String,
    val keepPaid: Boolean,
    val feeDescription: String,
    val actor: BillingActorReference? = null,
)

/**
 * A closed booking owes [amount], the folio's whole balance: it becomes a receivable of its booker, reachable at [phone]
 * and [email]. A part of that contact finance cannot keep is left out. [actor] is null for a job.
 */
data class TransferClosedBalanceCommand(
    val accommodationId: String,
    val bookingId: String,
    val amount: Long,
    val partyName: String,
    val phone: String?,
    val email: String?,
    val actor: BillingActorReference? = null,
)

/**
 * Booking reinstates its no-show posted at [noShowAt]: the money kept for [bookingRoomIds] and for the booking as a whole
 * leaves the folio, with the legacy waivers written since. Rooms given up before the no-show keep theirs.
 */
data class ReinstateFolioCommand(
    val accommodationId: String,
    val bookingId: String,
    val noShowAt: Instant,
    val actor: BillingActorReference?,
    val bookingRoomIds: Set<String>,
)

/** B79: [bookingRoomId] of an in-house booking is reinstated; only its kept money leaves the open folio. */
data class ReinstateFolioRoomCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val noShowAt: Instant,
    val actor: BillingActorReference?,
)

/**
 * The rooms a booking gives up while [remaining] worth of rooms stay. [rooms] maps each given-up room to its price.
 * See `ReadRoomFeesUseCase`.
 */
data class RoomFeesQuery(
    val accommodationId: String,
    val bookingId: String,
    val rooms: Map<String, Long>,
    val remaining: Long,
)

/** Booking reverses the check-in of [bookingRoomId] made at [checkedInAt]; see `ReverseCheckInChargesUseCase`. */
data class ReverseCheckInChargesCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val checkedInAt: Instant,
    val actor: BillingActorReference?,
)

/** A supplied null percent is explicitly exempt; a missing snapshot uses the current policy. */
data class CapturedChargeVat(
    val percent: Int?,
)

/** Internal inventory handoff; callers cannot choose a namespace or raw retry key. */
data class RecordGuestOrderPaymentCommand(
    val accommodationId: String,
    val bookingId: String?,
    val orderId: String,
    val orderCode: String,
    val amount: Long,
    val reservationId: String? = null,
)
