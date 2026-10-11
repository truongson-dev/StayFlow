package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.ReleaseTrialRequestCommand
import com.diid.stayflow.support.application.result.TrialRequestResult

interface ReleaseTrialRequestUseCase {
    fun execute(input: ReleaseTrialRequestCommand): TrialRequestResult
}
