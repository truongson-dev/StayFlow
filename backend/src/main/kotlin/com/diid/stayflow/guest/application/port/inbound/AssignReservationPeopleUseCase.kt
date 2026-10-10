package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.AssignReservationPeopleCommand

/** Internal Booking integration; joins the caller transaction. */
fun interface AssignReservationPeopleUseCase {
    fun execute(command: AssignReservationPeopleCommand)
}
