package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.CreateOwnerAccountCommand
import com.diid.stayflow.authentication.application.result.CreatedOwnerAccount

/**
 * Internal customer provisioning; caller enforces Agency authority and owns the outer transaction. An email that
 * already signs in keeps its password: the Owner links to that login and the typed password is ignored.
 */
interface CreateOwnerAccountUseCase {
    fun execute(input: CreateOwnerAccountCommand): CreatedOwnerAccount
}
