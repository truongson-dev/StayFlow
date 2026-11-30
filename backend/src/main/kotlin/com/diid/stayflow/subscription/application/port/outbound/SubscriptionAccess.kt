package com.diid.stayflow.subscription.application.port.outbound

import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage

data class SubscriptionActor(
    val type: String,
    val id: String,
)

/**
 * Which subscription requests an actor may read: an Owner its own, an Agency member its organization's (limited to
 * [accommodationIds] for a member who is not an administrator), the Admin every request (all filters null).
 */
data class SubscriptionRequestScope(
    val ownerId: String? = null,
    val agencyId: String? = null,
    val accommodationIds: Set<String>? = null,
)

interface SubscriptionAccess {
    fun qrScopes(
        actor: SubscriptionActor,
        offset: Int,
        limit: Int,
    ): Map<String, String>

    fun current(): SubscriptionActor

    fun requirePlanManagement(actor: SubscriptionActor)

    fun requireSelection(
        actor: SubscriptionActor,
        accommodationId: String,
    )

    fun entitlementCatalog(): List<com.diid.stayflow.subscription.application.result.EntitlementDefinitionResult>

    fun requireQrManagement(
        actor: SubscriptionActor,
        agencyId: String?,
    )

    fun requireQrRead(
        actor: SubscriptionActor,
        agencyId: String?,
    )

    fun usage(
        actor: SubscriptionActor,
        accommodationId: String,
    ): SubscriptionPropertyUsage

    /** The requests [actor] may read; forbidden for an Agency member without the review permission. */
    fun requestScope(actor: SubscriptionActor): SubscriptionRequestScope

    /**
     * An Agency member may forward or reject a request only for its own organization, with the review permission and
     * access to every property in it; a property another Agency now manages is not found.
     */
    fun requireRequestReview(
        actor: SubscriptionActor,
        agencyId: String,
        accommodationIds: Set<String>,
    )

    fun propertyAgency(
        actor: SubscriptionActor,
        accommodationId: String,
    ): String?
}
