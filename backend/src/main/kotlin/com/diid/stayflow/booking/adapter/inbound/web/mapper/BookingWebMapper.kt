package com.diid.stayflow.booking.adapter.inbound.web.mapper

import com.diid.stayflow.booking.adapter.inbound.web.response.BookerResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingActorResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingDetailResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingEditPreviewResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingFolioResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingOccupantResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingPageResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingRoomResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.BookingSummaryResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckInResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckoutResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckoutWorkflowResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.EarlyCheckInResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.EarlyDepartureResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.GuestCheckoutChatResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.GuestCheckoutProgressResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.GuestCheckoutReceptionistResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.GuestCheckoutResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.LateSurchargeResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.OverdueNightResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.OverdueStayResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.RoomAvailabilityResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.RoomLateSurchargeResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.StayCredentialResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartOutOfOrderResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartReservationHistoryResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartReservationSegmentResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartRoomResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.TapeChartSegmentResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.UnassignedRoomListResponse
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.result.BookingEditPreviewResult
import com.diid.stayflow.booking.application.result.BookingPageResult
import com.diid.stayflow.booking.application.result.BookingRoomResult
import com.diid.stayflow.booking.application.result.BookingSummaryResult
import com.diid.stayflow.booking.application.result.CheckInResult
import com.diid.stayflow.booking.application.result.CheckoutResult
import com.diid.stayflow.booking.application.result.EarlyCheckInResult
import com.diid.stayflow.booking.application.result.GuestCheckoutResult
import com.diid.stayflow.booking.application.result.OverdueStayResult
import com.diid.stayflow.booking.application.result.RoomAvailabilityResult
import com.diid.stayflow.booking.application.result.TapeChartResult
import com.diid.stayflow.booking.application.result.TapeChartSegmentResult
import com.diid.stayflow.booking.application.result.UnassignedRoomListResult
import java.util.Base64

internal fun BookingSummaryResult.response() =
    BookingSummaryResponse(
        id,
        code,
        status,
        source,
        bookerGuestId,
        bookerName,
        checkIn,
        checkOut,
        holdExpiresAt,
        roomCount,
        pendingRoomCount,
        roomsTotal,
        voucherCode,
        version,
        createdAt,
        guestCheckoutRequestedAt,
        overdue,
        stayingGuestName,
        roomCodes,
        bookerErased,
        stayingGuestErased,
    )

internal fun BookingPageResult.response() = BookingPageResponse(items.map { it.response() }, page, size, hasNext)

internal fun BookingRoomResult.response() =
    BookingRoomResponse(
        id,
        roomTypeId,
        roomId,
        roomCode,
        ratePlan,
        baseAmount,
        roomTotal,
        status,
        reservationId,
        checkedInAt,
        checkedOutAt,
        occupants.map { BookingOccupantResponse(it.id, it.guestId, it.fullName, it.ageGroup, it.isPrimary, it.erased) },
        reinstatable,
        checkoutRequestedAt,
        nights,
        stayFrom,
        stayUntil,
        checkInReversible,
    )

internal fun BookingDetailResult.response() =
    BookingDetailResponse(
        id,
        accommodationId,
        code,
        status,
        source,
        BookerResponse(booker.guestId, booker.fullName, booker.phone, booker.erased),
        checkIn,
        checkOut,
        voucherCode,
        holdExpiresAt,
        note,
        cancelReason,
        confirmedAt,
        checkedInAt,
        checkedOutAt,
        cancelledAt,
        noShowAt,
        BookingActorResponse(createdBy.type, createdBy.id),
        version,
        createdAt,
        updatedAt,
        roomsTotal,
        rooms.map { it.response() },
        folio?.let { BookingFolioResponse(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) },
        guestCheckoutRequestedAt,
        depositTarget,
        folioLockedAt,
        reinstatable,
        bookingForOther,
        stayingGuest?.let { BookerResponse(it.guestId, it.fullName, it.phone, it.erased) },
    )

