package com.diid.stayflow.guest.application.port.outbound

import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.domain.model.DocumentKey
import com.diid.stayflow.guest.domain.model.PersonalData
import com.diid.stayflow.guest.domain.model.SealedPersonalData
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/** Joins the caller's transaction when one is active. */
interface GuestUnitOfWork {
    fun <T> execute(block: () -> T): T

    /** Commits one background batch independently of any caller transaction. */
    fun <T> executeNew(block: () -> T): T
}

fun interface GuestCurrentActor {
    fun current(): GuestActor
}

interface GuestAuthorization {
    /** Permission plus accommodation scope, decided by the Authorization context. */
    fun require(
        actor: GuestActor,
        accommodationId: String,
        permission: String,
    )
}

data class GuestAccommodation(
    val id: String,
    /** Active and not deleted: only such accommodations accept public self-declarations. */
    val open: Boolean,
    val zone: ZoneId,
    /** Display name; the public pre-check-in link names the hotel the guest declares to. */
    val name: String,
    /** StayFlow is the hotel's PMS and holds its money; a group only chooses how it pays at such a hotel. */
    val native: Boolean,
)

fun interface GuestAccommodations {
    fun find(accommodationId: String): GuestAccommodation?
}

data class GuestRetention(
    val purgeAfterCheckoutHours: Int,
    val unusedDeclarationDays: Int,
)

fun interface GuestRetentionPolicies {
    fun retention(accommodationId: String): GuestRetention
}

/** A booking that references a profile as booker or a stay identity by id; `closedAt` is null while it is open. */
data class GuestBookingReference(
    val bookingId: String,
    val bookerGuestId: String,
    val open: Boolean,
    val checkOutAt: Instant,
    val closedAt: Instant?,
    val reinstatableUntil: Instant? = null,
) {
    /** When a closed booking stops needing the data: [retention] after it closed, and never while it can come back. */
    fun retainedUntil(retention: Duration): Instant? = closedAt?.plus(retention)?.let { maxOf(it, reinstatableUntil ?: it) }
}

/** Booking owns booking state; Guest only asks which bookings still need a profile or an identity. */
fun interface GuestBookingReferences {
    fun find(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReference>
}

/** Public pre-check-in URL of an accommodation; clients generate its QR image. */
data class GuestDeclarationLink(
    val url: String,
)

fun interface GuestDeclarationLinks {
    fun render(accommodationId: String): GuestDeclarationLink
}

/**
 * Seals personal data with AES-256-GCM bound to `accommodationId|identityId` and derives the keyed document
 * hash. Implementations never log plaintext and raise [GuestProtectionUnavailable] when keys are missing.
 */
interface PersonalDataProtection {
    fun sealContact(
        accommodationId: String,
        guestId: String,
        contact: com.diid.stayflow.guest.domain.model.GuestContact,
    ): SealedPersonalData

    fun openContact(
        accommodationId: String,
        guestId: String,
        sealed: SealedPersonalData,
    ): com.diid.stayflow.guest.domain.model.GuestContact

    fun contactHash(
        accommodationId: String,
        field: String,
        value: String,
    ): String

    fun seal(
        accommodationId: String,
        identityId: String,
        data: PersonalData,
    ): SealedPersonalData

    fun open(
        accommodationId: String,
        identityId: String,
        sealed: SealedPersonalData,
    ): PersonalData

    fun identityHash(
        accommodationId: String,
        document: DocumentKey,
    ): String
}

/** Check-in group secrets: the QR code and the browser token, which is stored only as its SHA-256 hex. */
interface CheckinGroupSecrets {
    fun newCode(): String

    fun newToken(): String

    fun hash(token: String): String
}

class GuestProtectionUnavailable(
    message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause)
