package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.CreateScheduledHousekeepingCommand

/** Internal Booking port. True only when new work was created. */
fun interface CreateScheduledHousekeepingUseCase {
    fun execute(command: CreateScheduledHousekeepingCommand): Boolean
}
