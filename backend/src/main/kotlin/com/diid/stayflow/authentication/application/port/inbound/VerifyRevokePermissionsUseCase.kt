package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.result.ActionVerificationResult

fun interface VerifyRevokePermissionsUseCase {
    fun execute(command: ConsumeActionVerificationCommand): ActionVerificationResult
}
