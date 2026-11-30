package com.diid.stayflow.property.application.port.inbound

/** Internal scope lookup, with exactly one customer or agency selector. */
interface ListOwnedAccommodationIdsUseCase {
    fun execute(
        ownerId: String?,
        agencyId: String?,
    ): Set<String>
}