internal fun RoomAvailabilityResult.response() =
    RoomAvailabilityResponse(roomId, roomCode, roomTypeId, statusCode, available, reasons, businessStates)

internal fun TapeChartSegmentResult.response() =
    TapeChartSegmentResponse(
        bookingId,
        bookingRoomId,
        code,
        guestName,
        roomTypeId,
        checkIn,
        checkOut,
        status,
        roomStatus,
        guestNameSource,
        businessStates,
    )

internal fun TapeChartResult.response() =
    TapeChartResponse(
        from,
        to,
        rooms.map { room ->
            TapeChartRoomResponse(
                room.roomId,
                room.roomCode,
                room.roomTypeId,
                room.statusCode,
                room.isActive,
                room.businessStates,
                room.segments.map { it.response() },
                room.outOfOrder.map { TapeChartOutOfOrderResponse(it.from, it.to) },
                room.reservationSegments.map {
                    TapeChartReservationSegmentResponse(
                        it.reservationId,
                        it.code,
                        it.guestName,
                        it.guestNameSource,
                        it.roomTypeId,
                        it.checkIn,
                        it.checkOut,
                        it.status,
                        it.roomStatus,
                        it.overdue,
                        it.historyComplete,
                    )
                },
            )
        },
        unassigned.map { it.response() },
        TapeChartReservationHistoryResponse(reservationHistory.complete, reservationHistory.knownFrom),
    )

internal fun UnassignedRoomListResult.response() = UnassignedRoomListResponse(total, items.map { it.response() })

internal fun CheckInResult.response() =
    CheckInResponse(
        booking.response(),
        guestCredential.let {
            StayCredentialResponse(it.accessToken, it.expiresAt, it.guestUrl, it.reservationId)
        },
    )

internal fun EarlyCheckInResult.response() =
    EarlyCheckInResponse(applicable, tier, scheduledCheckIn, earlyMinutes, amount, autoApplyToFolio)

internal fun CheckoutResult.response() =
    CheckoutResponse(
        bookingId,
        bookingStatus,
        checkout?.let {
            CheckoutWorkflowResponse(
                it.id,
                it.triggerSource,
                it.initiatedAt,
                it.initiatedBy,
                it.inspectionRequired,
                it.inspectionTaskIds,
                it.inspectionCompletedAt,
                it.chargesRecordedAt,
                it.chargesRecordedBy,
                it.invoicePrintedAt,
                it.invoicePrintedBy,
                it.keyReturnedAt,
                it.keyReturnedBy,
                it.finalizedAt,
                it.finalizedBy,
                it.inspectionSkippedAt,
            )
        },
        lateSurcharge?.let { late ->
            LateSurchargeResponse(
                late.tier,
                late.amount,
                late.autoApplyToFolio,
                late.rooms.map { RoomLateSurchargeResponse(it.bookingRoomId, it.roomCode, it.tier, it.amount, it.overdue?.response()) },
            )
        },
        folio?.let { BookingFolioResponse(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) },
        settled,
        earlyDeparture?.let { EarlyDepartureResponse(it.departureDate, it.nights, it.roomTotal, it.adjustedRoomTotal) },
    )

internal fun OverdueStayResult.response() =
    OverdueStayResponse(scheduledCheckOut, departureAt, lateMinutes, lateAmount, nights.map { OverdueNightResponse(it.date, it.amount) })

internal fun GuestCheckoutResult.response() =
    GuestCheckoutResponse(
        initiatedAt,
        triggerSource,
        progress?.let {
            GuestCheckoutProgressResponse(
                it.scope,
                it.inspectionRequired,
                it.inspectionCompletedAt,
                it.chargesRecordedAt,
                it.invoicePrintedAt,
                it.keyReturnedAt,
                it.finalizedAt,
            )
        },
        chat?.let {
            GuestCheckoutChatResponse(
                it.channelId,
                GuestCheckoutReceptionistResponse(it.receptionist.id, it.receptionist.name),
                it.readOnly,
            )
        },
    )

internal fun BookingEditPreviewResult.response() =
    BookingEditPreviewResponse(version, currentTotal, proposedTotal, paid, balance, vat, confirmationToken)
