package com.diid.stayflow.task.application.port.outbound

/** Requires an assigned plan for guest-facing hotel operations; does not grant staff permissions. */
interface TaskSubscription {
    fun requireAssigned(accommodationId: String)

    fun requireFeature(
        accommodationId: String,
        permission: String,
    )

    /** Whether the property's usable plan includes [permission]; no usable plan (none assigned or expired) includes nothing. */
    fun includes(
        accommodationId: String,
        permission: String,
    ): Boolean
}
