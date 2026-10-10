package com.diid.stayflow.property.application.port.outbound

import java.time.Instant

/** Who a Property mail is addressed to; read in the caller's transaction and never logged. */
data class PropertyMailContact(
    val name: String,
    val email: String,
)

/** The active managing Agency of a hotel, or null when it is inactive or unknown. */
fun interface PropertyAgencyContacts {
    fun of(agencyId: String): PropertyMailContact?
}

/**
 * Notices about hotel and client changes. The production adapter queues each mail until the caller's transaction commits,
 * so a rolled-back change tells nobody. Mail never carries a password.
 */
interface PropertyMail {
    /** An Agency opened [hotel] for a newly created Owner; [trialEndsAt] is when the free trial that started ends. */
    fun hotelOpenedForNewOwner(
        owner: PropertyMailContact,
        hotel: String,
        timeZone: String,
        agency: PropertyMailContact?,
        usesExistingLogin: Boolean,
        trialEndsAt: Instant?,
    )

    /** [hotel] was suspended or resumed; [to] is the Owner or the Agency, as [forOwner] says. */
    fun availabilityChanged(
        to: PropertyMailContact,
        forOwner: Boolean,
        hotel: String,
        suspended: Boolean,
    )

    /** An Owner's [hotels] now belong to [agency]. */
    fun hotelsMovedForOwner(
        owner: PropertyMailContact,
        hotels: List<String>,
        agency: PropertyMailContact,
    )

    /** [agency] received [hotels] moved from another Agency. */
    fun hotelsReceived(
        agency: PropertyMailContact,
        hotels: List<String>,
    )
}
