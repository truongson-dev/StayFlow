package com.diid.stayflow.support.domain.model

import java.time.Instant

/** Authenticated viewer scopes every read: Agency sees OPEN plus its own requests; Admin sees all. */
data class TrialRequestFilter(
    val status: TrialRequestStatus? = null,
    val search: String? = null,
    val from: Instant? = null,
    val to: Instant? = null,
    val viewer: TicketSender,
    val claimedByAgencyId: String? = null,
    val allowedIds: Set<String>? = null,
)
