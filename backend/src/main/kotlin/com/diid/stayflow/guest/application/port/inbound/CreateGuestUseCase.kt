package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.CreateGuestCommand
import com.diid.stayflow.guest.application.result.GuestResult

fun interface CreateGuestUseCase {
    fun execute(command: CreateGuestCommand): GuestResult
}
