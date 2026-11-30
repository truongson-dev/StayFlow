package com.diid.stayflow.property.adapter.outbound.crosscontext
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.forbidden
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind

class AuthorizationPermissionAdapter(
    private val authorize: AuthorizeActionUseCase,
    private val admin: com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase,
    private val administrators: AuthorizeTenantAdministrationUseCase,
) : PropertyAuthorization {
    override fun requireCapability(
        actor: PropertyActor,
        accommodationId: String?,
        capability: PropertyCapability,
        lock: Boolean,
    ) {
        if (actor.kind in setOf(PropertyActorKind.AGENCY, PropertyActorKind.ADMIN)) {
            if (actor.accommodationId != null) forbidden()
            val code =
                when (capability) {
                    PropertyCapability.ACCOMMODATION_READ -> "admin.client.read"
                    PropertyCapability.ACCOMMODATION_CREATE -> "admin.client.create"
                    PropertyCapability.ACCOMMODATION_UPDATE -> "admin.client.update"
                    PropertyCapability.ACCOMMODATION_SUSPEND, PropertyCapability.ACCOMMODATION_RESUME -> "admin.client.status"
                    else -> forbidden()
                }
            val result =
                admin.execute(
                    com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery(
                        AuthorizationActorContext(actor.kind.name, actor.id, null),
                        code,
                        lock,
                    ),
                )
            if (!result.allowed) forbidden()
            return
        }
        val actorContext = AuthorizationActorContext(actorCode(actor.kind), actor.id, actor.accommodationId)
        val result =
            if (capability == PropertyCapability.TENANT_ADMINISTER) {
                administrators.execute(AuthorizeTenantAdministrationQuery(actorContext, requireNotNull(accommodationId), lock))
            } else {
                authorize.execute(AuthorizeActionQuery(actorContext, permissionCode(capability), accommodationId, lock))
            }
        if (!result.allowed) {
            val kind =
                when (result.failureKind) {
                    "UNAUTHENTICATED" -> PropertyFailureKind.UNAUTHENTICATED
                    "NOT_FOUND" -> PropertyFailureKind.NOT_FOUND
                    "INVALID_INPUT" -> PropertyFailureKind.INVALID_INPUT
                    "CONFLICT" -> PropertyFailureKind.CONFLICT
                    else -> PropertyFailureKind.FORBIDDEN
                }
            val code =
                when (kind) {
                    PropertyFailureKind.UNAUTHENTICATED -> "AUTHENTICATION_REQUIRED"
                    PropertyFailureKind.NOT_FOUND -> "PROPERTY_NOT_FOUND"
                    PropertyFailureKind.INVALID_INPUT -> "PROPERTY_INVALID_INPUT"
                    PropertyFailureKind.CONFLICT -> "PROPERTY_CONFLICT"
                    else -> "PROPERTY_FORBIDDEN"
                }
            throw PropertyFailure(
                result.actionRequirementCode ?: code,
                kind,
                "Operation is not permitted",
                params = result.actionRequirementParams,
            )
        }
    }

    // Platform Admin and Agency hold no hotel capability outside the client catalog requireCapability maps.
    override fun allows(
        actor: PropertyActor,
        accommodationId: String,
        capability: PropertyCapability,
    ): Boolean =
        actor.kind !in setOf(PropertyActorKind.AGENCY, PropertyActorKind.ADMIN) &&
            capability != PropertyCapability.TENANT_ADMINISTER &&
            authorize
                .execute(
                    AuthorizeActionQuery(
                        AuthorizationActorContext(actorCode(actor.kind), actor.id, actor.accommodationId),
                        permissionCode(capability),
                        accommodationId,
                        false,
                    ),
                ).allowed

    // The provider may rename its catalog without changing Property service or domain vocabulary.
    private fun permissionCode(capability: PropertyCapability): String =
        when (capability) {
            PropertyCapability.TENANT_ADMINISTER -> error("Tenant authority uses its dedicated use case")
            PropertyCapability.PMS_SYNC_ONBOARD -> "property.pms_sync.onboard"
            PropertyCapability.PMS_SYNC_REALTIME -> "property.pms_sync.realtime"
            PropertyCapability.ACCOMMODATION_CREATE -> "property.accommodation.create"
            PropertyCapability.ACCOMMODATION_READ -> "property.accommodation.read"
            PropertyCapability.ACCOMMODATION_UPDATE -> "property.accommodation.update"
            PropertyCapability.ACCOMMODATION_SUSPEND -> "property.accommodation.suspend"
            PropertyCapability.ACCOMMODATION_RESUME -> "property.accommodation.resume"
            PropertyCapability.FLOOR_CREATE -> "property.floor.create"
            PropertyCapability.FLOOR_READ -> "property.floor.read"
            PropertyCapability.FLOOR_UPDATE -> "property.floor.update"
            PropertyCapability.FLOOR_DELETE -> "property.floor.delete"
            PropertyCapability.ROOM_TYPE_CREATE -> "property.room_type.create"
            PropertyCapability.ROOM_TYPE_READ -> "property.room_type.read"
            PropertyCapability.ROOM_TYPE_UPDATE -> "property.room_type.update"
            PropertyCapability.ROOM_TYPE_DELETE -> "property.room_type.delete"
            PropertyCapability.ROOM_STATUS_CREATE -> "property.room_status.create"
            PropertyCapability.ROOM_STATUS_READ -> "property.room_status.read"
            PropertyCapability.ROOM_STATUS_UPDATE -> "property.room_status.update"
            PropertyCapability.ROOM_STATUS_DELETE -> "property.room_status.delete"
            PropertyCapability.ROOM_CREATE -> "property.room.create"
            PropertyCapability.ROOM_READ -> "property.room.read"
            PropertyCapability.ROOM_UPDATE -> "property.room.update"
            PropertyCapability.ROOM_DELETE -> "property.room.delete"
        }

    private fun actorCode(kind: PropertyActorKind): String =
        when (kind) {
            PropertyActorKind.ADMIN -> "ADMIN"
            PropertyActorKind.OWNER -> "OWNER"
            PropertyActorKind.AGENCY -> "AGENCY"
            PropertyActorKind.STAFF -> "STAFF"
            PropertyActorKind.GUEST -> "GUEST"
        }
}
