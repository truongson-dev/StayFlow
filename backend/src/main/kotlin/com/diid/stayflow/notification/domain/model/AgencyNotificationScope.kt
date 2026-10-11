package com.diid.stayflow.notification.domain.model

/** Current read scope, applied before pagination and counts; retained rows never grant access by themselves. */
data class AgencyNotificationScope(
    val agencyId: String,
    val accommodationIds: Set<String>,
    val trialRequestIds: Set<String>,
    val membershipId: String?,
    val subscriptionRequestIds: Set<String> = emptySet(),
)
