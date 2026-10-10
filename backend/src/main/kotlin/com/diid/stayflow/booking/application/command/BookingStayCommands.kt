package com.diid.stayflow.booking.application.command

/**
 * One person of a room check-in: either [identityId] alone (declared in the check-in group of `checkinGroupCode`) or
 * typed data with [ageGroup] (`ADULT` / `CHILD`). Guest validates the personal fields. [guestId] says the person is
 * the guest profile the booking already holds (its staying guest, else its booker); only a booking room check-in
 * accepts it, and a declared person already known as another profile refuses it.
 */
data class CheckInPersonInput(
    val identityId: String?,
    val fullName: String?,
    val dateOfBirth: String?,
    val gender: String?,
    val nationality: String?,
    val documentType: String?,
    val documentNumber: String?,
    val phone: String?,
    val email: String?,
    val address: String?,
    val ageGroup: String?,
    val stayPurpose: String? = null,
    val stayPurposeDetail: String? = null,
    val guestId: String? = null,
)

/**
 * [roomId] null keeps the assigned room; `people[0]` is the primary occupant. [applyEarlySurcharge] answers
 * `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED`.
 */
data class CheckInRoomCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val roomId: String?,
    val people: List<CheckInPersonInput>?,
    val checkinGroupCode: String?,
    val applyEarlySurcharge: Boolean?,
    /** The desk's choice for a group; wins over the declaration's and only counts at the first check-in. */
    val paymentMode: String? = null,
    /** The process case the receptionist's screen walked for this arrival; the commit takes its next steps. */
    val processCaseId: String? = null,
)

/** A checkout step without a body: initiate, the inspection choice, invoice-printed and finalize. */
data class CheckoutStepCommand(
    val accommodationId: String,
    val bookingId: String,
)

/** B73 cancel: the booking's checkout, or with [bookingRoomId] only that room's guest checkout request. */
data class CancelCheckoutCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String? = null,
)

/**
 * [confirmEarlyDeparture] answers `BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED` when the guest leaves a night later than
 * charged, [applyLateSurcharge] `BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED` when the late surcharge changed since the charges
 * (CO-08).
 */
data class ReturnCheckoutKeyCommand(
    val accommodationId: String,
    val bookingId: String,
    val confirmEarlyDeparture: Boolean? = null,
    val applyLateSurcharge: Boolean? = null,
)

/** [vat] is an `ExtraVat` name, `HOTEL_RATE` when absent (CO-02). */
data class CheckoutChargeLineInput(
    val description: String?,
    val quantity: Long?,
    val unitAmount: Long?,
    val vat: String? = null,
    /** The room that consumed the line; the booking checkout of several rooms must name it. */
    val bookingRoomId: String? = null,
)

/**
 * [lines] may be empty (0 VND is a valid record); [applyLateSurcharge] answers `BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED`,
 * [confirmEarlyDeparture] `BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED`.
 */
data class RecordCheckoutChargesCommand(
    val accommodationId: String,
    val bookingId: String,
    val lines: List<CheckoutChargeLineInput>?,
    val applyLateSurcharge: Boolean?,
    val confirmEarlyDeparture: Boolean? = null,
)

/**
 * B40: one in-house room leaves while others stay; [confirmEarlyDeparture] answers its early-departure re-pricing and
 * [applyLateSurcharge] its late check-out surcharge (B74). CO-04: [lines] are the room's EXTRA charges, as at the
 * booking checkout's `charges`.
 */
data class CheckOutRoomCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val confirmEarlyDeparture: Boolean?,
    val applyLateSurcharge: Boolean? = null,
    val lines: List<CheckoutChargeLineInput>? = null,
)

/**
 * CI-05, OPERA Cloud Reverse Check In: the in-house room goes back to Due In; [roomStatus] (`READY` or `DIRTY`) is the
 * housekeeping status its room is given back with.
 */
data class ReverseCheckInCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val roomStatus: String?,
)

/**
 * B39: an in-house room moves to [roomId] for [reason]; [rerate] (another room type only) prices the nights left at
 * the new type, otherwise the rate is kept.
 */
data class MoveRoomCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val roomId: String?,
    val reason: String?,
    val rerate: Boolean?,
)
