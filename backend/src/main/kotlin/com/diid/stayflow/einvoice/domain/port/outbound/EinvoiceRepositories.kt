package com.diid.stayflow.einvoice.domain.port.outbound

import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.ProviderAttempt
import com.diid.stayflow.einvoice.domain.model.ProviderConfig
import java.time.Instant

/** Invoice reference found by the reconcile job across accommodations. */
data class EinvoiceRef(
    val accommodationId: String,
    val id: String,
    val serial: String,
)

/** Every query filters by accommodation; [find] with `lock` holds the row `FOR UPDATE` until commit. */
interface EinvoiceRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Einvoice?

    /** The booking's invoices that are not CANCELLED: at most one per folio, by the partial unique index. */
    fun findActiveByBooking(
        accommodationId: String,
        bookingId: String,
    ): List<Einvoice>

    /** The folio's active invoice, if any. Plain reads avoid invoice/folio row lock inversion. */
    fun findFinancial(
        accommodationId: String,
        folioId: String,
    ): List<Einvoice>

    /** The folio's newest invoice in any status; the checkout draft never recreates a cancelled one. */
    fun findLatestByFolio(
        accommodationId: String,
        folioId: String,
    ): Einvoice?

    fun insert(invoice: Einvoice)

    /** Writes every mutable column and bumps `version`; lines change only through [replaceLines]. */
    fun update(invoice: Einvoice): Einvoice

    /** Replaces the lines and the header amounts of a booking invoice that follows its folio; bumps `version`. */
    fun replaceLines(invoice: Einvoice): Einvoice

    fun delete(
        accommodationId: String,
        id: String,
    )

    /** Newest first; returns up to `size + 1` rows so the caller can tell whether another page exists. */
    fun list(
        accommodationId: String,
        status: EinvoiceStatus?,
        page: Int,
        size: Int,
    ): List<Einvoice>

    fun countByStatus(accommodationId: String): Map<EinvoiceStatus, Long>

    /** Highest `NNNN` among codes starting with [prefix] (`EIV26-`). */
    fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int?

    /** Conditional REVIEWED → ISSUING claim; false when another caller moved the invoice first. */
    fun claimIssuing(
        accommodationId: String,
        id: String,
        staleAt: Instant,
        now: Instant,
    ): Boolean

    /** ISSUING claims older than their stale deadline, oldest first. */
    fun staleIssuing(
        now: Instant,
        limit: Int,
    ): List<EinvoiceRef>

    /** PROCESSING invoices with a transaction id whose next reconcile is due and whose lease expired. */
    fun dueProcessing(
        now: Instant,
        limit: Int,
    ): List<EinvoiceRef>

    /** Takes the reconcile lease and counts the attempt; false when the invoice is not due any more. */
    fun leaseReconcile(
        accommodationId: String,
        id: String,
        now: Instant,
        leaseUntil: Instant,
    ): Boolean

    fun releaseLease(
        accommodationId: String,
        id: String,
        leaseUntil: Instant,
    )
}

interface ProviderAttemptRepository {
    fun insert(attempt: ProviderAttempt)

    fun exists(
        accommodationId: String,
        einvoiceId: String,
    ): Boolean
}

/** `integration_configs` rows of provider `MISA`. */
interface ProviderConfigRepository {
    fun find(
        accommodationId: String,
        lock: Boolean = false,
    ): ProviderConfig?

    fun save(config: ProviderConfig)
}
