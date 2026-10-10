package com.diid.stayflow.support.application.port.outbound

/**
 * Requires the hotel's plan to be usable (assigned and not expired). Asked only for a Staff: the Owner keeps support
 * to contact StayFlow about renewing, and Admin and Agency are platform actors.
 */
fun interface SupportSubscription {
    fun requireAssigned(accommodationId: String)
}
