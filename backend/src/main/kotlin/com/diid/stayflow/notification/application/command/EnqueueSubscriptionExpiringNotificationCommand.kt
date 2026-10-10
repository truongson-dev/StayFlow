package com.diid.stayflow.notification.application.command

import java.time.Instant

/** A property's subscription locks at [expiresAt]; its Owner is told once per subscription period. */
data class EnqueueSubscriptionExpiringNotificationCommand(
    val accommodationId: String,
    val eventId: String,
    val ownerId: String,
    val title: String,
    val body: String,
    /** The lock instant; the reminder is useless afterwards. */
    val expiresAt: Instant,
    /** propertyName, expiresAt (ISO-8601) and expiresAtLocal (HH:mm dd/MM/yyyy, property time zone); see README. */
    val params: Map<String, Any> = emptyMap(),
)
