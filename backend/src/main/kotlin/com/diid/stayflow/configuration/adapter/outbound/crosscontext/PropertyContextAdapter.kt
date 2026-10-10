package com.diid.stayflow.configuration.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.outbound.ConfigurationProperties
import com.diid.stayflow.configuration.domain.model.ConfigurationScope
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

class PropertyContextAdapter(
    private val properties: ReadAccommodationContextUseCase,
) : ConfigurationProperties {
    override fun find(
        accommodationId: String,
        lock: Boolean,
    ): ConfigurationScope? =
        properties.execute(accommodationId, lock)?.let { ConfigurationScope(it.id, it.ownerId, it.status, it.deletedAt) }
}
