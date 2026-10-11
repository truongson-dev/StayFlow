package com.diid.stayflow.notification.application.command

import java.time.Instant

/** A notification about one BPMN process, for the Owner and the staff the caller already resolved. */
data class EnqueueProcessNotificationCommand(
    val accommodationId: String,
    val processId: String,
    val eventId: String,
    val kind: String,
    val ownerIds: Set<String>,
    val staffIds: Set<String>,
    val title: String,
    val body: String,
    val expiresAt: Instant,
    val params: Map<String, Any> = emptyMap(),
)
