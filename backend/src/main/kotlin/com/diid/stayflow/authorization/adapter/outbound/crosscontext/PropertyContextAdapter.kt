package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

class PropertyContextAdapter(
    private val reader: ReadAccommodationContextUseCase,
) : PropertyContextReader {
    override fun find(
        accommodationId: String,
        lock: Boolean,
    ): AuthorizationPropertyContext? =
        reader.execute(accommodationId, lock)?.let {
            AuthorizationPropertyContext(
                id = it.id,
                ownerId = it.ownerId,
                availableToStaff = it.status == "active" && it.deletedAt == null,
                visible = it.deletedAt == null,
            )
        }
}
