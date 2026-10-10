package com.diid.stayflow.booking.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate

data class BookingSummaryResponse(
    val id: String,
    val code: String,
    val status: String,
    val source: String,
    val bookerGuestId: String,
    val bookerName: String?,
    val checkIn: Instant,
    val checkOut: Instant,
    val holdExpiresAt: Instant?,
    val roomCount: Int,
    val pendingRoomCount: Int,
    val roomsTotal: Long?,
    val voucherCode: String?,
    val version: Long,
    val createdAt: Instant,
    val guestCheckoutRequestedAt: Instant?,
    val overdue: Boolean,
    val stayingGuestName: String? = null,
    val roomCodes: List<String> = emptyList(),
    val bookerErased: Boolean = false,
    val stayingGuestErased: Boolean = false,
)

data class BookingPageResponse(
    val items: List<BookingSummaryResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class BookingActorResponse(
    val type: String,
    val id: String,
)

data class BookerResponse(
    val guestId: String,
    val fullName: String?,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val phone: String? = null,
    val erased: Boolean = false,
)

data class BookingOccupantResponse(
    val id: String,
    val guestId: String?,
    val fullName: String?,
    val ageGroup: String,
    val isPrimary: Boolean,
    val erased: Boolean = false,
)

data class BookingRoomResponse(
    val id: String,
    val roomTypeId: String,
    val roomId: String?,
    val roomCode: String?,
    val ratePlan: String,
    val baseAmount: Long?,
    val roomTotal: Long?,
    val status: String,
    val reservationId: String?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val occupants: List<BookingOccupantResponse>,
    val reinstatable: Boolean,
    val checkoutRequestedAt: Instant?,
    val nights: Int?,
    val stayFrom: LocalDate?,
    val stayUntil: LocalDate?,
    val checkInReversible: Boolean,
)

data class BookingFolioResponse(
    val folioId: String,
    val status: String,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
)

data class BookingDetailResponse(
    val id: String,
    val accommodationId: String,
    val code: String,
    val status: String,
    val source: String,
    val booker: BookerResponse,
    val checkIn: Instant,
    val checkOut: Instant,
    val voucherCode: String?,
    val holdExpiresAt: Instant?,
    val note: String?,
    val cancelReason: String?,
    val confirmedAt: Instant?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val cancelledAt: Instant?,
    val noShowAt: Instant?,
    val createdBy: BookingActorResponse,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
    val roomsTotal: Long?,
    val rooms: List<BookingRoomResponse>,
    val folio: BookingFolioResponse?,
    val guestCheckoutRequestedAt: Instant?,
    val depositTarget: Long?,
    val folioLockedAt: Instant?,
    val reinstatable: Boolean,
    val bookingForOther: Boolean = false,
    val stayingGuest: BookerResponse? = null,
)

data class RoomAvailabilityResponse(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val statusCode: String,
    val available: Boolean,
    val reasons: List<String>,
    val businessStates: List<String>,
)

data class RoomAvailabilityListResponse(
    val items: List<RoomAvailabilityResponse>,
)

data class TapeChartSegmentResponse(
    val bookingId: String,
    val bookingRoomId: String,
    val code: String,
    val guestName: String?,
    val roomTypeId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    val status: String,
    val roomStatus: String,
    /** OCCUPANT, BOOKER, ANONYMISED or NONE; [guestName] is null for the last two. */
    val guestNameSource: String,
    val businessStates: List<String>,
)

data class TapeChartRoomResponse(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val statusCode: String,
    val isActive: Boolean,
    val businessStates: List<String>,
    val segments: List<TapeChartSegmentResponse>,
    val outOfOrder: List<TapeChartOutOfOrderResponse>,
    val reservationSegments: List<TapeChartReservationSegmentResponse> = emptyList(),
)

/** R5-20: [to] is null while the room is still out of order. */
data class TapeChartOutOfOrderResponse(
    val from: Instant,
    val to: Instant?,
)

data class TapeChartResponse(
    val from: LocalDate,
    val to: LocalDate,
    val rooms: List<TapeChartRoomResponse>,
    val unassigned: List<TapeChartSegmentResponse>,
    val reservationHistory: TapeChartReservationHistoryResponse,
)

/** The rows without a room still to be handled: [items] is capped, [total] counts them all. */
data class UnassignedRoomListResponse(
    val total: Int,
    val items: List<TapeChartSegmentResponse>,
)

/** Clients translate [code] with [params]; [message] is English developer text. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BookingErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)

/** The guest credential of the new stay, as `POST /api/booking/.../reservations` returns it. */
data class StayCredentialResponse(
    val accessToken: String,
    val expiresAt: Instant,
    val guestUrl: String,
    val reservationId: String,
)

data class CheckInResponse(
    val booking: BookingDetailResponse,
    val guestCredential: StayCredentialResponse,
)

data class CheckoutWorkflowResponse(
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
    val inspectionSkippedAt: Instant?,
)

data class EarlyCheckInResponse(
    val applicable: Boolean,
    val tier: String,
    val scheduledCheckIn: Instant?,
    val earlyMinutes: Long,
    val amount: Long?,
    val autoApplyToFolio: Boolean,
)

data class LateSurchargeResponse(
    val tier: String,
    val amount: Long?,
    val autoApplyToFolio: Boolean,
    val rooms: List<RoomLateSurchargeResponse>,
)

data class RoomLateSurchargeResponse(
    val bookingRoomId: String,
    val roomCode: String?,
    val tier: String,
    val amount: Long?,
    /** The nights a nightly stay left on past its check-out owes besides [amount]; absent when it owes none. */
    val overdue: OverdueStayResponse?,
)

/**
 * Nights slept past the booked check-out [scheduledCheckOut] by a guest leaving at [departureAt]; [lateMinutes] is what is
 * left after them, which the late surcharge prices at [lateAmount]. Amounts are null without `billing.folio.read`.
 */
data class OverdueStayResponse(
    val scheduledCheckOut: Instant,
    val departureAt: Instant,
    val lateMinutes: Long,
    val lateAmount: Long?,
    val nights: List<OverdueNightResponse>,
)

/** One overdue night at the price of its date; [amount] is null without `billing.folio.read`. */
data class OverdueNightResponse(
    val date: LocalDate,
    val amount: Long?,
)

data class CheckoutResponse(
    val bookingId: String,
    val bookingStatus: String,
    val checkout: CheckoutWorkflowResponse?,
    val lateSurcharge: LateSurchargeResponse?,
    val folio: BookingFolioResponse?,
    val settled: Boolean,
    val earlyDeparture: EarlyDepartureResponse?,
)

data class EarlyDepartureResponse(
    val departureDate: LocalDate,
    val nights: Int,
    val roomTotal: Long?,
    val adjustedRoomTotal: Long?,
)

data class GuestCheckoutResponse(
    val initiatedAt: Instant,
    val triggerSource: String,
    val progress: GuestCheckoutProgressResponse? = null,
    val chat: GuestCheckoutChatResponse? = null,
)

/** Guest-safe milestones; charges recorded does not mean paid, and invoice printing is optional. */
data class GuestCheckoutProgressResponse(
    val scope: String,
    val inspectionRequired: Boolean,
    val inspectionCompletedAt: Instant?,
    val chargesRecordedAt: Instant?,
    val invoicePrintedAt: Instant?,
    val keyReturnedAt: Instant?,
    val finalizedAt: Instant?,
)

data class GuestCheckoutChatResponse(
    val channelId: String,
    val receptionist: GuestCheckoutReceptionistResponse,
    val readOnly: Boolean,
)

data class GuestCheckoutReceptionistResponse(
    val id: String,
    val name: String,
)

/** Financial projection of an edit, not a posted payment or refund. */
data class BookingEditPreviewResponse(
    val version: Long,
    val currentTotal: Long,
    val proposedTotal: Long,
    val paid: Long,
    val balance: Long,
    val vat: Long,
    val confirmationToken: String,
)
