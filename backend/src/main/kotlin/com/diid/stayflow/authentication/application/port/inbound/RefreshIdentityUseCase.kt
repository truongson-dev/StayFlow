package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.RefreshIdentityCommand
import com.diid.stayflow.authentication.application.result.TokenResult

/**
 * Rotates a refresh token once; replay must revoke its family before failure is reported.
 */
interface RefreshIdentityUseCase {
    fun execute(command: RefreshIdentityCommand): TokenResult
}
