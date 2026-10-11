package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.command.RecordStaffTaskProgressCommand

/** Records internal/cleaning work atomically with its task transition. */
fun interface RecordStaffTaskProgressUseCase {
    fun execute(command: RecordStaffTaskProgressCommand)
}
