package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ResetPasswordByLinkCommand

fun interface ResetPasswordByLinkUseCase {
    fun execute(command: ResetPasswordByLinkCommand)
}
