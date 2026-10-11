package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult

fun interface ReadCurrentIdentityUseCase {
    fun execute(): AuthenticatedIdentityResult?
}
