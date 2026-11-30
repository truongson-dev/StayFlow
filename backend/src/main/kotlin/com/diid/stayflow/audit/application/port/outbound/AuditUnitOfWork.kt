package com.diid.stayflow.audit.application.port.outbound

interface AuditUnitOfWork {
    fun <T> mandatory(block: () -> T): T

    fun <T> read(block: () -> T): T
}
