package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.MarkCheckinGroupUsedCommand

/** System port for Booking: no actor, joins the caller's transaction; idempotent for the same booking. */
fun interface MarkCheckinGroupUsedUseCase {
    fun execute(command: MarkCheckinGroupUsedCommand)
}
