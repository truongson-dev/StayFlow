package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadActiveRoomCountUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage
import com.diid.stayflow.subscription.domain.exception.missing
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage

class PropertySubscriptionUsageAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val rooms: ReadActiveRoomCountUseCase,
    private val staff: ReadActiveStaffContextUseCase,
) : SubscriptionUsage {
    override fun owner(accommodationId: String): String =
        properties.execute(accommodationId)?.takeIf { it.deletedAt == null }?.ownerId ?: missing()

    override fun read(accommodationId: String): SubscriptionPropertyUsage {
        val property = properties.execute(accommodationId)?.takeIf { it.deletedAt == null } ?: missing()
        return SubscriptionPropertyUsage(property.id, property.ownerId, rooms.execute(property.id), staff.execute(property.id).size)
    }
}
