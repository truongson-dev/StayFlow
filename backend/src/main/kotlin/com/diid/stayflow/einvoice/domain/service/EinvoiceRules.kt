package com.diid.stayflow.einvoice.domain.service

import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.invalidAmount
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.exception.invalidTransition
import com.diid.stayflow.einvoice.domain.exception.outcomeUnknown
import com.diid.stayflow.einvoice.domain.exception.providerNotConfigured
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceLine
import com.diid.stayflow.einvoice.domain.model.EinvoiceSettings
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus

/** Operator rules of contract 07 §3, ported from DiPMS `einvoices.service.ts` and `misa-einvoice-issuance.service.ts`. */
object EinvoiceRules {
    private val EDITABLE = setOf(EinvoiceStatus.DRAFT, EinvoiceStatus.EXPORTED, EinvoiceStatus.FAILED)
    val PREVIEWABLE = setOf(EinvoiceStatus.DRAFT, EinvoiceStatus.EXPORTED, EinvoiceStatus.REVIEWED, EinvoiceStatus.FAILED)
    private val SUBMITTED = setOf(EinvoiceStatus.AWAITING_SIGNATURE, EinvoiceStatus.PROCESSING, EinvoiceStatus.ISSUED)
    private val UNSENT = setOf(EinvoiceStatus.DRAFT, EinvoiceStatus.EXPORTED, EinvoiceStatus.REVIEWED, EinvoiceStatus.FAILED)
    const val MAX_PROVIDER_LINES = 400

    /** Only buyer data, payment method and note change, and only before the invoice left StayFlow. */
    fun requireEditable(invoice: Einvoice) {
        if (invoice.providerState.outcomeUnknown) outcomeUnknown()
        if (invoice.status !in EDITABLE) notAllowed(invoice, "EDIT")
    }

    /**
     * An untouched DRAFT, or a locally CANCELLED invoice that was never exported, previewed or sent to MISA.
     * [attempted] is true once any MISA call was recorded for the invoice.
     */
    fun deletable(
        invoice: Einvoice,
        attempted: Boolean,
    ): Boolean {
        val untouchedDraft = invoice.status == EinvoiceStatus.DRAFT && invoice.cancelReason == null
        val localCancel = invoice.status == EinvoiceStatus.CANCELLED && !invoice.cancelReason.isNullOrBlank()
        val provider = invoice.providerState
        return (untouchedDraft || localCancel) &&
            !attempted &&
            invoice.exportedAt == null &&
            invoice.issuedAt == null &&
            invoice.invoiceNo == null &&
            provider.previewUrl == null &&
            provider.externalId == null &&
            provider.transactionId == null &&
            !provider.outcomeUnknown
    }

    fun requireDeletable(
        invoice: Einvoice,
        attempted: Boolean,
    ) {
        if (!deletable(invoice, attempted)) notAllowed(invoice, "DELETE")
    }

    /**
     * The operator settles MISA by hand: an invoice MISA holds (an unsigned draft, an issued invoice, or a FAILED one
     * of unknown outcome or with a TransactionID) is cancelled here once its draft was deleted, or the invoice
     * cancelled, in MISA. ISSUING and PROCESSING stay with the reconcile job.
     */
    fun requireCancellable(
        invoice: Einvoice,
        reason: String?,
    ): String {
        invoice.status.requireMoveTo(EinvoiceStatus.CANCELLED)
        return reason?.trim()?.ifEmpty { null } ?: invalidField("reason", "reason is required")
    }

    /**
     * The folio is the only source of a booking invoice's content until the invoice reaches MISA or is recorded issued:
     * the checkout draft, a preview and an export rebuild its lines from the folio, and issuing refuses lines the folio
     * no longer has. A FAILED invoice with a MISA TransactionID or an unknown outcome may already be held by MISA.
     */
    fun followsFolio(invoice: Einvoice): Boolean =
        (invoice.folioId != null || invoice.bookingId != null) &&
            invoice.status in UNSENT &&
            invoice.providerState.transactionId == null &&
            !invoice.providerState.outcomeUnknown

    /** Submission can already exist at the provider, including an ambiguous FAILED outcome. */
    fun protectsFinancialScope(invoice: Einvoice): Boolean =
        invoice.status in
            setOf(
                EinvoiceStatus.ISSUING,
                EinvoiceStatus.AWAITING_SIGNATURE,
                EinvoiceStatus.PROCESSING,
                EinvoiceStatus.ISSUED,
            ) ||
            (
                invoice.status == EinvoiceStatus.FAILED &&
                    (invoice.providerState.outcomeUnknown || invoice.providerState.transactionId != null)
            )

    /** The immutable invoice lines identify the existing charges they cover, including repeated nightly runs. */
    fun coveredChargeIds(invoice: Einvoice): Set<String>? {
        val sourceTypes = setOf("ROOM", "DISCOUNT", "SURCHARGE", "SERVICE", "EXTRA", "ADJUSTMENT", "CANCELLATION_FEE")
        val references = invoice.lines.map { line -> line.refId?.takeIf { line.refType in sourceTypes } }
        return references.takeIf { it.isNotEmpty() && it.all { id -> id != null } }?.filterNotNull()?.toSet()
    }

    /** Same content line by line; ids and the derived amounts do not count. */
    fun sameLines(
        current: List<EinvoiceLine>,
        folio: List<EinvoiceLine>,
    ): Boolean = current.map(::content) == folio.map(::content)

    fun requireFolioLines(
        invoice: Einvoice,
        folio: List<EinvoiceLine>,
    ) {
        if (!sameLines(invoice.lines, folio)) {
            conflict(
                "The folio changed since the invoice was prepared; preview or export it again",
                "EINVOICE_FOLIO_CHANGED",
                mapOf("total" to invoice.total, "folioTotal" to folio.sumOf { it.total }),
            )
        }
    }

