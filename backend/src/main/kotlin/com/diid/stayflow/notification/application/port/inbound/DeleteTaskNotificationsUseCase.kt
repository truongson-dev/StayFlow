package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.DeleteTaskNotificationsCommand

/** Internal Task lifecycle contract; no public HTTP endpoint. */
fun interface DeleteTaskNotificationsUseCase {
    fun execute(command: DeleteTaskNotificationsCommand)
}
