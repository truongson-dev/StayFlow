package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.ExtendCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.result.WorkShiftContextResult

fun interface ExtendCurrentWorkShiftUseCase {
    fun execute(input: ExtendCurrentWorkShiftCommand): WorkShiftContextResult
}
