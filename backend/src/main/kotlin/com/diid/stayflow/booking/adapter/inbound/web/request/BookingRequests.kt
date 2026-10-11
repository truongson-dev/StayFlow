package com.diid.stayflow.booking.adapter.inbound.web.request

import com.diid.stayflow.booking.application.command.BookerInput
import com.diid.stayflow.booking.application.command.BookingRoomInput
import com.diid.stayflow.booking.application.command.BookingRoomPatch
import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.command.CheckoutChargeLineInput
import com.diid.stayflow.booking.application.command.FieldPatch
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.Instant

@JsonDeserialize(using = CreateBookingRequestDeserializer::class)
data class CreateBookingRequest(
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
)

@JsonDeserialize(using = WalkInBookingRequestDeserializer::class)
data class WalkInBookingRequest(
    val bookerGuestId: String?,
    val booker: BookerInput?,
    val checkOut: Instant?,
    val roomIds: List<String?>?,
    val note: String?,
    val ratePlan: String?,
)

/** [note] and [voucherCode] are null when absent and hold a null value when sent as `null` (remove). */
@JsonDeserialize(using = UpdateBookingRequestDeserializer::class)
data class UpdateBookingRequest(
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

@JsonDeserialize(using = CancelBookingRequestDeserializer::class)
data class CancelBookingRequest(
    val reason: String?,
)

/**
 * `people[i]` is `{identityId}` of a declared person or typed data with `ageGroup`; `people[0]` is the primary.
 * [applyEarlySurcharge] answers `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED`. [processCaseId] is the check-in process case the
 * screen walked for this arrival, when it walked one.
 */
@JsonDeserialize(using = CheckInRoomRequestDeserializer::class)
data class CheckInRoomRequest(
    val roomId: String?,
    val people: List<CheckInPersonInput>?,
    val checkinGroupCode: String?,
    val applyEarlySurcharge: Boolean?,
    val paymentMode: String? = null,
    val processCaseId: String? = null,
)

@JsonDeserialize(using = RecordCheckoutChargesRequestDeserializer::class)
data class RecordCheckoutChargesRequest(
    val lines: List<CheckoutChargeLineInput>?,
    val applyLateSurcharge: Boolean?,
    val confirmEarlyDeparture: Boolean? = null,
)

@JsonDeserialize(using = CheckOutRoomRequestDeserializer::class)
data class CheckOutRoomRequest(
    val confirmEarlyDeparture: Boolean?,
    val applyLateSurcharge: Boolean? = null,
    val lines: List<CheckoutChargeLineInput>? = null,
)

/** CI-05: `roomStatus` `READY` or `DIRTY`, the housekeeping status the room is given back with. */
@JsonDeserialize(using = ReverseCheckInRequestDeserializer::class)
data class ReverseCheckInRequest(
    val roomStatus: String?,
)

@JsonDeserialize(using = ReturnCheckoutKeyRequestDeserializer::class)
data class ReturnCheckoutKeyRequest(
    val confirmEarlyDeparture: Boolean?,
    val applyLateSurcharge: Boolean? = null,
)

@JsonDeserialize(using = MoveRoomRequestDeserializer::class)
data class MoveRoomRequest(
    val roomId: String?,
    val reason: String?,
    val rerate: Boolean?,
)

@JsonDeserialize(using = ReceiveWalkInRequestDeserializer::class)
data class ReceiveWalkInRequest(
    val booking: WalkInBookingRequest,
    val groupCode: String?,
    val allocations: List<com.diid.stayflow.booking.application.command.WalkInAllocation>?,
    val applyEarlySurcharge: Boolean?,
    val bookerIdentityId: String? = null,
    val paymentMode: String? = null,
    val processCaseId: String? = null,
)
