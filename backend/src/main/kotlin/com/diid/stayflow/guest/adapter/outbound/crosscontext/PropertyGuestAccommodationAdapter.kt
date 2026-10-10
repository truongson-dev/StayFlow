package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import java.time.ZoneId

class PropertyGuestAccommodationAdapter(
    private val properties: ReadAccommodationContextUseCase,
) : GuestAccommodations {
    override fun find(accommodationId: String): GuestAccommodation? =
        properties.execute(accommodationId)?.let {
            GuestAccommodation(it.id, it.deletedAt == null && it.status == ACTIVE, ZoneId.of(it.timeZone), it.name, it.native)
        }

    private companion object {
        const val ACTIVE = "active"
    }
}
