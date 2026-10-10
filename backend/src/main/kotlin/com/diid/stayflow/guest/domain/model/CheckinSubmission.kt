package com.diid.stayflow.guest.domain.model

import java.time.Instant

/** Only keyed fingerprints and encrypted replay credentials are retained. */
data class CheckinSubmission(
    val accommodationId: String,
    val requestHash: String,
    val fingerprint: String,
    val groupId: String,
    val sealedToken: SealedPersonalData?,
    val expiresAt: Instant,
) {
    override fun toString() = "CheckinSubmission(groupId=$groupId, credential=redacted)"
}
