package com.diid.stayflow.booking.application.result

import java.time.Instant
import java.time.LocalDate

data class ReservationOccupantResult(
    val identityId: String,
    val guestId: String?,
    val ageGroup: String,
    val isPrimary: Boolean,
    val fullName: String?,
    /** The occupant's identity data was deleted: told to every viewer, unlike [fullName], which needs permission. */
    val erased: Boolean = false,
)

data class ReservationNightPriceResult(
    val date: LocalDate,
    val amount: Long,
    val roomId: String?,
    val roomTypeId: String?,
)

data class ReservationPriceResult(
    val baseAmount: Long,
    val roomTotal: Long,
    val nights: List<ReservationNightPriceResult>,
)

data class ManagedReservationResult(
    val id: String,
    val bookingId: String?,
    val code: String,
    val status: String,
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val roomTypeName: String,
    /** Null for a group admitted at an external PMS hotel, which keeps no rate plan or price here. */
    val ratePlan: String?,
    val checkIn: Instant,
    val checkOut: Instant,
    val checkedOutAt: Instant?,
    val overdue: Boolean,
    val occupants: List<ReservationOccupantResult>,
    val price: ReservationPriceResult?,
    val timeZone: String,
    val nativePms: Boolean,
    val checkoutStage: String? = null,
)

data class ManagedReservationsResult(
    val items: List<ManagedReservationResult>,
    val offset: Int,
    val limit: Int,
    val hasNext: Boolean,
    val timeZone: String,
    val nativePms: Boolean,
)
