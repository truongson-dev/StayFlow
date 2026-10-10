package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.result.ChallengeResult

fun interface RequestRevokePermissionsVerificationUseCase {
    fun execute(command: RequestActionVerificationCommand): ChallengeResult
}
