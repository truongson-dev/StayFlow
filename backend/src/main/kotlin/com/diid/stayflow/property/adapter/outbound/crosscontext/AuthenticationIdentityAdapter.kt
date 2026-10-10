package com.diid.stayflow.property.adapter.outbound.crosscontext
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind

class AuthenticationIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
    private val memberships: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
) : PropertyIdentity {
    override fun current(): PropertyActor {
        val identity =
            identities.execute()
                ?: throw PropertyFailure("AUTHENTICATION_REQUIRED", PropertyFailureKind.UNAUTHENTICATED, "Authentication required")
        val kind =
            when (identity.type) {
                "OWNER" -> PropertyActorKind.OWNER
                "AGENCY" -> PropertyActorKind.AGENCY
                "ADMIN" -> PropertyActorKind.ADMIN
                "STAFF" -> PropertyActorKind.STAFF
                "GUEST" -> PropertyActorKind.GUEST
                else -> throw PropertyFailure("AUTHENTICATION_REQUIRED", PropertyFailureKind.UNAUTHENTICATED, "Authentication required")
            }
        if (identity.id.isBlank() ||
            (
                kind in
                    setOf(
                        PropertyActorKind.OWNER,
                        PropertyActorKind.AGENCY,
                        PropertyActorKind.ADMIN,
                    ) && identity.accommodationId != null
            ) ||
            (
                kind !in setOf(PropertyActorKind.OWNER, PropertyActorKind.AGENCY, PropertyActorKind.ADMIN) &&
                    identity.accommodationId.isNullOrBlank()
            )
        ) {
            throw PropertyFailure("AUTHENTICATION_REQUIRED", PropertyFailureKind.UNAUTHENTICATED, "Authentication required")
        }
        if (kind == PropertyActorKind.AGENCY) {
            val member =
                memberships.execute(identity.id)?.takeIf { it.active }
                    ?: throw PropertyFailure("PERMISSION_DENIED", PropertyFailureKind.FORBIDDEN, "Active Agency membership required")
            return PropertyActor(
                kind,
                identity.id,
                null,
                member.organizationId,
                if (member.administrator) null else member.accommodationIds,
            )
        }
        return PropertyActor(kind, identity.id, identity.accommodationId)
    }
}
