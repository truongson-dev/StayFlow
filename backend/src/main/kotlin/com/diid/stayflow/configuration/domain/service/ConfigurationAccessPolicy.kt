package com.diid.stayflow.configuration.domain.service

import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
import com.diid.stayflow.configuration.domain.exception.missing
import com.diid.stayflow.configuration.domain.model.ConfigurationScope

/** Configuration owns the access rules over facts supplied by Property. */
class ConfigurationAccessPolicy {
    fun requireScope(
        actorType: String,
        actorId: String,
        actorAccommodationId: String?,
        scope: ConfigurationScope?,
        tenantAdministrator: Boolean = false,
    ) {
        val property = scope ?: missing()
        if (property.deletedAt != null) missing()
        when (actorType) {
            "OWNER" -> {
                if (actorAccommodationId != null || property.ownerId != actorId) missing()
            }

            "STAFF" -> {
                if (actorAccommodationId != property.id) missing()
                if (property.status != "active" && !tenantAdministrator) forbidden("Accommodation is not active")
            }

            else -> {
                forbidden("Operation is not permitted")
            }
        }
    }

    private fun forbidden(message: String): Nothing =
        throw ConfigurationFailure("CONFIGURATION_FORBIDDEN", ConfigurationFailureKind.FORBIDDEN, message)
}
