package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.ListGuestsQuery
import com.diid.stayflow.guest.application.result.GuestPageResult

fun interface ListGuestsUseCase {
    fun execute(query: ListGuestsQuery): GuestPageResult
}
