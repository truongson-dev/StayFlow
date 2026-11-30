package com.diid.stayflow.authentication.application.port.outbound

import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult

fun interface CurrentIdentity {
    fun read(): AuthenticatedIdentityResult?
}
