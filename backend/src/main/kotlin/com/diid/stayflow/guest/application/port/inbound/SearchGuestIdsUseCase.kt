package com.diid.stayflow.guest.application.port.inbound

/**
 * System port for Booking's `q` filter: ids of this accommodation's profiles whose name, phone, email or code contains
 * [text] (the staff guest search rule), newest first, at most [limit]. Returns no personal data.
 */
fun interface SearchGuestIdsUseCase {
    fun execute(
        accommodationId: String,
        text: String,
        limit: Int,
    ): List<String>
}
