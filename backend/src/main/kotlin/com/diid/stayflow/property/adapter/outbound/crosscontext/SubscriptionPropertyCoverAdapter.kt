package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.outbound.PropertySubscriptionCover
import com.diid.stayflow.subscription.application.command.CoverNewPropertyCommand
import com.diid.stayflow.subscription.application.port.inbound.CoverNewPropertyUseCase

class SubscriptionPropertyCoverAdapter(
    private val subscriptions: CoverNewPropertyUseCase,
) : PropertySubscriptionCover {
    override fun cover(
        ownerId: String,
        accommodationId: String,
    ) = try {
        subscriptions.cover(CoverNewPropertyCommand(ownerId, accommodationId))
    } catch (failure: com.diid.stayflow.subscription.application.result.SubscriptionContextException) {
        throw com.diid.stayflow.property.domain.exception.PropertyFailure(
            failure.code,
            com.diid.stayflow.property.domain.exception.PropertyFailureKind.entries
                .find { it.name == failure.kind }
                ?: com.diid.stayflow.property.domain.exception.PropertyFailureKind.UNAVAILABLE,
            failure.message,
            params = failure.params,
        )
    }
}
