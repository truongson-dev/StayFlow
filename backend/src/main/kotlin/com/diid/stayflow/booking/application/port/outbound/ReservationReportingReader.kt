package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.model.OccupancyRoom
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import java.time.Instant

/** Reporting projection of admitted, commercially priced stays without booking provenance. */
interface ReservationReportingReader {
    fun activity(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<ReservationReportingRecord>

    fun find(
        accommodationId: String,
        reservationIds: Set<String>,
    ): List<ReservationReportingRecord>

    fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<ReservationReportingRecord>

    /**
     * The walk-in and external stays a desk checked in with no booking, whose actual check-in falls in `[from, until)`,
     * in check-in order. Money-free stays are included: they have no rate plan or price.
     */
    fun deskArrivals(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<DeskArrivalRecord>
}

/** A stay the desk admitted without a booking; [expiresAt] is the planned check-out while [checkedOutAt] is empty. */
data class DeskArrivalRecord(
    val id: String,
    val status: BookingRoomStatus,
    val checkedInAt: Instant,
    val expiresAt: Instant,
    val checkedOutAt: Instant?,
)

data class ReservationReportingRecord(
    val id: String,
    val code: String,
    val roomId: String,
    val roomTypeId: String,
    val ratePlan: RatePlan,
    val status: BookingRoomStatus,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val checkedOutAt: Instant?,
    val roomTotal: Long,
    val pricedDates: List<PricedDate>,
) {
    fun occupancy(rooms: List<OccupancyRoom> = listOf(room())) =
        OccupancyBooking(
            if (status == BookingRoomStatus.CHECKED_OUT) BookingStatus.CHECKED_OUT else BookingStatus.CHECKED_IN,
            checkInAt,
            checkOutAt,
            checkInAt,
            checkedOutAt,
            null,
            null,
            rooms,
        )

    fun room() = OccupancyRoom(status, roomTotal, ratePlan, pricedDates, roomId)

    /** A move preserves the original room/type on nights already consumed. */
    fun byRoomType(): Map<String, OccupancyRoom> =
        if (pricedDates.isEmpty()) {
            mapOf(roomTypeId to room())
        } else {
            pricedDates
                .groupBy { it.roomTypeId ?: roomTypeId }
                .mapValues { (_, dates) -> OccupancyRoom(status, dates.sumOf { it.amount }, ratePlan, dates, roomId) }
        }
}
