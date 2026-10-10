package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.subscription.application.port.outbound.OwnerProperties

class PropertyOwnerPropertiesAdapter(
    private val properties: ListOwnedAccommodationIdsUseCase,
) : OwnerProperties {
    override fun count(ownerId: String): Int = properties.execute(ownerId, null).size
}
