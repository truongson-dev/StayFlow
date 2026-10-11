package com.diid.stayflow.support.application.port.outbound

interface SupportUnitOfWork {
    fun <T> execute(block: () -> T): T

    fun afterRollback(block: () -> Unit)
}
