package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.AdoptGuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.application.result.GuestDeviceSessionResult

fun interface AdoptGuestDeviceSessionUseCase {
    fun execute(command: AdoptGuestDeviceSessionCommand): GuestDeviceSessionResult
}

fun interface AuthenticateGuestDeviceSessionUseCase {
    fun execute(command: GuestDeviceSessionCommand): AuthenticatedIdentityResult
}

fun interface RevokeGuestDeviceSessionUseCase {
    fun execute(command: GuestDeviceSessionCommand)
}
