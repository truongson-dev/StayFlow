package com.diid.stayflow.communication.application.port.outbound

/** The property's plan facts; neither method grants staff permissions. */
interface CommunicationSubscription {
    /** Requires an assigned plan for guest-facing hotel operations. */
    fun requireAssigned(accommodationId: String)

    /** Requires the property's usable plan to include [permission], whoever the actor is. */
    fun requireFeature(
        accommodationId: String,
        permission: String,
    )
}
