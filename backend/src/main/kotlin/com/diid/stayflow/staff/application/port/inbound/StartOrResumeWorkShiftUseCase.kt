package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.StartOrResumeWorkShiftCommand
import com.diid.stayflow.staff.application.result.WorkShiftContextResult

fun interface StartOrResumeWorkShiftUseCase {
    fun execute(input: StartOrResumeWorkShiftCommand): WorkShiftContextResult
}
