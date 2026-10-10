package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.staff.application.port.outbound.StaffCapacity
import com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase

class SubscriptionStaffCapacityAdapter(
    private val capacity: EnforceSubscriptionCapacityUseCase,
) : StaffCapacity {
    override fun lock() = capacity.lock()

    override fun verify(accommodationId: String) =
        try {
            capacity.verify(accommodationId)
        } catch (failure: com.diid.stayflow.subscription.application.result.SubscriptionContextException) {
            throw com.diid.stayflow.staff.domain.exception.StaffFailure(
                failure.code,
                com.diid.stayflow.staff.domain.exception.StaffFailureKind.entries
                    .find { it.name == failure.kind }
                    ?: com.diid.stayflow.staff.domain.exception.StaffFailureKind.UNAVAILABLE,
                failure.message,
                failure.params,
            )
        }
}
