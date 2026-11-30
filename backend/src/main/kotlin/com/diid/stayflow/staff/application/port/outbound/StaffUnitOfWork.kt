package com.diid.stayflow.staff.application.port.outbound

interface StaffUnitOfWork {
    fun <T> execute(block: () -> T): T
}
