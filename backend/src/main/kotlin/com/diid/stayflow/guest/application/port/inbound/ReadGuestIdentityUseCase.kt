package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.result.IdentityResult

/** Decrypted identity for staff; a purged identity answers `GUEST_IDENTITY_PURGED`. */
fun interface ReadGuestIdentityUseCase {
    fun execute(query: GuestIdentityQuery): IdentityResult
}
