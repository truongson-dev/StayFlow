package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.inbound.RevokeGuestDeviceSessionUseCase

class RevokeGuestDeviceSessionService(
    private val transaction: AuthenticationTransaction,
    private val sessions: GuestDeviceSessions,
) : RevokeGuestDeviceSessionUseCase {
    override fun execute(command: GuestDeviceSessionCommand) = transaction.execute { sessions.revoke(command) }
}
