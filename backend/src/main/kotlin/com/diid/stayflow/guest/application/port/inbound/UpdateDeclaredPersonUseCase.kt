package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.UpdateDeclaredPersonCommand
import com.diid.stayflow.guest.application.result.IdentityResult

interface UpdateDeclaredPersonUseCase {
    fun execute(command: UpdateDeclaredPersonCommand): IdentityResult
}
