package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult

/** Internal authorization decision; only application DTOs cross the boundary. */
fun interface AuthorizeActionUseCase {
    fun execute(query: AuthorizeActionQuery): AuthorizationDecisionResult
}
