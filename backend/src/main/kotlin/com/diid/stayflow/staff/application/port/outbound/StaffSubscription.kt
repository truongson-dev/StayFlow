package com.diid.stayflow.staff.application.port.outbound

/**
 * Starting, extending or reading one's own work, and reading one's own activity, require an assigned plan; stopping an
 * existing shift remains available so a Staff can always end it.
 */
fun interface StaffSubscription {
    fun requireAssigned(accommodationId: String)
}
