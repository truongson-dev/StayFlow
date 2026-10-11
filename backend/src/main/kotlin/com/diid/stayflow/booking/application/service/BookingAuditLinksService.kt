package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.result.BookingAuditLinksResult
import com.diid.stayflow.booking.application.result.BookingAuditRoomResult
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

class BookingAuditLinksService(
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
) : BookingAuditLinksUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): BookingAuditLinksResult? {
        val booking = bookings.find(accommodationId, bookingId) ?: return null
        val roomIds = bookings.rooms(accommodationId, listOf(bookingId)).mapNotNull { it.roomId }.distinct()
        val roomCodes =
            if (roomIds.isEmpty()) {
                emptyMap()
            } else {
                catalog.rooms(accommodationId, roomIds.toSet()).associate {
                    it.roomId to
                        it.roomCode
                }
            }
        return BookingAuditLinksResult(booking.id, booking.code, roomIds.map { BookingAuditRoomResult(it, roomCodes[it]) })
    }
}
