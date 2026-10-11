package com.diid.stayflow.notification.application.command

import java.time.Instant

/** A supplier payable falls due within a day or is overdue; the Owner and the staff the caller resolved hear it once per event id. */
data class EnqueueDebtDueNotificationCommand(
    val accommodationId: String,
    val eventId: String,
    val ownerId: String,
    val staffIds: Set<String>,
    val title: String,
    val body: String,
    /** The push is useless after this instant; the inbox row stays. */
    val expiresAt: Instant,
    /** stage (`DUE_SOON` or `OVERDUE`), debtCode, partyName, remaining (VND) and dueDate (ISO date); see README. */
    val params: Map<String, Any> = emptyMap(),
)
