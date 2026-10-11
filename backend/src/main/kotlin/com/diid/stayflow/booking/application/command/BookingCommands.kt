package com.diid.stayflow.booking.application.command

import java.time.Instant

/** Authenticated caller of the booking HTTP API. */
data class BookingActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** A present PATCH field; `null` [value] clears it. An absent field is a null [FieldPatch]. */
data class FieldPatch<out T>(
    val value: T,
)

/** Booker by contact; guest finds the profile by phone, then email, or creates it. */
data class BookerInput(
    val fullName: String?,
    val phone: String?,
    val email: String?,
)

/** [ratePlan] `HOUR`, `DAY`, `OVERNIGHT` or null (pricing's default: HOUR up to 6 hours, else DAY). */
data class BookingRoomInput(
    val roomTypeId: String?,
    val roomId: String?,
    val ratePlan: String?,
)

/**
 * Exactly one of [bookerGuestId] and [booker]; [status] HOLD (default) or CONFIRMED; [source] defaults to DIRECT.
 * [idempotencyKey] is the client's submission key: the same key and input replays the booking already created.
 */
data class CreateBookingCommand(
    val accommodationId: String,
    val bookerGuestId: String?,
    val booker: BookerInput?,
    val checkIn: Instant?,
    val checkOut: Instant?,
    val source: String?,
    val rooms: List<BookingRoomInput>?,
    val voucherCode: String?,
    val status: String?,
    val note: String?,
    val bookingForOther: Boolean = false,
    val stayingGuestId: String? = null,
    val stayingGuest: BookerInput? = null,
    val idempotencyKey: String,
)

/**
 * Walk-in: CONFIRMED at once, source WALKIN, check-in now, every room READY. [ratePlan] `HOUR`, `DAY` or `OVERNIGHT`
 * prices every room of the walk-in (CI-06); null keeps DAY.
 */
data class CreateWalkInBookingCommand(
    val accommodationId: String,
    val bookerGuestId: String?,
    val booker: BookerInput?,
    val checkOut: Instant?,
    val roomIds: List<String?>?,
    val note: String?,
    val ratePlan: String?,
)

/**
 * One row of the full room list of an edit: [bookingRoomId] keeps an existing PENDING row (its rate plan when
 * [ratePlan] is null), no id adds a row; existing rows left out are cancelled.
 */
data class BookingRoomPatch(
    val bookingRoomId: String?,
    val roomTypeId: String?,
    val roomId: String?,
    val ratePlan: String?,
)

/** Null fields keep their value; [note] and [voucherCode] clear with a present null (fix D4). */
data class UpdateBookingCommand(
    val accommodationId: String,
    val bookingId: String,
    val version: Long?,
    val checkIn: Instant?,
    val checkOut: Instant?,
    val source: String?,
    val note: FieldPatch<String?>?,
    val voucherCode: FieldPatch<String?>?,
    val rooms: List<BookingRoomPatch>?,
    val bookerGuestId: String? = null,
    val booker: BookerInput? = null,
    val bookingForOther: Boolean? = null,
    val stayingGuestId: String? = null,
    val stayingGuest: BookerInput? = null,
    val confirmationToken: String? = null,
)

data class ConfirmBookingCommand(
    val accommodationId: String,
    val bookingId: String,
)

data class ReinstateBookingCommand(
    val accommodationId: String,
    val bookingId: String,
)

/** B79: one NO_SHOW room of a CHECKED_IN booking is expected again. */
data class ReinstateBookingRoomCommand(
    val accommodationId: String,
    val bookingId: String,
    val bookingRoomId: String,
)

data class CancelBookingCommand(
    val accommodationId: String,
    val bookingId: String,
    val reason: String?,
)
