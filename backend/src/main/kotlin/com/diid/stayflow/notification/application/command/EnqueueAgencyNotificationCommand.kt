package com.diid.stayflow.notification.application.command

/**
 * A console notice for the Agencies the caller resolved. When [permission] is given, only Agencies holding it now are
 * notified, so nobody is pointed at something they cannot open.
 */
data class EnqueueAgencyNotificationCommand(
    val agencyIds: Set<String>,
    val eventId: String,
    val kind: String,
    val title: String,
    val body: String,
    val targetId: String?,
    val accommodationId: String? = null,
    val permission: String? = null,
    val params: Map<String, Any> = emptyMap(),
    /** A shared request is actionable only by a member assigned every property in it. */
    val requiredAccommodationIds: Set<String> = emptySet(),
)
