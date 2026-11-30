package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessFacts
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

class NotificationOwnerAccessContextAdapter(
    private val actors: ReadActorContextUseCase,
    private val properties: ReadAccommodationContextUseCase,
) : NotificationOwnerAccessContext {
    override fun read(
        ownerId: String,
        accommodationId: String,
    ): NotificationOwnerAccessFacts =
        try {
            val actor = actors.execute(ReadActorContextQuery("OWNER", ownerId, null))
            val property = properties.execute(accommodationId)
            NotificationOwnerAccessFacts(
                actor?.active == true,
                property?.ownerId == ownerId,
                property != null && property.status == "active" && property.deletedAt == null,
            )
        } catch (_: RuntimeException) {
            throw NotificationFailure(
                "NOTIFICATION_CONTEXT_UNAVAILABLE",
                NotificationFailureKind.UNAVAILABLE,
                "Owner access is unavailable",
            )
        }
}
