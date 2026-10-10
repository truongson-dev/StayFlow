package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadActiveRoomCountUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestScope
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailureKind
import com.diid.stayflow.subscription.domain.exception.forbidden
import com.diid.stayflow.subscription.domain.exception.missing
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage

class PropertySubscriptionAccessAdapter(
    private val identities: ReadCurrentIdentityUseCase,
    private val accounts: ReadActorContextUseCase,
    private val properties: ReadAccommodationContextUseCase,
    private val memberships: ReadAgencyMemberContextUseCase,
    private val permissions: AuthorizeAdminActionUseCase,
    private val directory: ReadAgencyDirectoryUseCase,
    private val rooms: ReadActiveRoomCountUseCase,
    private val staff: ReadActiveStaffContextUseCase,
    private val entitlementDefinitions: com.diid.stayflow.authorization.application.port.inbound.ReadPermissionCatalogUseCase,
) : SubscriptionAccess {
    override fun requireSelection(
        actor: SubscriptionActor,
        accommodationId: String,
    ) {
        propertyAgency(actor, accommodationId)
        if (actor.type == "AGENCY" &&
            !permissions
                .execute(
                    AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), "admin.client.update"),
                ).allowed
        ) {
            forbidden()
        }
    }

    override fun requestScope(actor: SubscriptionActor) =
        when (actor.type) {
            "OWNER" -> {
                SubscriptionRequestScope(ownerId = actor.id)
            }

            "AGENCY" -> {
                val member = reviewer(actor)
                SubscriptionRequestScope(
                    agencyId = member.organizationId,
                    accommodationIds = member.accommodationIds.takeUnless { member.administrator },
                )
            }

            "ADMIN" -> {
                SubscriptionRequestScope()
            }

            else -> {
                forbidden()
            }
        }

    override fun requireRequestReview(
        actor: SubscriptionActor,
        agencyId: String,
        accommodationIds: Set<String>,
    ) {
        if (actor.type != "AGENCY") forbidden()
        if (reviewer(actor).organizationId != agencyId) missing()
        // The member's property coverage and the hotel's current Agency: a hotel moved to another Agency is not found.
        accommodationIds.sorted().forEach { propertyAgency(actor, it) }
    }

    private fun reviewer(actor: SubscriptionActor) =
        memberships.execute(actor.id)?.takeIf { it.active }?.takeIf {
            permissions
                .execute(
                    AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), REQUEST_REVIEW),
                ).allowed
        } ?: forbidden()

    override fun requirePlanManagement(actor: SubscriptionActor) {
        if (actor.type != "ADMIN") forbidden()
    }

    override fun entitlementCatalog() =
        entitlementDefinitions.execute().map {
            com.diid.stayflow.subscription.application.result
                .EntitlementDefinitionResult(it.code, it.domainCode, it.name, it.description)
        }

    override fun qrScopes(
        actor: SubscriptionActor,
        offset: Int,
        limit: Int,
    ): Map<String, String> {
        if (actor.type == "ADMIN") {
            requireQrRead(actor, null)
            return directory.list(offset, limit)
        }
        if (actor.type == "AGENCY") {
            val member = memberships.execute(actor.id)?.takeIf { it.active } ?: forbidden()
            return if (offset == 0) directory.execute(setOf(member.organizationId)) else emptyMap()
        }
        forbidden()
    }

    override fun current(): SubscriptionActor {
        val actor =
            identities.execute()
                ?: throw SubscriptionFailure("AUTHENTICATION_REQUIRED", SubscriptionFailureKind.UNAUTHENTICATED, "Authentication required")
        if (actor.type !in setOf("OWNER", "AGENCY", "ADMIN") || actor.accommodationId != null) forbidden()
        if (accounts.execute(ReadActorContextQuery(actor.type, actor.id, null))?.active != true) forbidden()
        if (actor.type == "AGENCY" && memberships.execute(actor.id)?.active != true) forbidden()
        return SubscriptionActor(actor.type, actor.id)
    }

    override fun propertyAgency(
        actor: SubscriptionActor,
        accommodationId: String,
    ): String? {
        val property = properties.execute(accommodationId, false)?.takeIf { it.deletedAt == null } ?: missing()
        when (actor.type) {
            "OWNER" -> {
                if (actor.id != property.ownerId) missing()
            }

            "AGENCY" -> {
                val member = memberships.execute(actor.id)?.takeIf { it.active } ?: forbidden()
                if (member.organizationId != property.agencyId ||
                    (!member.administrator && property.id !in member.accommodationIds)
                ) {
                    missing()
                }
                if (!permissions
                        .execute(
                            AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), "admin.client.read"),
                        ).allowed
                ) {
                    forbidden()
                }
            }

            "ADMIN" -> {
                if (!permissions
                        .execute(
                            AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), "admin.client.read"),
                        ).allowed
                ) {
                    forbidden()
                }
            }

            else -> {
                forbidden()
            }
        }
        return property.agencyId
    }

    override fun requireQrManagement(
        actor: SubscriptionActor,
        agencyId: String?,
    ) {
        if (actor.type != "ADMIN") forbidden()
        if (!permissions
                .execute(
                    AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), "admin.agency.update"),
                ).allowed
        ) {
            forbidden()
        }
        if (agencyId != null && directory.execute(setOf(agencyId))[agencyId] == null) missing()
    }

    override fun requireQrRead(
        actor: SubscriptionActor,
        agencyId: String?,
    ) {
        when (actor.type) {
            "ADMIN" -> {
                if (!permissions
                        .execute(
                            AuthorizeAdminActionQuery(AuthorizationActorContext(actor.type, actor.id, null), "admin.agency.read"),
                        ).allowed
                ) {
                    forbidden()
                }
            }

            "AGENCY" -> {
                val member = memberships.execute(actor.id)?.takeIf { it.active } ?: forbidden()
                if (agencyId != member.organizationId) missing()
            }

            else -> {
                forbidden()
            } // Owners must resolve the QR through a property they own.
        }
        if (agencyId != null && directory.execute(setOf(agencyId))[agencyId] == null) missing()
    }

    override fun usage(
        actor: SubscriptionActor,
        accommodationId: String,
    ): SubscriptionPropertyUsage {
        propertyAgency(actor, accommodationId)
        val property = properties.execute(accommodationId)?.takeIf { it.deletedAt == null } ?: missing()
        return SubscriptionPropertyUsage(property.id, property.ownerId, rooms.execute(property.id), staff.execute(property.id).size)
    }

    private companion object {
        /** Owner decision 2026-10-29 (T25): forwarding or rejecting an Owner's plan request is its own grant. */
        const val REQUEST_REVIEW = "admin.subscription.request"
    }
}
