package com.diid.stayflow.agency.application.port.outbound

interface AgencyUnitOfWork {
    fun <T> execute(block: () -> T): T
}
