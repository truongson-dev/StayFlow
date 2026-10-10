package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.command.RetryRejectedProcessEventCommand

fun interface RetryRejectedProcessEventUseCase {
    fun execute(command: RetryRejectedProcessEventCommand)
}
