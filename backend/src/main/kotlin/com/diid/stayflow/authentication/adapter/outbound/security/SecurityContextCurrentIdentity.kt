package com.diid.stayflow.authentication.adapter.outbound.security

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import org.springframework.security.core.context.SecurityContextHolder

class SecurityContextCurrentIdentity : CurrentIdentity {
    override fun read(): AuthenticatedIdentityResult? =
        SecurityContextHolder
            .getContext()
            .authentication
            ?.takeIf { it.isAuthenticated }
            ?.principal as? AuthenticatedIdentityResult
}
