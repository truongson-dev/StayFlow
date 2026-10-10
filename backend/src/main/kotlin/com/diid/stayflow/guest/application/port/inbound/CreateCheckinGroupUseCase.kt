package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.CreateCheckinGroupCommand
import com.diid.stayflow.guest.application.result.CreatedCheckinGroupResult

fun interface CreateCheckinGroupUseCase {
    fun execute(command: CreateCheckinGroupCommand): CreatedCheckinGroupResult
}
