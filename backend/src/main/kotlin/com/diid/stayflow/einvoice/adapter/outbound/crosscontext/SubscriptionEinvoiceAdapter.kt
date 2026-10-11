package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSubscription
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionEinvoiceAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : EinvoiceSubscription {
    override fun includes(
        accommodationId: String,
        permission: String,
    ): Boolean = einvoiceContext { subscriptions.execute(accommodationId).permissionCodes?.contains(permission) == true }
}
