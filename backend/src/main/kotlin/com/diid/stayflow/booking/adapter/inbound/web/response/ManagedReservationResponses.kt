package com.diid.stayflow.booking.adapter.inbound.web.response

import com.diid.stayflow.booking.application.result.ManagedReservationResult
import com.diid.stayflow.booking.application.result.ManagedReservationsResult
import java.time.Instant
import java.time.LocalDate

data class ManagedStayOccupantResponse(
    val identityId: String,
    val guestId: String?,
    val ageGroup: String,
    val isPrimary: Boolean,
    val fullName: String?,
    val erased: Boolean,
)

data class ManagedStayNightResponse(
    val date: LocalDate,
    val amount: Long,
    val roomId: String?,
    val roomTypeId: String?,
)

data class ManagedStayPriceResponse(
    val baseAmount: Long,
    val roomTotal: Long,
    val nights: List<ManagedStayNightResponse>,
)

data class ManagedReservationResponse(
    val id: String,
    val bookingId: String?,
    val code: String,
    val status: String,
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val roomTypeName: String,
    val ratePlan: String?,
    val checkIn: Instant,
    val checkOut: Instant,
    val checkedOutAt: Instant?,
    val overdue: Boolean,
    val occupants: List<ManagedStayOccupantResponse>,
    val price: ManagedStayPriceResponse?,
    val timeZone: String,
    val nativePms: Boolean,
    val checkoutStage: String?,
)

data class ManagedReservationsResponse(
    val items: List<ManagedReservationResponse>,
    val offset: Int,
    val limit: Int,
    val hasNext: Boolean,
    val timeZone: String,
    val nativePms: Boolean,
)

internal fun ManagedReservationResult.managedResponse() =
    ManagedReservationResponse(
        id,
        bookingId,
        code,
        status,
        roomId,
        roomCode,
        roomTypeId,
        roomTypeName,
        ratePlan,
        checkIn,
        checkOut,
        checkedOutAt,
        overdue,
        occupants.map { ManagedStayOccupantResponse(it.identityId, it.guestId, it.ageGroup, it.isPrimary, it.fullName, it.erased) },
        price?.let { price ->
            ManagedStayPriceResponse(
                price.baseAmount,
                price.roomTotal,
                price.nights.map { ManagedStayNightResponse(it.date, it.amount, it.roomId, it.roomTypeId) },
            )
        },
        timeZone,
        nativePms,
        checkoutStage,
    )

internal fun ManagedReservationsResult.managedResponse() =
    ManagedReservationsResponse(
        items.map {
            it.managedResponse()
        },
        offset,
        limit,
        hasNext,
        timeZone,
        nativePms,
    )
