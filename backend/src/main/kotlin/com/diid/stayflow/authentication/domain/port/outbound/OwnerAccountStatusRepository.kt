package com.diid.stayflow.authentication.domain.port.outbound

import java.time.Instant

/** Writes only Owner identity availability, never property availability. */
interface OwnerAccountStatusRepository {
    fun update(
        ownerId: String,
        active: Boolean,
        now: Instant,
    )
}
