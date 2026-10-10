package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity

class ReadCurrentIdentityService(
    private val identity: CurrentIdentity,
) : ReadCurrentIdentityUseCase {
    override fun execute() = identity.read()
}
