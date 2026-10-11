package com.diid.stayflow.staff.application.port.outbound

fun interface StaffExpiryFailures {
    fun report(
        shiftId: String,
        failure: RuntimeException,
    )
}
