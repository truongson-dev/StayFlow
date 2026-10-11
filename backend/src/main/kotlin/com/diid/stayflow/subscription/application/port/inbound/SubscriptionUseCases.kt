package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.SavePaymentQrCommand
import com.diid.stayflow.subscription.application.result.PaymentQrResult
import com.diid.stayflow.subscription.application.result.SubscriptionPlanResult

interface ReadSubscriptionCatalogUseCase {
    fun entitlements(): List<com.diid.stayflow.subscription.application.result.EntitlementDefinitionResult>

    fun catalog(accommodationId: String? = null): List<SubscriptionPlanResult>
}

interface ReadPaymentQrUseCase {
    fun scopes(
        page: Int,
        size: Int,
    ): Map<String, String>

    fun read(agencyId: String?): PaymentQrResult?

    fun forProperty(accommodationId: String): PaymentQrResult?
}

interface ManagePaymentQrUseCase {
    fun save(command: SavePaymentQrCommand): PaymentQrResult

    fun delete(
        agencyId: String?,
        expectedRevision: String,
    )
}
