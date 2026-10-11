package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAccommodations

class PropertySupportAccommodationsAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val scopes: com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase,
) : SupportAccommodations {
    override fun ownedIds(
        ownerId: String?,
        agencyId: String?,
    ) = scopes.execute(ownerId, agencyId)

    override fun read(
        id: String,
        lock: Boolean,
    ) = properties.execute(id, lock)?.let {
        SupportAccommodation(
            it.id,
            it.ownerId,
            it.agencyId,
            it.deletedAt != null,
            it.timeZone,
            it.name,
        )
    }
}
