package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.StopCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.result.WorkShiftContextResult

fun interface StopCurrentWorkShiftUseCase {
    fun execute(input: StopCurrentWorkShiftCommand): WorkShiftContextResult
}
