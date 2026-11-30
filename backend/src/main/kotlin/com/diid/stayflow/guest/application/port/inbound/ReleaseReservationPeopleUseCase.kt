package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.ReleaseReservationPeopleCommand

/**
 * Internal Booking integration for a reversed check-in; joins the caller transaction. The people of the stay stay on the
 * booking but belong to no room any more, so the desk can seat them again. Answers how many were released.
 */
fun interface ReleaseReservationPeopleUseCase {
    fun execute(command: ReleaseReservationPeopleCommand): Int
}
