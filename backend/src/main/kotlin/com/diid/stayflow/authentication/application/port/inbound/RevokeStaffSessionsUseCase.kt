package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.RevokeStaffSessionsCommand

fun interface RevokeStaffSessionsUseCase {
    fun execute(command: RevokeStaffSessionsCommand)
}
