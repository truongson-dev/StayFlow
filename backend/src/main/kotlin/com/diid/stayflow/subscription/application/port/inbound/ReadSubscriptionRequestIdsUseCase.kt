package com.diid.stayflow.subscription.application.port.inbound

/** Request IDs wholly inside the caller-resolved Agency and current property scope, without customer details. */
fun interface ReadSubscriptionRequestIdsUseCase {
    fun execute(
        agencyId: String,
        accommodationIds: Set<String>,
    ): Set<String>
}
