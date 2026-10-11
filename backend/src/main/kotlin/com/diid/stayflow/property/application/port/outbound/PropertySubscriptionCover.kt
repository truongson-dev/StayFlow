package com.diid.stayflow.property.application.port.outbound

import java.time.Instant

/** Called in the transaction that creates a hotel, after the hotel exists; a failure rolls the whole creation back. */
interface PropertySubscriptionCover {
    /**
     * Brings the new hotel under the Owner's subscription. Subscription decides: a new Owner's first hotel starts its
     * one free trial, a later hotel joins the Owner's plan while the plan's property limit allows it, and otherwise
     * stays uncovered until the Owner changes to a bigger plan. Returns when the trial it started ends, or null when none.
     */
    fun cover(
        ownerId: String,
        accommodationId: String,
    ): Instant?
}
