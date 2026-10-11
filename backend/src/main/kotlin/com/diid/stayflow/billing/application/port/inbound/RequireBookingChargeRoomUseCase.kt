package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioQuery

/** A charge that names no room needs one room the folio can mean; refuses a booking where several could be. */
fun interface RequireBookingChargeRoomUseCase {
    fun execute(query: FolioQuery)
}
