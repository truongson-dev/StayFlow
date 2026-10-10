package com.diid.stayflow.notification.domain.model

/**
 * Who an inbox belongs to. Staff and Owners are separate identities with separate inboxes and devices, both within one
 * accommodation. Admin and Agency have platform-wide inboxes read only in the console: no accommodation, no devices, no push.
 */
enum class NotificationAudience {
    STAFF,
    OWNER,
    ADMIN,
    AGENCY,
    ;

    companion object {
        /** Audiences whose inboxes belong to an accommodation and whose notifications are pushed to devices. */
        val HOTEL = listOf(STAFF, OWNER)
    }
}

data class NotificationRecipient(
    val audience: NotificationAudience,
    val id: String,
) {
    companion object {
        fun staff(id: String) = NotificationRecipient(NotificationAudience.STAFF, id)
    }
}
