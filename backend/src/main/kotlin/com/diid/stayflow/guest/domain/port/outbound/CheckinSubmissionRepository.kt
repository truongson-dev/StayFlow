package com.diid.stayflow.guest.domain.port.outbound

import com.diid.stayflow.guest.domain.model.CheckinSubmission
import java.time.Instant

interface CheckinSubmissionRepository {
    fun find(
        accommodationId: String,
        requestHash: String,
    ): CheckinSubmission?

    fun insert(submission: CheckinSubmission)

    /** Keep the consumed request tombstone; remove credentials once the group is closed. */
    fun clearClosedSecrets(
        now: Instant,
        limit: Int,
    ): Int
}
