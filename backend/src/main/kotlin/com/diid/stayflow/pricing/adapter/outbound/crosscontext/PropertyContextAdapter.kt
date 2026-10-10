package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.model.PricingRoomType
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import java.time.ZoneId

class PropertyContextAdapter(
    private val accommodations: ReadAccommodationContextUseCase,
    private val roomTypes: ReadRoomTypeFactsUseCase,
    private val modes: ReadAccommodationPmsModeUseCase,
) : PricingProperties {
    override fun timeZone(accommodationId: String): ZoneId {
        val accommodation =
            pricingContext { accommodations.execute(accommodationId, false) }?.takeIf { it.deletedAt == null } ?: missing()
        return pricingContext { ZoneId.of(accommodation.timeZone) }
    }

    override fun roomTypes(accommodationId: String): List<PricingRoomType> =
        pricingContext { roomTypes.execute(accommodationId) }.map { PricingRoomType(it.id, it.code, it.name, it.isActive) }

    override fun native(accommodationId: String): Boolean = pricingContext { modes.execute(accommodationId).native }
}
