package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.SignOutCommand
import com.diid.stayflow.authentication.application.result.SignedOutResult

/**
 * Revokes the family associated with the current user access token.
 */
interface SignOutUseCase {
    fun execute(command: SignOutCommand): SignedOutResult
}
