package com.diid.stayflow.booking.application.result

import java.time.Instant
import java.time.LocalDate

/** The guest credential of a new stay, the same fields `POST /api/booking/.../reservations` returns. */
class StayCredentialResult(
    val accessToken: String,
    val expiresAt: Instant,
    val guestUrl: String,
    val reservationId: String,
)

data class CheckInResult(
    val booking: BookingDetailResult,
    val guestCredential: StayCredentialResult,
)

/** `booking_checkouts`; `*By` hold the actor id (a guest-initiated workflow names its reservation). */
data class CheckoutWorkflowResult(
    val id: String,
    val triggerSource: String,
    val initiatedAt: Instant,
    val initiatedBy: String?,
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
    /** When the desk went on without inspecting; with [inspectionRequired] it tells whether the desk has chosen. */
    val inspectionSkippedAt: Instant?,
)

/**
 * Pricing's early check-in quote if the room checked in now: [scheduledCheckIn] is the time it runs from. Not
 * [applicable] (tier NONE, no scheduled time) when the room cannot check in now: no longer PENDING, or the booking not
 * yet at its arrival date (B87) or not open to check-in. A caller without `billing.folio.read` gets a positive [amount]
 * as null (decision I9).
 */
data class EarlyCheckInResult(
    val applicable: Boolean,
    val tier: String,
    val scheduledCheckIn: Instant?,
    val earlyMinutes: Long,
    val amount: Long?,
    val autoApplyToFolio: Boolean,
)

/**
 * Pricing's late check-out quote if the rooms still in house left now: each room owes its own ([rooms]), [tier] is the
 * highest of theirs and [amount] their total. A caller without `billing.folio.read` gets every positive amount as null
 * (decision I9).
 */
data class LateSurchargeResult(
    val tier: String,
    val amount: Long?,
    val autoApplyToFolio: Boolean,
    val rooms: List<RoomLateSurchargeResult> = emptyList(),
)

/**
 * One in-house room's late check-out surcharge; its folio line is SURCHARGE `LATE_CHECK_OUT` / [bookingRoomId]. A DAY or
 * OVERNIGHT room left on past the threshold also owes [overdue] nights, the surcharge then being the lateness after them.
 */
data class RoomLateSurchargeResult(
    val bookingRoomId: String,
    val roomCode: String?,
    val tier: String,
    val amount: Long?,
    val overdue: OverdueStayResult? = null,
)

/**
 * The nights a stay left on past its booked check-out ([scheduledCheckOut]) owes when the guest leaves at [departureAt],
 * each at the price of its date ([OverdueNightResult.amount] null for a caller without `billing.folio.read`, decision
 * I9). [lateMinutes] is the lateness left after the nights, which the late surcharge tier prices at [lateAmount] (the
 * same amount as the room's own `amount`, null for a caller who cannot see money).
 */
data class OverdueStayResult(
    val scheduledCheckOut: java.time.Instant,
    val departureAt: java.time.Instant,
    val lateMinutes: Long,
    val lateAmount: Long?,
    val nights: List<OverdueNightResult>,
)

data class OverdueNightResult(
    val date: java.time.LocalDate,
    val amount: Long?,
)

/**
 * `GET /bookings/{id}/checkout` and every step: [checkout] is null before initiate, [lateSurcharge] null once no room
 * is in house, [folio] null for a caller without `billing.folio.read` (decision I9). [settled] (the folio balance is 0)
 * goes to every caller, so that caller still knows when the payment step is done.
 */
data class CheckoutResult(
    val bookingId: String,
    val bookingStatus: String,
    val checkout: CheckoutWorkflowResult?,
    val lateSurcharge: LateSurchargeResult?,
    val folio: BookingFolioResult?,
    val settled: Boolean,
    val earlyDeparture: EarlyDepartureResult? = null,
)

/**
 * B30: the in-house rooms leaving now drop [nights] priced dates; their price moves from [roomTotal] to
 * [adjustedRoomTotal] (both null for a caller without `billing.folio.read`). Null when leaving now changes nothing.
 */
data class EarlyDepartureResult(
    val departureDate: LocalDate,
    val nights: Int,
    val roomTotal: Long?,
    val adjustedRoomTotal: Long?,
)

data class GuestCheckoutResult(
    val initiatedAt: Instant,
    val triggerSource: String,
    val progress: GuestCheckoutProgressResult? = null,
    val chat: CheckoutChatResult? = null,
)

/** Guest-safe milestones; charges recorded does not mean paid, and invoice printing is optional. */
data class GuestCheckoutProgressResult(
    val scope: String,
    val inspectionRequired: Boolean,
    val inspectionCompletedAt: Instant?,
    val chargesRecordedAt: Instant?,
    val invoicePrintedAt: Instant?,
    val keyReturnedAt: Instant?,
    val finalizedAt: Instant?,
)
