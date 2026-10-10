package com.diid.stayflow.notification.application.port.outbound

data class AgencyNotificationRecipient(
    val accountId: String,
    val membershipId: String,
    /** Null means an organization administrator with access to all its current hotels. */
    val accommodationIds: Set<String>?,
)

fun interface NotificationAgencyRecipients {
    fun resolve(organizationIds: Set<String>): List<AgencyNotificationRecipient>
}
