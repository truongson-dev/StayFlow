package com.diid.stayflow.einvoice.application.port.outbound

import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceAccommodation
import com.diid.stayflow.einvoice.domain.model.EinvoiceSettings
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import com.diid.stayflow.einvoice.domain.service.FolioCharge
import com.diid.stayflow.einvoice.domain.service.RoomStay

interface EinvoiceUnitOfWork {
    /** Joins the caller's transaction or starts one. */
    fun <T> execute(block: () -> T): T

    /** Always a new transaction, so a failure never marks the caller's transaction rollback-only. */
    fun <T> executeNew(block: () -> T): T
}

fun interface EinvoiceIdentity {
    fun current(): EinvoiceActor
}

fun interface EinvoiceAuthorization {
    /** Permission and accommodation scope; throws EINVOICE_UNAUTHENTICATED/FORBIDDEN/NOT_FOUND. */
    fun require(
        actor: EinvoiceActor,
        accommodationId: String,
        permission: String,
    )
}

fun interface EinvoiceAccommodations {
    fun read(accommodationId: String): EinvoiceAccommodation
}

/** Whether the property's usable plan includes [permission]; no usable plan (none assigned or expired) includes nothing. */
fun interface EinvoiceSubscription {
    fun includes(
        accommodationId: String,
        permission: String,
    ): Boolean
}

fun interface EinvoicePolicies {
    fun read(accommodationId: String): EinvoiceSettings
}

/**
 * Billing's folio of a booking: signed pre-VAT charges oldest first with their VAT, the [total] owed including VAT, and
 * the receivables its balance was transferred to ([transferDebtIds], DIRECT_BILL payments, CO-07).
 */
data class EinvoiceFolio(
    val total: Long,
    val charges: List<FolioCharge>,
    val transferDebtIds: Set<String>,
)

/**
 * The booking has no folio. Billing's failure has already marked the joined transaction rollback-only, so callers
 * never recover inside that transaction: the checkout draft catches it only after its own transaction ended.
 */
class EinvoiceFolioMissing : RuntimeException("Folio not found")

fun interface EinvoiceFolios {
    /** Throws [EinvoiceFolioMissing] when the booking has no folio. */
    fun read(
        accommodationId: String,
        bookingId: String,
    ): EinvoiceFolio
}

/** CO-07: finance's current debtor names of the receivables that still stand among [debtIds]. */
fun interface EinvoiceReceivables {
    fun parties(
        accommodationId: String,
        debtIds: Set<String>,
    ): List<String>
}

data class EinvoiceBooking(
    val id: String,
    val code: String,
    val bookerGuestId: String,
)

fun interface EinvoiceBookings {
    fun find(
        accommodationId: String,
        bookingId: String,
    ): EinvoiceBooking?
}

/** The nights each room of a booking was priced on, so room charges read as nights (R7-05); empty when unknown. */
fun interface EinvoiceRoomStays {
    fun read(
        accommodationId: String,
        bookingId: String,
    ): List<RoomStay>
}

fun interface EinvoiceGuests {
    /** Full name of the guest profile, null when it is not in the accommodation. */
    fun fullName(
        accommodationId: String,
        guestId: String,
    ): String?
}

/** One-time codes of authentication bound to [material]; the material is stored only as a digest. */
interface EinvoiceActionVerification {
    fun request(
        actor: EinvoiceActor,
        material: EinvoiceVerificationAction,
    ): String

    /** False when the code is rejected; the failed attempt must still be committed. */
    fun consume(
        actor: EinvoiceActor,
        material: EinvoiceVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean
}

/** Transaction-scoped mutual exclusion per accommodation and key (codes, booking drafts). */
fun interface EinvoiceLocks {
    fun acquire(
        accommodationId: String,
        key: String,
    )
}

/**
 * Serializes MISA calls per `(accommodation, serial)` across instances. The lock is held outside any transaction so
 * the ISSUING claim commits before the HTTP call starts.
 */
interface EinvoiceProviderLocks {
    fun <T> withLock(
        accommodationId: String,
        serial: String,
        block: () -> T,
    ): T
}

/** Seals MISA credentials into `integration_configs.secret_ref`; the accommodation is bound as associated data. */
interface EinvoiceSecretSealer {
    fun seal(
        accommodationId: String,
        secret: ProviderSecret,
    ): String

    fun open(
        accommodationId: String,
        secretRef: String,
    ): ProviderSecret
}

fun interface EinvoiceWorkbook {
    /** The 18-column xlsx sheet of DiPMS for manual import into the provider's portal. */
    fun render(
        invoice: Einvoice,
        bookingCode: String?,
    ): ByteArray
}
