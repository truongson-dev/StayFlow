package com.diid.stayflow.authentication.application.result

/** Only the HTTP cookie adapter receives [deviceToken]; it must never serialize this result as a response. */
data class GuestDeviceSessionResult(
    val identity: AuthenticatedIdentityResult,
    val deviceToken: String,
)
