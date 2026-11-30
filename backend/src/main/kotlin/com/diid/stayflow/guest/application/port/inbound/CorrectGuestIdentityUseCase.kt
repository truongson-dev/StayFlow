package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.CorrectGuestIdentityCommand
import com.diid.stayflow.guest.application.result.IdentityResult

fun interface CorrectGuestIdentityUseCase {
    fun execute(command: CorrectGuestIdentityCommand): IdentityResult
}
