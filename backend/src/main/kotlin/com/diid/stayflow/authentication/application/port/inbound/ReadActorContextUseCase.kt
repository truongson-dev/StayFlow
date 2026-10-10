package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.ActorContextResult

fun interface ReadActorContextUseCase {
    /** Null means no verified actor context; callers must deny access, including after a concurrent identity move. */
    fun execute(query: ReadActorContextQuery): ActorContextResult?
}
