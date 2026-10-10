package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.property.application.port.inbound.MarkRoomDirtyUseCase
import com.diid.stayflow.booking.domain.exception.reservationConflict as conflict

class PropertyRoomCheckoutAdapter(
    private val dirty: MarkRoomDirtyUseCase,
) : ReservationRoomCheckout {
    override fun markDirty(
        accommodationId: String,
        roomId: String,
    ) {
        if (!dirty.execute(accommodationId, roomId)) conflict("Room cannot be marked dirty for checkout")
    }
}
