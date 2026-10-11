package com.diid.stayflow.pmsautomation.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationActor
import com.diid.stayflow.pmsautomation.domain.model.NavigationGrant
import com.diid.stayflow.pmsautomation.domain.model.NavigationPurpose
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase

class NavigationAccessAdapter(
    private val identity: ReadCurrentIdentityUseCase,
    private val authorization: AuthorizeActionUseCase,
    private val property: ReadAccommodationPmsModeUseCase,
) : NavigationAccess {
    override fun current(accommodationId: String): NavigationGrant {
        require(accommodationId.isNotBlank() && accommodationId.length <= 100)
        val actor = identity.execute() ?: throw NavigationFailure("NAVIGATION_UNAUTHENTICATED", NavigationFailureKind.UNAUTHENTICATED)
        if (actor.type !in setOf("OWNER", "STAFF")) throw NavigationFailure("NAVIGATION_FORBIDDEN", NavigationFailureKind.FORBIDDEN)
        if (actor.type == "STAFF" &&
            actor.accommodationId != accommodationId
        ) {
            throw NavigationFailure("NAVIGATION_NOT_FOUND", NavigationFailureKind.NOT_FOUND)
        }
        val context = AuthorizationActorContext(actor.type, actor.id, actor.accommodationId)
        val purposes =
            PERMISSIONS
                .filter { (_, permission) -> authorization.execute(AuthorizeActionQuery(context, permission, accommodationId)).allowed }
                .keys
        if (purposes.isEmpty()) throw NavigationFailure("NAVIGATION_FORBIDDEN", NavigationFailureKind.FORBIDDEN)
        if (property.execute(accommodationId).native) throw NavigationFailure("NAVIGATION_NATIVE_PMS", NavigationFailureKind.CONFLICT)
        return NavigationGrant(NavigationActor(actor.type, actor.id, accommodationId), purposes)
    }

    private companion object {
        /** Property's PMS permissions: onboarding the PMS, and synchronizing it (reading by the active recipe). */
        val PERMISSIONS =
            mapOf(
                NavigationPurpose.ONBOARD to "property.pms_sync.onboard",
                NavigationPurpose.READ to "property.pms_sync.realtime",
            )
    }
}
