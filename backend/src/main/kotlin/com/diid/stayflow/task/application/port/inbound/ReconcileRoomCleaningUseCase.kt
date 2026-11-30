package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.ReconcileRoomCleaningCommand

fun interface ReconcileRoomCleaningUseCase {
    fun execute(command: ReconcileRoomCleaningCommand)
}
