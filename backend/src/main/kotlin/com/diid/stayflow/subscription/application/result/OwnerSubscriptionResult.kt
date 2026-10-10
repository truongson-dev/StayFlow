package com.diid.stayflow.subscription.application.result

import java.time.Instant

data class OwnerSubscriptionResult(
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

/**
 * [permissionCodes] is null when the property has no usable subscription: none assigned, or [expired] (then
 * [expiresAt] names the lock instant). Consumers report `SUBSCRIPTION_EXPIRED` instead of `SUBSCRIPTION_REQUIRED`
 * when [expired] is set.
 */
data class PropertyEntitlementsResult(
    val ownerId: String,
    val permissionCodes: Set<String>?,
    val expiresAt: Instant? = null,
    val expired: Boolean = false,
) {
    /** The public prerequisite code a consumer reports when [permissionCodes] is null. */
    val lockCode get() = if (expired) "SUBSCRIPTION_EXPIRED" else "SUBSCRIPTION_REQUIRED"

    /** The problem `params` sent with [lockCode]; see [subscriptionExpiredParams]. */
    val lockParams: Map<String, Any>
        get() = if (expired) subscriptionExpiredParams(requireNotNull(expiresAt)) else emptyMap()
}

/** The problem `params` of every `SUBSCRIPTION_EXPIRED`: `expiresAt` (ISO-8601) names when the plan locked. */
fun subscriptionExpiredParams(expiresAt: Instant): Map<String, Any> = mapOf("expiresAt" to expiresAt.toString())

/** Usage is read with the same authorization as assignments, including when no subscription exists yet. */
data class SubscriptionUsageResult(
    val accommodationId: String,
    val rooms: Int,
    val staff: Int,
)

data class SubscriptionConfigurationResult(
    val subscriptions: List<OwnerSubscriptionResult>,
    val usage: List<SubscriptionUsageResult>,
)
