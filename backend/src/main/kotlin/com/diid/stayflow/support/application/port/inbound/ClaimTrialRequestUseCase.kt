package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.ClaimTrialRequestCommand
import com.diid.stayflow.support.application.result.TrialRequestResult

interface ClaimTrialRequestUseCase {
    fun execute(input: ClaimTrialRequestCommand): TrialRequestResult
}
