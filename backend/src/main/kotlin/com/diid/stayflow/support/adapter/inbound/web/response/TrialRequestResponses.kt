package com.diid.stayflow.support.adapter.inbound.web.response

import java.time.Instant

data class TrialRequestResponse(
    val id: String,
    val code: String,
    val fullName: String,
    /** Null when the caller may not see the customer contact (another Agency holds the request). */
    val phone: String?,
    val email: String?,
    val need: String,
    val note: String?,
    val status: String,
    val claimedByAgencyId: String?,
    val claimedByAgencyName: String?,
    val claimedAt: Instant?,
    /** Why a CANCELLED request was closed and the internal note; null with the contact, and for older cancellations. */
    val cancelReason: String?,
    val cancelNote: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val canHandle: Boolean,
)

/** Public acknowledgement: echoes only the reference, never the personal data that was submitted. */
data class TrialRequestSubmittedResponse(
    val id: String,
    val code: String,
    val status: String,
    val createdAt: Instant,
)

/** Counts use the same caller-visible search and date range as items. */
data class TrialRequestPageResponse(
    val items: List<TrialRequestResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
    val total: Long,
    val statusCounts: Map<String, Long>,
)
