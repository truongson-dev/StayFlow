package com.diid.stayflow.staff.application.port.outbound

/** Lock before business rows; verify after a capacity-increasing write in the same transaction. */
interface StaffCapacity {
    fun lock()

    fun verify(accommodationId: String)
}
