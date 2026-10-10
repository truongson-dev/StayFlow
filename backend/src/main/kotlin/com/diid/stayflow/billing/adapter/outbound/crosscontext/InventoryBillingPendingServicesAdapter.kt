package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.billing.application.port.outbound.PendingServiceEffects
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceAccountReadinessUseCase
import com.diid.stayflow.inventory.application.query.ServiceAccountReadinessQuery
import com.diid.stayflow.inventory.application.result.InventoryOperationException

class InventoryBillingPendingServicesAdapter(
    private val services: ReadServiceAccountReadinessUseCase,
) : BillingPendingServices {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): PendingServiceEffects =
        billingContext {
            try {
                val result = services.execute(ServiceAccountReadinessQuery(accommodationId, reservationIds, bookingIds))
                PendingServiceEffects(result.openOrderCodes, result.pendingCashAmount)
            } catch (failure: InventoryOperationException) {
                throw BillingOperationException(
                    failure.code,
                    BillingOperationFailureKind.valueOf(failure.kind.name),
                    failure.message ?: failure.code,
                    failure.params,
                )
            }
        }
}
