package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.StayGuestFactsQuery
import com.diid.stayflow.guest.application.result.StayGuestFactResult

/**
 * System read for reporting: the common data (age group, gender, birth year, nationality) of the guests declared for at
 * most 500 bookings and 500 reservations of one accommodation. Guests who asked for erasure are left out; sensitive data is
 * never read. No actor; joins the caller's transaction.
 */
fun interface ReadStayGuestFactsUseCase {
    fun execute(query: StayGuestFactsQuery): List<StayGuestFactResult>
}
