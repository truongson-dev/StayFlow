package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.result.IdentityResult

/** Staff HTTP view only; internal reads continue to use ReadGuestIdentityUseCase without audit. */
fun interface ViewGuestIdentityUseCase {
    fun execute(query: GuestIdentityQuery): IdentityResult
}
