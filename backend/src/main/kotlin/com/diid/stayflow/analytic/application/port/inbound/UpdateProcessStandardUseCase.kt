package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand

fun interface UpdateProcessStandardUseCase {
    fun update(command: UpdateProcessStandardCommand)
}
