package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult

interface AuthorizeAdminActionUseCase {
    fun execute(query: AuthorizeAdminActionQuery): AuthorizationDecisionResult
}
