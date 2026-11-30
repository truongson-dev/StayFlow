package com.diid.stayflow.subscription.application.port.inbound

/** Internal application boundary; caller owns the enclosing write transaction and authorizes its operation. */
interface EnforceSubscriptionCapacityUseCase {
    /** Must precede actor, property and resource row locks. Held until the enclosing transaction completes. */
    fun lock()

    /** Verify aggregate usage after a capacity-increasing write; failure rolls back the enclosing transaction. */
    fun verify(accommodationId: String)
}
