package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.CloseWorkShiftCommand
import com.diid.stayflow.staff.application.result.WorkShiftContextResult

fun interface CloseWorkShiftUseCase {
    fun execute(input: CloseWorkShiftCommand): WorkShiftContextResult?
}
