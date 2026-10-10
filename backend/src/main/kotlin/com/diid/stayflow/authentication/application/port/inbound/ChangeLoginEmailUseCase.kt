package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand

/** Keeps an account's login in step with the email its owning context just changed; the caller revokes sessions. */
fun interface ChangeLoginEmailUseCase {
    fun execute(command: ChangeLoginEmailCommand)
}
