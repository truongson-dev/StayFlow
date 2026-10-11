package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadActiveGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.query.ReadActiveGuestDeviceSessionQuery

class ReadActiveGuestDeviceSessionService(
    private val transaction: AuthenticationTransaction,
    private val sessions: GuestDeviceSessions,
) : ReadActiveGuestDeviceSessionUseCase {
    override fun execute(query: ReadActiveGuestDeviceSessionQuery): Boolean = transaction.execute { sessions.active(query) }
}
