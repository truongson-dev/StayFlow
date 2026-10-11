package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase

class AuthenticateGuestDeviceSessionService(
    private val transaction: AuthenticationTransaction,
    private val sessions: GuestDeviceSessions,
) : AuthenticateGuestDeviceSessionUseCase {
    override fun execute(command: GuestDeviceSessionCommand) = transaction.execute { sessions.authenticate(command) }
}
