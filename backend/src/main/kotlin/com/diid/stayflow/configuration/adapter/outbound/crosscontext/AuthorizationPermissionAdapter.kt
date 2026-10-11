package com.diid.stayflow.configuration.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuthorization
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind

class AuthorizationPermissionAdapter(
    private val authorize: AuthorizeActionUseCase,
    private val administrators: AuthorizeTenantAdministrationUseCase,
) : ConfigurationAuthorization {
    override fun isTenantAdministrator(
        actor: ConfigurationActor,
        accommodationId: String,
    ): Boolean =
        administrators
            .execute(
                AuthorizeTenantAdministrationQuery(AuthorizationActorContext(actor.type, actor.id, actor.accommodationId), accommodationId),
            ).allowed

    override fun requirePermission(
        actor: ConfigurationActor,
        accommodationId: String,
        permission: String,
        lock: Boolean,
    ) {
        val decision =
            authorize.execute(
                AuthorizeActionQuery(
                    AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                    permission,
                    accommodationId,
                    lock,
                ),
            )
        if (!decision.allowed) {
            val kind =
                ConfigurationFailureKind.entries.firstOrNull { it.name == decision.failureKind } ?: ConfigurationFailureKind.FORBIDDEN
            throw ConfigurationFailure(
                decision.actionRequirementCode ?: if (kind == ConfigurationFailureKind.UNAUTHENTICATED) {
                    "AUTHENTICATION_REQUIRED"
                } else {
                    "CONFIGURATION_${kind.name}"
                },
                kind,
                "Operation is not permitted",
                params = decision.actionRequirementParams,
            )
        }
    }
}
