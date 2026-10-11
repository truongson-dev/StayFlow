package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadBookingRoomNightsUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceRoomStays
import com.diid.stayflow.einvoice.domain.service.RoomNight
import com.diid.stayflow.einvoice.domain.service.RoomStay

/** An hourly room is not sold by the night, so it keeps its single folio line. */
class BookingEinvoiceRoomStaysAdapter(
    private val nights: ReadBookingRoomNightsUseCase,
) : EinvoiceRoomStays {
    override fun read(
        accommodationId: String,
        bookingId: String,
    ): List<RoomStay> =
        einvoiceContext {
            nights.execute(accommodationId, bookingId).map { room ->
                RoomStay(
                    room.bookingRoomId,
                    if (room.ratePlan == "HOUR") {
                        emptyList()
                    } else {
                        room.nights.map { RoomNight(it.date, it.amount, it.roomTypeName, it.roomCode) }
                    },
                )
            }
        }
}
