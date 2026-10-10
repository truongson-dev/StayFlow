package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.StartMyWorkShiftCommand
import com.diid.stayflow.staff.application.result.MyWorkShiftResult

fun interface StartMyWorkShiftUseCase {
    fun execute(command: StartMyWorkShiftCommand): MyWorkShiftResult
}
