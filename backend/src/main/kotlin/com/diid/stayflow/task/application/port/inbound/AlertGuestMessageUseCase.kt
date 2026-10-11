package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.AlertGuestMessageCommand

/** Communication reports a guest message on a request; internal, no authorization or callback to Communication. */
fun interface AlertGuestMessageUseCase {
    fun execute(command: AlertGuestMessageCommand)
}
