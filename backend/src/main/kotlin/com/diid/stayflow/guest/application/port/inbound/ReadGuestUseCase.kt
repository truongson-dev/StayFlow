package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.GuestQuery
import com.diid.stayflow.guest.application.result.GuestResult

fun interface ReadGuestUseCase {
    fun execute(query: GuestQuery): GuestResult
}
