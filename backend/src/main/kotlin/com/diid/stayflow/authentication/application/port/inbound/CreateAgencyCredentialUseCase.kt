package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.CreateAgencyCredentialCommand
import com.diid.stayflow.authentication.application.result.ProvisionedLogin

/**
 * Internal provisioning contract. Credential policy, hashing and the identity stay in Authentication. An email that
 * already signs in keeps its password: the Agency account links to that login and the typed password is ignored.
 */
fun interface CreateAgencyCredentialUseCase {
    fun execute(command: CreateAgencyCredentialCommand): ProvisionedLogin
}
