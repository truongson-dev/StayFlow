package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.UpdateGuestCommand
import com.diid.stayflow.guest.application.result.GuestResult

fun interface UpdateGuestUseCase {
    fun execute(command: UpdateGuestCommand): GuestResult
}
