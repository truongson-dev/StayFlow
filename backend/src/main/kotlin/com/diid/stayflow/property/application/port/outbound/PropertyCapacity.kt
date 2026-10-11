package com.diid.stayflow.property.application.port.outbound

/** Lock before business rows; verify after a capacity-increasing write in the same transaction. */
interface PropertyCapacity {
    fun lock()

    fun verify(accommodationId: String)
}
