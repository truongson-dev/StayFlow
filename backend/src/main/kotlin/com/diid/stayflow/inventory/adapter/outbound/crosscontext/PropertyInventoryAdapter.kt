package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.port.outbound.InventoryAccommodations
import com.diid.stayflow.inventory.domain.model.InventoryAccommodation
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import java.time.ZoneId

class PropertyInventoryAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : InventoryAccommodations {
    override fun read(accommodationId: String): InventoryAccommodation =
        inventoryContext {
            val mode = accommodations.execute(accommodationId)
            InventoryAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}
