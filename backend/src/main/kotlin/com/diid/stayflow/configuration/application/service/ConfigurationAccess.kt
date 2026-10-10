package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuthorization
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationProperties
import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.service.ConfigurationAccessPolicy

class ConfigurationAccess(
    private val authorization: ConfigurationAuthorization,
    private val properties: ConfigurationProperties,
    private val policy: ConfigurationAccessPolicy,
) {
    fun require(
        actor: ConfigurationActor,
        scope: String,
        kind: ConfigurationKind,
        action: String,
        lock: Boolean = false,
    ) {
        authorization.requirePermission(actor, scope, "configuration.${kind.permissionResource}.$action", lock)
        val property = properties.find(scope, lock)
        val manager = actor.type == "STAFF" && property?.status != "active" && authorization.isTenantAdministrator(actor, scope)
        policy.requireScope(actor.type, actor.id, actor.accommodationId, property, manager)
    }
}
