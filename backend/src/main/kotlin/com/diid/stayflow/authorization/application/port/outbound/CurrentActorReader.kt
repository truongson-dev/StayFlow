package com.diid.stayflow.authorization.application.port.outbound

import com.diid.stayflow.authorization.domain.model.AuthorizationActor

interface CurrentActorReader {
    fun requireCurrent(): AuthorizationActor
}
