package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.ScheduleReservationPurgeCommand

/** Internal Booking integration for a stay that ends now; joins the caller transaction and follows the retention policy. */
fun interface ScheduleReservationPurgeUseCase {
    fun execute(command: ScheduleReservationPurgeCommand)
}
