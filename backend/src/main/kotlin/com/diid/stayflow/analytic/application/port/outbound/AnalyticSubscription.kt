package com.diid.stayflow.analytic.application.port.outbound

/** The property's plan facts; neither method grants staff permissions. */
interface AnalyticSubscription {
    /** Requires an assigned plan for guest-facing hotel operations. */
    fun requireAssigned(accommodationId: String)

    /** Whether the property's usable plan includes [permission]; no usable plan (none assigned or expired) includes nothing. */
    fun includes(
        accommodationId: String,
        permission: String,
    ): Boolean
}
