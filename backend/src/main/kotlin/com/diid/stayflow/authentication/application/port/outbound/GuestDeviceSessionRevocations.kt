package com.diid.stayflow.authentication.application.port.outbound

/** Dependent device credentials are revoked synchronously in the caller's transaction. */
fun interface GuestDeviceSessionRevocations {
    fun revoke(sessionId: String)
}