    private fun content(line: EinvoiceLine) =
        listOf(
            line.lineNo,
            line.description,
            line.unit,
            line.quantity,
            line.unitPrice,
            line.vatPercent,
            line.vatAmount,
            line.refType,
            line.refId,
        )

    /**
     * VAT rate of a draft created by hand: the requested rate, else `tax.vat`. While `tax.vat` is disabled the draft
     * carries no VAT, so a blank rate means 0 and any other rate is refused.
     */
    fun draftVatPercent(
        requested: Int?,
        settings: EinvoiceSettings,
    ): Int {
        if (settings.vatEnabled) return requested ?: settings.vatPercent
        if (requested != null && requested != 0) invalidField("vatPercent", "vatPercent must be 0 while VAT is disabled")
        return 0
    }

    fun requireExportable(invoice: Einvoice) {
        if (invoice.status == EinvoiceStatus.CANCELLED) notAllowed(invoice, "EXPORT")
    }

    /**
     * The operator records the number MISA gave: a draft or export issued from the xlsx, an unsigned MISA draft once
     * signed in MISA, or a FAILED invoice MISA may still hold (see [reconcileBase]) that the operator found issued there.
     */
    fun requireManualIssue(invoice: Einvoice) {
        reconcileBase(invoice).requireMoveTo(EinvoiceStatus.ISSUED)
    }

    fun requireMisa(invoice: Einvoice) {
        if (!invoice.misaApi) providerNotConfigured("The invoice is not issued through the MISA API")
    }

    fun requirePreviewable(invoice: Einvoice) {
        requireMisa(invoice)
        if (invoice.providerState.outcomeUnknown) outcomeUnknown()
        if (invoice.status !in PREVIEWABLE) invoice.status.requireMoveTo(EinvoiceStatus.REVIEWED)
    }

    /**
     * A FAILED invoice with a MISA TransactionID may have been issued in MISA after all (the reconcile job gave up);
     * MISA's status must be read before it is previewed or sent again (E5).
     */
    fun requiresProviderCheck(invoice: Einvoice): Boolean =
        invoice.status == EinvoiceStatus.FAILED && invoice.providerState.transactionId != null

    /** False when the invoice was already submitted, so a repeated issue returns it unchanged. */
    fun requireIssuable(invoice: Einvoice): Boolean {
        requireMisa(invoice)
        if (invoice.status in SUBMITTED) return false
        if (invoice.providerState.outcomeUnknown) outcomeUnknown()
        // Only a fresh preview may be submitted: FAILED → ISSUING of the table is a reconcile move, not an issue.
        if (invoice.status != EinvoiceStatus.REVIEWED) invalidTransition(invoice.status.name, EinvoiceStatus.ISSUING.name)
        return true
    }

    /**
     * Reconcile applies what MISA reports. A FAILED invoice whose submission outcome is unknown, or that already has a
     * MISA TransactionID (the automatic reconcile gave up), may still be issued in MISA, so it reconciles as if it
     * were still ISSUING and stays FAILED unless MISA reports progress.
     */
    fun reconcileBase(invoice: Einvoice): EinvoiceStatus =
        if (invoice.status == EinvoiceStatus.FAILED &&
            (invoice.providerState.outcomeUnknown || invoice.providerState.transactionId != null)
        ) {
            EinvoiceStatus.ISSUING
        } else {
            invoice.status
        }

    fun requireReconcileMove(
        invoice: Einvoice,
        target: EinvoiceStatus,
    ) {
        val base = reconcileBase(invoice)
        if (base != target) base.requireMoveTo(target)
    }

    /**
     * MISA payload checks of DiPMS `mapMisaInvoice`: stable RefID, serial, template and buyer; 1–400 lines; every
     * line `amount = unitPrice × quantity` and `total = amount + vat`; the header equal to the sums of the lines.
     */
    fun requireProviderPayload(invoice: Einvoice) {
        if (invoice.serial.isBlank()) providerNotConfigured("The MISA serial is missing", mapOf("providerCode" to "MISA_SERIES_REQUIRED"))
        if (invoice.template.isNullOrBlank()) {
            providerNotConfigured("The MISA template is missing", mapOf("providerCode" to "MISA_TEMPLATE_REQUIRED"))
        }
        if (invoice.buyer.name.isBlank()) invalidField("buyerName", "buyerName is required")
        if (invoice.lines.isEmpty() || invoice.lines.size > MAX_PROVIDER_LINES) {
            invalidAmount("MISA accepts 1 to $MAX_PROVIDER_LINES lines", mapOf("providerCode" to "MISA_LINES_LIMIT"))
        }
        invoice.lines.forEach { line ->
            if (line.amount != line.unitPrice * line.quantity || line.total != line.amount + line.vatAmount) {
                invalidAmount("Line ${line.lineNo} totals do not match", mapOf("providerCode" to "MISA_LINE_TOTAL_MISMATCH"))
            }
        }
        if (invoice.lines.sumOf { it.amount } != invoice.baseAmount ||
            invoice.lines.sumOf { it.vatAmount } != invoice.vatAmount ||
            invoice.lines.sumOf { it.total } != invoice.total
        ) {
            invalidAmount("Line totals do not match the invoice", mapOf("providerCode" to "MISA_TOTAL_MISMATCH"))
        }
    }

    private fun notAllowed(
        invoice: Einvoice,
        action: String,
    ): Nothing =
        conflict(
            "$action is not allowed while the invoice is ${invoice.status}",
            "EINVOICE_INVALID_TRANSITION",
            mapOf("status" to invoice.status.name, "action" to action),
        )
}
