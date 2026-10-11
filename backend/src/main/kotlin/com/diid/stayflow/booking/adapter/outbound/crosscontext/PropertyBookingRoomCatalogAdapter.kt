package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.RoomOutOfOrder
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.application.query.RoomOutOfOrderFactsQuery
import java.time.Instant

class PropertyBookingRoomCatalogAdapter(
    private val rooms: ReadRoomAvailabilityFactsUseCase,
    private val roomTypes: ReadRoomTypeFactsUseCase,
    private val outOfOrder: ReadRoomOutOfOrderFactsUseCase,
) : BookingRoomCatalog {
    override fun rooms(
        accommodationId: String,
        roomIds: Set<String>?,
    ): List<BookableRoom> =
        bookingContext {
            rooms.execute(RoomAvailabilityFactsQuery(accommodationId, roomIds)).map {
                BookableRoom(it.roomId, it.roomCode, it.roomTypeId, it.isActive, it.statusCode)
            }
        }

    override fun roomTypes(accommodationId: String): List<BookableRoomType> =
        bookingContext {
            roomTypes.execute(accommodationId).map {
                BookableRoomType(it.id, it.code, it.name, it.maxAdult, it.maxChildren, it.isActive)
            }
        }

    override fun outOfOrder(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<RoomOutOfOrder> =
        bookingContext {
            outOfOrder.execute(RoomOutOfOrderFactsQuery(accommodationId, from, until)).map {
                RoomOutOfOrder(it.roomId, it.startedAt, it.endedAt)
            }
        }
}
