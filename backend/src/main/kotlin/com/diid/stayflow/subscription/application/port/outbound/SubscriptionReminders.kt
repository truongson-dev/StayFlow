package com.diid.stayflow.subscription.application.port.outbound

import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import java.time.Instant

/** Who a subscription mail is for; it decides which Console page the mail links to. */
enum class SubscriptionReminderAudience { OWNER, AGENCY }

/** An account a subscription mail reaches; never logged. */
data class SubscriptionReminderContact(
    val id: String,
    val name: String?,
    val email: String,
    val audience: SubscriptionReminderAudience,
)

/** An active Admin account a request notice reaches; never logged. */
data class SubscriptionAdminContact(
    val id: String,
    val name: String,
    val email: String,
)

/** Names and contacts the subscription notices need from Property, Authentication, Agency and the Admin directory. */
interface SubscriptionReminderDirectory {
    /** Live properties among [accommodationIds]; deleted ones are left out, one without an Agency fails. */
    fun properties(accommodationIds: Set<String>): List<SubscriptionReminderProperty>

    /** Null when the Owner account is missing or inactive. */
    fun owner(ownerId: String): SubscriptionReminderContact?

    /** Active Agencies among [agencyIds]; the contact is the organization's own address. */
    fun agencies(agencyIds: Set<String>): List<SubscriptionReminderContact>

    /** Every active Admin. */
    fun admins(): List<SubscriptionAdminContact>

    /** Names of the live properties among [accommodationIds]; unlike [properties] it never needs an Agency. */
    fun names(accommodationIds: Set<String>): List<String>
}

/** In-app (and, for the Owner, push) reminders; repeating an event id adds nothing. */
interface SubscriptionReminderNotices {
    fun owner(
        eventId: String,
        ownerId: String,
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    )

    fun agency(
        eventId: String,
        agencyId: String,
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    )
}

/** Sent only after the claim commits; a mail lost with a restart is not recovered. */
interface SubscriptionReminderMail {
    fun expiring(
        to: SubscriptionReminderContact,
        properties: List<SubscriptionReminderProperty>,
        expiresAt: Instant,
    )

    /** The period ended and the properties are locked until the plan is renewed. */
    fun locked(
        to: SubscriptionReminderContact,
        properties: List<SubscriptionReminderProperty>,
        expiredAt: Instant,
    )
}
