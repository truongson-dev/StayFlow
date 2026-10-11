package com.diid.stayflow.guest.domain.port.outbound

import com.diid.stayflow.guest.domain.model.CheckinGroup
import java.time.Instant

interface CheckinGroupRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): CheckinGroup?

    fun findByCode(
        accommodationId: String,
        code: String,
        lock: Boolean = false,
    ): CheckinGroup?

    fun findByToken(
        accommodationId: String,
        tokenHash: String,
        lock: Boolean = false,
    ): CheckinGroup?

    fun findAll(
        accommodationId: String,
        ids: Collection<String>,
    ): List<CheckinGroup>

    /** Serializes code allocation within this tenant for the current transaction. */
    fun lockCodes(accommodationId: String)

    fun codeExists(
        accommodationId: String,
        code: String,
    ): Boolean

    fun insert(group: CheckinGroup)

    fun update(group: CheckinGroup)

    /** Stamps the first desk read of the group at [at]; a group already stamped keeps its time. */
    fun markDeskOpened(
        accommodationId: String,
        id: String,
        at: Instant,
    )

    /** Stamps the first correction of a person declared in the group at [at]; a group already stamped keeps its time. */
    fun markCorrected(
        accommodationId: String,
        id: String,
        at: Instant,
    )

    /** Locks up to [limit] open groups whose expiry passed, skipping rows another worker holds. */
    fun lockExpired(
        now: Instant,
        limit: Int,
    ): List<CheckinGroup>
}
