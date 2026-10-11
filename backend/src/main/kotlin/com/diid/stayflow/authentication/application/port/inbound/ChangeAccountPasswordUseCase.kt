package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ChangeAccountPasswordCommand

interface ChangeAccountPasswordUseCase {
    fun execute(input: ChangeAccountPasswordCommand)
}
