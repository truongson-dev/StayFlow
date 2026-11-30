package com.diid.stayflow.authorization.application.port.outbound

/** Why a property has no usable plan: the public [code] and the problem `params` explaining it. */
data class PropertySubscriptionLock(
    val code: String,
    val params: Map<String, Any> = emptyMap(),
)

/** One entitlement observation, keeping the enabled permissions and lock reason on the same server instant. */
data class PropertyEntitlementSnapshot(
    val permissionCodes: Set<String>?,
    val lock: PropertySubscriptionLock?,
)

fun interface PropertyEntitlementReader {
    fun snapshot(
        accommodationId: String,
        ownerId: String,
    ): PropertyEntitlementSnapshot {
        val codes = permissionCodes(accommodationId, ownerId)
        return PropertyEntitlementSnapshot(codes, if (codes == null) lock(accommodationId, ownerId) else null)
    }

    /** Null means no usable plan (none assigned or expired); empty means an assigned plan with no enabled features. Both deny operations. */
    fun permissionCodes(
        accommodationId: String,
        ownerId: String,
    ): Set<String>?

    /**
     * Read only after [permissionCodes] returned null: `SUBSCRIPTION_EXPIRED` with `expiresAt` for an expired plan,
     * else `SUBSCRIPTION_REQUIRED`.
     */
    fun lock(
        accommodationId: String,
        ownerId: String,
    ): PropertySubscriptionLock = PropertySubscriptionLock("SUBSCRIPTION_REQUIRED")
}
