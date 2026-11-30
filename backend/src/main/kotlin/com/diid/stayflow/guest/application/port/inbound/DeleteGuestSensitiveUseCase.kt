package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.GuestIdentityQuery

/** Deletes the requested declaration's personal data even while its stay is active. */
fun interface DeleteGuestSensitiveUseCase {
    fun execute(query: GuestIdentityQuery)
}
