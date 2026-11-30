package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** A provider stay in one physical room of the accommodation; a transfer can keep the provider stay identity. */
data class ReservationPmsStay(
    val id: String,
    val accommodationId: String,
    val pmsAccountId: String,
    val pmsBookingId: String,
    val pmsRoomStayId: String,
    val roomId: String,
    val reservationId: String?,
    val cleaningTaskId: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
)
