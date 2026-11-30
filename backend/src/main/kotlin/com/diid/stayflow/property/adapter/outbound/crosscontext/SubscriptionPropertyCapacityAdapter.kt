package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.outbound.PropertyCapacity
import com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase

class SubscriptionPropertyCapacityAdapter(
    private val capacity: EnforceSubscriptionCapacityUseCase,
) : PropertyCapacity {
    override fun lock() = capacity.lock()

    override fun verify(accommodationId: String) =
        try {
            capacity.verify(accommodationId)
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
