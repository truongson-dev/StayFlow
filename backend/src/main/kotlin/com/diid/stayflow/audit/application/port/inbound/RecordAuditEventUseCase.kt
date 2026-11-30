package com.diid.stayflow.audit.application.port.inbound

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand

fun interface RecordAuditEventUseCase {
    fun execute(command: RecordAuditEventCommand)
}
