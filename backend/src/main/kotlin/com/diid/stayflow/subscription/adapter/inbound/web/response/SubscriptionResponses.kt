package com.diid.stayflow.subscription.adapter.inbound.web.response

import java.time.Instant

data class SubscriptionPriceResponse(
    val months: Int,
    val amount: Long,
    val currency: String = "VND",
)

data class SubscriptionPlanResponse(
    val versionId: String,
    val code: String,
    val name: String,
    val roomLimit: Int?,
    val staffLimit: Int?,
    val propertyLimit: Int?,
    val prices: List<SubscriptionPriceResponse>,
    val description: String,
    val permissionCodes: Set<String>,
    val revision: Int,
    val available: Boolean,
    val kind: String = "COMBO",
    val componentCodes: Set<String> = emptySet(),
)

data class PaymentQrResponse(
    val scope: String,
    val agencyId: String?,
    val label: String,
    val imageDataUrl: String,
    val revision: String,
    val updatedAt: Instant,
)

data class PaymentQrEnvelope(
    val qr: PaymentQrResponse?,
)

data class SubscriptionFailureResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)

data class PaymentQrScopeResponse(
    val id: String,
    val name: String,
)

data class EntitlementDefinitionResponse(
    val code: String,
    val group: String,
    val name: String,
    val description: String?,
)

data class OwnerSubscriptionResponse(
    val id: String,
    val ownerId: String,
    val planCode: String,
    val revision: String,
    val accommodationIds: Set<String>,
    val contractPropertyLimit: Int?,
    val contractRoomLimit: Int?,
    val contractStaffLimit: Int?,
    val updatedAt: Instant,
    val configured: Boolean = false,
    val optionCodes: Set<String> = emptySet(),
    val months: Int = 1,
    val agreedAmount: Long? = null,
    val effectivePropertyLimit: Int? = null,
    val effectiveRoomLimit: Int? = null,
    val effectiveStaffLimit: Int? = null,
    val startsAt: Instant,
    val expiresAt: Instant,
    val optionQuantities: Map<String, Int> = emptyMap(),
)

data class SubscriptionRequestResponse(
    val id: String,
    val ownerId: String,
    val agencyId: String,
    val accommodationIds: Set<String>,
    val subscriptionId: String?,
    val operation: String,
    val planCode: String,
    val optionCodes: Set<String>,
    val months: Int,
    val quotedAmount: Long,
    val status: String,
    val revision: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val forwardedAt: Instant?,
    val forwardNote: String?,
    val decidedAt: Instant?,
    val rejectReason: String?,
    val agreedAmount: Long?,
    val optionQuantities: Map<String, Int> = emptyMap(),
)

data class SubscriptionRequestPageResponse(
    val items: List<SubscriptionRequestResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class SubscriptionUsageResponse(
    val accommodationId: String,
    val rooms: Int,
    val staff: Int,
)

data class SubscriptionConfigurationResponse(
    val subscriptions: List<OwnerSubscriptionResponse>,
    val usage: List<SubscriptionUsageResponse>,
)
