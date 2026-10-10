package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.SubmitTrialRequestCommand
import com.diid.stayflow.support.application.result.TrialRequestResult

interface SubmitTrialRequestUseCase {
    fun execute(input: SubmitTrialRequestCommand): TrialRequestResult
}
