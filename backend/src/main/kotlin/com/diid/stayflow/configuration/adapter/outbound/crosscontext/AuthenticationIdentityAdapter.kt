package com.diid.stayflow.configuration.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationIdentity
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind

class AuthenticationIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : ConfigurationIdentity {
    override fun current(): ConfigurationActor {
        val identity =
            identities.execute()
                ?: throw ConfigurationFailure(
                    "AUTHENTICATION_REQUIRED",
                    ConfigurationFailureKind.UNAUTHENTICATED,
                    "Authentication required",
                )
        return ConfigurationActor(identity.type, identity.id, identity.accommodationId)
    }
}
