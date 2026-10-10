package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult

/**
 * Verifies the token and current state, returning an application identity view to consumers.
 */
interface AuthenticateAccessUseCase {
    fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult
}
