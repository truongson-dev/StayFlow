package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult

/** Current active Owner/manager authority for one hotel; consuming contexts retain their action and lifecycle checks. */
fun interface AuthorizeTenantAdministrationUseCase {
    fun execute(query: AuthorizeTenantAdministrationQuery): AuthorizationDecisionResult
}
