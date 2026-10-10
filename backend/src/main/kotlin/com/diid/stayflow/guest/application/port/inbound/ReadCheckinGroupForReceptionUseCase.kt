package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.result.ReceptionCheckinGroupResult

/** System port for Booking: no actor, joins the caller's transaction; null when no group has this code. */
fun interface ReadCheckinGroupForReceptionUseCase {
    fun execute(
        accommodationId: String,
        code: String,
    ): ReceptionCheckinGroupResult?
}
