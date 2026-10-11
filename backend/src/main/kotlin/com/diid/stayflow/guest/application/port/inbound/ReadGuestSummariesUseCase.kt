package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.result.GuestSummaryResult

/** System port: profiles of this accommodation among [guestIds]; unknown ids are omitted. */
fun interface ReadGuestSummariesUseCase {
    fun execute(
        accommodationId: String,
        guestIds: Collection<String>,
    ): List<GuestSummaryResult>
}
