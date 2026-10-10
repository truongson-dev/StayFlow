package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.CreateStaffCredentialCommand
import com.diid.stayflow.authentication.application.result.ProvisionedLogin

/** Gives a new Staff account its login, or links it to the one its email already has and ignores the typed password. */
fun interface CreateStaffCredentialUseCase {
    fun execute(command: CreateStaffCredentialCommand): ProvisionedLogin
}
