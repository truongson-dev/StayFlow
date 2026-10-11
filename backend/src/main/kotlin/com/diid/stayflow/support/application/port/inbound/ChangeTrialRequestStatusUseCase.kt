package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.ChangeTrialRequestStatusCommand
import com.diid.stayflow.support.application.result.TrialRequestResult

interface ChangeTrialRequestStatusUseCase {
    fun execute(input: ChangeTrialRequestStatusCommand): TrialRequestResult
}
