package com.diid.stayflow.subscription.domain.model

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** A property covered by a subscription, as the expiry reminder names it. */
data class SubscriptionReminderProperty(
    val accommodationId: String,
    val name: String,
    val timeZone: ZoneId,
    /** The Agency managing the property; every hotel has one. */
    val agencyId: String,
) {
    /** The lock instant as the property's staff read it, e.g. `09:30 28/11/2026`. */
    fun localExpiry(expiresAt: Instant): String = LOCAL_EXPIRY.format(expiresAt.atZone(timeZone))

    private companion object {
        val LOCAL_EXPIRY: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy")
    }
}

/** Who hears that a subscription period ends within [OwnerSubscription.REMINDER_LEAD]. */
data class SubscriptionReminderRecipients(
    val ownerId: String,
    /** Each managing Agency with the covered properties it manages. */
    val agencies: Map<String, List<SubscriptionReminderProperty>>,
)

object SubscriptionExpiryReminder {
    /**
     * The single recipient policy: the subscription's Owner and the Agency managing each covered property. Hotel managers and other staff are deliberately not told; change the audience here only.
     */
    fun recipients(
        subscription: OwnerSubscription,
        properties: List<SubscriptionReminderProperty>,
    ) = SubscriptionReminderRecipients(
        subscription.ownerId,
        properties
            .filter { it.accommodationId in subscription.accommodationIds }
            .groupBy { it.agencyId },
    )

    /** Stable per subscription period, so a restart or a second node adds nothing. */
    fun eventId(subscription: OwnerSubscription) = "subscription-expiring:${subscription.id}:${subscription.expiresAt.toEpochMilli()}"
}
