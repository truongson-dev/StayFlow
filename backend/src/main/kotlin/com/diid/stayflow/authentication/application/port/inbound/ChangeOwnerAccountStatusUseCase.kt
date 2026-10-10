package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ChangeOwnerAccountStatusCommand

interface ChangeOwnerAccountStatusUseCase {
    fun execute(command: ChangeOwnerAccountStatusCommand)
}
