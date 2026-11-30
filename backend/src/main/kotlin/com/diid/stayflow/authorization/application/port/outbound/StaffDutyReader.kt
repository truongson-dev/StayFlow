package com.diid.stayflow.authorization.application.port.outbound

/** Staff owns shifts; Authorization consumes only the current duty fact. */
fun interface StaffDutyReader {
    fun onDuty(
        accommodationId: String,
        staffId: String,
        lock: Boolean,
    ): Boolean
}
