package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.NotificationAudience

/** Staff and Owner inboxes share one shape; only the table set and the recipient column differ. */
internal class NotificationTables private constructor(
    val audience: NotificationAudience,
    val notifications: String,
    val devices: String,
    val deliveries: String,
    val recipient: String,
    val deviceConflict: String,
    /** Selects the full notification shape; an Owner inbox carries no task or channel source, a Staff inbox no ticket. */
    val columns: String,
    /** Rows a client may list; legacy broadcasts exist for staff only. */
    val listed: String,
) {
    companion object {
        private val STAFF =
            NotificationTables(
                NotificationAudience.STAFF,
                "notifications",
                "notification_push_devices",
                "notification_push_deliveries",
                "staff_id",
                "staff_id,device_id",
                "*,staff_id as recipient_id,null as ticket_id",
                "kind<>'LEGACY_TASK_BROADCAST'",
            )
        private val OWNER =
            NotificationTables(
                NotificationAudience.OWNER,
                "owner_notifications",
                "owner_notification_push_devices",
                "owner_notification_push_deliveries",
                "owner_id",
                "owner_id,accommodation_id,device_id",
                "*,owner_id as recipient_id,null as request_id,null as channel_id,null as message_id",
                "true",
            )

        fun of(audience: NotificationAudience) =
            when (audience) {
                NotificationAudience.STAFF -> {
                    STAFF
                }

                NotificationAudience.OWNER -> {
                    OWNER
                }

                NotificationAudience.ADMIN, NotificationAudience.AGENCY -> {
                    throw IllegalArgumentException("Admin and Agency notifications have their own tables")
                }
            }
    }
}
