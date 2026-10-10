package com.diid.stayflow.property.application.port.outbound

interface PropertyUnitOfWork {
    fun <T> execute(block: () -> T): T
}
