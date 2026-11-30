package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.CreateEinvoiceCommand
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBookings
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScope
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolio
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolioMissing
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceGuests
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceLocks
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceReceivables
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceRoomStays
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.invalidAmount
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.exception.missing
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.EinvoiceLine
import com.diid.stayflow.einvoice.domain.model.EinvoiceProviderState
import com.diid.stayflow.einvoice.domain.model.EinvoiceSettings
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.DraftLine
import com.diid.stayflow.einvoice.domain.service.EinvoiceAmounts
import com.diid.stayflow.einvoice.domain.service.EinvoiceInput
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import java.util.UUID

/**
 * Builds and stores DRAFT invoices (contract 07 §3 "Tạo nháp"). Seller, serial and template are copied from
 * `einvoice.config`; lines come from the request, else the folio charges (room charges as nights, [roomStays]), else
 * one stay line of the folio total. A booking draft's buyer is the debtor its balance was transferred to, else the
 * booker (CO-07).
 */
class EinvoiceDrafts(
    private val invoices: EinvoiceRepository,
    private val locks: EinvoiceLocks,
    private val policies: EinvoicePolicies,
    private val bookings: EinvoiceBookings,
    private val guests: EinvoiceGuests,
    private val roomStays: EinvoiceRoomStays,
    private val receivables: EinvoiceReceivables,
    private val audit: EinvoiceAudit,
    private val financialScopes: EinvoiceFinancialScopes,
) {
    fun create(
        scope: EinvoiceScope,
        command: CreateEinvoiceCommand,
    ): Einvoice {
        val requested =
            command.lines?.let { lines ->
                EinvoiceInput.lineCount(lines.size)
                lines.mapIndexed { index, line ->
                    EinvoiceInput.line(index, line.description, line.unit, line.quantity, line.unitPrice, line.refType, line.refId)
                }
            }
        val buyer =
            EinvoiceBuyer(
                EinvoiceInput.optional("buyerName", command.buyerName, 160) ?: "",
                EinvoiceInput.optional("buyerLegalName", command.buyerLegalName, 160),
                EinvoiceInput.taxCode("buyerTaxCode", command.buyerTaxCode),
                EinvoiceInput.optional("buyerAddress", command.buyerAddress, 300),
                EinvoiceInput.email("buyerEmail", command.buyerEmail),
                EinvoiceInput.optional("buyerPhone", command.buyerPhone, 20),
            )
        val paymentMethod = EinvoiceInput.optional("paymentMethod", command.paymentMethod, 40)
        val vatPercent = EinvoiceInput.percent("vatPercent", command.vatPercent)
        val baseAmount = EinvoiceInput.baseAmount(command.baseAmount)
        val note = EinvoiceInput.optional("note", command.note, 1000)
        val requestedBookingId = EinvoiceInput.optional("bookingId", command.bookingId, 200)
        val folioId = EinvoiceInput.optional("folioId", command.folioId, 200)
        val financial =
            try {
                when {
                    folioId != null -> financialScopes.read(scope.id, folioId)
                    requestedBookingId != null -> financialScopes.forBooking(scope.id, requestedBookingId)
                    else -> null
                }
            } catch (_: EinvoiceFolioMissing) {
                missing("Folio not found")
            }
        if (requestedBookingId != null &&
            financial?.bookingId != requestedBookingId
        ) {
            invalidField("bookingId", "Booking does not own this folio")
        }
        val bookingId = financial?.bookingId ?: requestedBookingId
        val settings = policies.read(scope.id)
        var buyerName = buyer.name.ifEmpty { null }
        var drafts = requested?.ifEmpty { null }
        if (financial != null) {
            locks.acquire(scope.id, financialLock(financial.folioId))
            invoices.findFinancial(scope.id, financial.folioId).firstOrNull()?.let {
                conflict("The folio already has an active e-invoice", params = mapOf("einvoiceId" to it.id))
            }
            val booking = bookingId?.let { bookings.find(scope.id, it) ?: missing("Booking not found") }
            buyerName = buyerName ?: debtor(scope.id, financial.folio) ?: booking?.let { guests.fullName(scope.id, it.bookerGuestId) }
            drafts = drafts ?: folioDrafts(scope.id, bookingId, financial.folio)
        }
        if (drafts == null && baseAmount != null) {
            drafts = listOf(DraftLine(MANUAL_SERVICE, EinvoiceAmounts.DEFAULT_UNIT, 1, baseAmount))
        }
        return insert(
            scope,
            settings,
            bookingId,
            buyer.copy(name = buyerName ?: invalidField("buyerName", "buyerName is required")),
            paymentMethod,
            EinvoiceRules.draftVatPercent(vatPercent, settings),
            drafts ?: invalidAmount("lines, bookingId or baseAmount is required"),
            note,
            financial,
        )
    }

    /**
     * Idempotent checkout draft, one per folio: a folio's existing invoice wins, its lines rebuilt from the final folio
     * while it still follows it; none when VAT is off or the folio total is not positive. A booking without a folio throws
     * [EinvoiceFolioMissing] for the caller to end the transaction first. The buyer is the debtor the balance was
     * transferred to (CO-07), else the booker; an existing invoice keeps the buyer it has.
     */
    fun checkout(
        scope: EinvoiceScope,
        bookingId: String,
        buyerSnapshot: String? = null,
        capturedVat: CheckoutDraftVat? = null,
    ): List<Einvoice> {
        if (bookingId.isBlank() || bookings.find(scope.id, bookingId) == null) missing("Booking not found")
        return financialScopes.ofBooking(scope.id, bookingId).mapNotNull { checkoutFinancial(scope, it, buyerSnapshot, capturedVat) }
    }

    fun checkoutFinancial(
        scope: EinvoiceScope,
        financial: EinvoiceFinancialScope,
        buyerSnapshot: String? = null,
        capturedVat: CheckoutDraftVat? = null,
    ): Einvoice? {
        locks.acquire(scope.id, financialLock(financial.folioId))
        invoices.findLatestByFolio(scope.id, financial.folioId)?.let { latest ->
            if (!EinvoiceRules.followsFolio(latest) || financial.folio.total <= 0) return latest
            return follow(scope, invoices.find(scope.id, latest.id, lock = true) ?: latest)
        }
        val settings = policies.read(scope.id)
        val vatPercent = if (capturedVat != null) capturedVat.percent else settings.vatPercent.takeIf { settings.vatEnabled }
        if (vatPercent == null || financial.folio.total <= 0) return null
        val booking = financial.bookingId?.let { bookings.find(scope.id, it) ?: missing("Booking not found") }
        val buyerName =
            debtor(scope.id, financial.folio)
                ?: EinvoiceInput.optional("buyerName", buyerSnapshot, 160)
                ?: booking?.let { guests.fullName(scope.id, it.bookerGuestId) }?.takeIf { it.isNotBlank() }.orEmpty()
        return insert(
            scope,
            settings,
            financial.bookingId,
            EinvoiceBuyer(buyerName),
            null,
            vatPercent,
            folioDrafts(scope.id, financial.bookingId, financial.folio),
            null,
            financial,
        )
    }

    /**
     * Rebuilds a booking invoice that still follows its folio (EinvoiceRules.followsFolio) from the folio's current
     * charges at the invoice's VAT rate; buyer, payment method, note, code and status stay. Call with the invoice locked.
     */
    fun follow(
        scope: EinvoiceScope,
        invoice: Einvoice,
    ): Einvoice {
        val lines = folioLines(invoice) ?: return invoice
        if (EinvoiceRules.sameLines(invoice.lines, lines)) return invoice
        val totals = EinvoiceAmounts.totals(lines)
        val updated =
            invoices.replaceLines(
                invoice.copy(
                    baseAmount = totals.baseAmount,
                    vatAmount = totals.vatAmount,
                    total = totals.total,
                    lines = lines,
                    updatedAt = scope.now,
                ),
            )
        audit.record(
            EinvoiceAuditEvent(
                scope.id,
                "einvoice.lines_updated",
                scope.actor?.type ?: "SYSTEM",
                scope.actor?.id,
                "einvoice",
                updated.id,
                scope.now,
                before = invoice.auditSnapshot(),
                after = updated.auditSnapshot(),
                links = updated.auditLinks(),
            ),
        )
        return updated
    }

    /** Refuses to issue a booking invoice whose lines the folio no longer has: preview or export it again first. */
    fun requireFollowing(invoice: Einvoice) {
        folioLines(invoice)?.let { EinvoiceRules.requireFolioLines(invoice, it) }
    }

    private fun folioLines(invoice: Einvoice): List<EinvoiceLine>? {
        if (!EinvoiceRules.followsFolio(invoice)) return null
        val financial =
            try {
                when {
                    invoice.folioId != null -> {
                        financialScopes.read(invoice.accommodationId, invoice.folioId)
                    }

                    invoice.bookingId != null -> {
                        financialScopes.forBooking(invoice.accommodationId, invoice.bookingId)
                    }

                    else -> {
                        return null
                    }
                }
            } catch (_: EinvoiceFolioMissing) {
                return null
            }
        return EinvoiceAmounts.lines(
            folioDrafts(invoice.accommodationId, financial.bookingId, financial.folio),
            invoice.vatPercent,
        ) { UUID.randomUUID().toString() }
    }

    /**
     * CO-07, as OPERA and ezCloud bill a city-ledger stay to the account it was transferred to: the one debtor of the
     * folio's standing DIRECT_BILL receivables, by finance's current name. None, or several, leaves the buyer as before.
     */
    private fun debtor(
        accommodationId: String,
        folio: EinvoiceFolio,
    ): String? =
        receivables
            .parties(accommodationId, folio.transferDebtIds)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
            .singleOrNull()

    private fun folioDrafts(
        accommodationId: String,
        bookingId: String?,
        folio: EinvoiceFolio,
    ): List<DraftLine> {
        val stays =
            if (bookingId != null &&
                folio.charges.any { it.type == "ROOM" }
            ) {
                roomStays.read(accommodationId, bookingId)
            } else {
                emptyList()
            }
        return EinvoiceAmounts.fromFolio(folio.charges, stays).ifEmpty { listOf(EinvoiceAmounts.stayLine(folio.total)) }
    }

    private fun insert(
        scope: EinvoiceScope,
        settings: EinvoiceSettings,
        bookingId: String?,
        buyer: EinvoiceBuyer,
        paymentMethod: String?,
        vatPercent: Int,
        drafts: List<DraftLine>,
        note: String?,
        financial: EinvoiceFinancialScope? = null,
    ): Einvoice {
        val lines = EinvoiceAmounts.lines(drafts, vatPercent) { UUID.randomUUID().toString() }
        val totals = EinvoiceAmounts.totals(lines)
        val invoice =
            Einvoice(
                UUID.randomUUID().toString(),
                scope.id,
                nextCode(scope),
                bookingId,
                settings.issueMode,
                settings.provider,
                EinvoiceStatus.DRAFT,
                buyer,
                settings.seller,
                settings.serial ?: "1C%02dTYY".format(scope.today.year % 100),
                settings.template,
                paymentMethod ?: DEFAULT_PAYMENT_METHOD,
                totals.baseAmount,
                vatPercent,
                totals.vatAmount,
                totals.total,
                null,
                null,
                null,
                null,
                null,
                EinvoiceProviderState(UUID.randomUUID().toString()),
                null,
                null,
                note,
                0,
                scope.actor,
                scope.now,
                scope.now,
                lines,
                financial?.folioId,
            )
        invoices.insert(invoice)
        audit.record(
            EinvoiceAuditEvent(
                scope.id,
                "einvoice.created",
                scope.actor?.type ?: "SYSTEM",
                scope.actor?.id,
                "einvoice",
                invoice.id,
                scope.now,
                before = emptyMap(),
                after = invoice.auditSnapshot(),
                links = invoice.auditLinks(),
                deduplicationKey = "einvoice.created:${invoice.id}",
            ),
        )
        return invoice
    }

    /** `EIV<YY>-<NNNN>`: max + 1 within the business year, generated under the accommodation's code lock. */
    private fun nextCode(scope: EinvoiceScope): String {
        locks.acquire(scope.id, "einvoice:code:$CODE_PREFIX")
        val prefix = "%s%02d-".format(CODE_PREFIX, scope.today.year % 100)
        val sequence = (invoices.lastCodeSequence(scope.id, prefix) ?: 0) + 1
        return prefix + "%04d".format(sequence)
    }

    private fun financialLock(folioId: String) = "einvoice:folio:$folioId"

    private companion object {
        const val CODE_PREFIX = "EIV"
        const val DEFAULT_PAYMENT_METHOD = "TM/CK"
        const val MANUAL_SERVICE = "Dịch vụ khách sạn"
    }
}
