package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.providerError
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceAccommodation
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatusSource
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.util.UUID

/**
 * Applies what MISA reports (DiPMS `reconcileInternal`). A WebApp draft is read by RefID: PublishStatus 3 continues
 * with the Developer API status of its TransactionID, 2 fails, 1 keeps PROCESSING, 0 keeps AWAITING_SIGNATURE.
 * StatusCode 1 issues the invoice with its number and lookup link, 0 keeps PROCESSING, −1 fails. An explicit failure
 * clears the MISA ids and takes a new RefID (E6); an unconfirmed invoice whose draft MISA does not have fails as never
 * received (E7). The caller holds the provider lock of the invoice's serial.
 */
class MisaReconciler(
    private val work: EinvoiceUnitOfWork,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val desk: MisaDesk,
    private val gateway: EinvoiceProviderGateway,
    private val clock: Clock,
    private val audit: EinvoiceAudit,
    private val failures: EinvoiceFailureNotices,
) {
    fun reconcile(
        accommodation: EinvoiceAccommodation,
        id: String,
        actor: com.diid.stayflow.einvoice.application.command.EinvoiceActor? = null,
    ): Einvoice {
        val (invoice, connection) =
            work.execute {
                val invoice = ledger.require(accommodation.id, id)
                EinvoiceRules.requireMisa(invoice)
                if (invoice.status == EinvoiceStatus.ISSUED) return@execute invoice to null
                if (!readsDraft(invoice) && invoice.providerState.transactionId == null) {
                    conflict(
                        "Nothing to reconcile before the invoice is sent to MISA",
                        "EINVOICE_INVALID_TRANSITION",
                        mapOf("status" to invoice.status.name, "action" to "RECONCILE"),
                    )
                }
                invoice to desk.connection(accommodation.id, requireEnabled = false)
            }
        if (connection == null) return invoice
        val calls = desk.calls(accommodation.id, invoice.id, connection.mode)
        val outcome =
            try {
                desk.run(calls) { observe(invoice, connection, calls, accommodation) }
            } catch (failure: ProviderGatewayFailure) {
                providerError(failure.code, failure.message ?: failure.code)
            }
        return work.execute {
            val current = ledger.require(accommodation.id, id, lock = true)
            if (current.status == EinvoiceStatus.ISSUED) return@execute current
            EinvoiceRules.requireReconcileMove(current, outcome.status)
            val provider =
                when (outcome.settles) {
                    Settles.REJECTED -> current.providerState.rejected(UUID.randomUUID().toString())
                    Settles.NOT_RECEIVED -> current.providerState.notReceived()
                    null -> current.providerState
                }
            val updated =
                invoices.update(
                    current.copy(
                        status = outcome.status,
                        statusSource = if (outcome.status == current.status) current.statusSource else EinvoiceStatusSource.RECONCILE,
                        invoiceNo = outcome.invoiceNo ?: current.invoiceNo,
                        lookupCode = outcome.lookupCode ?: current.lookupCode,
                        lookupUrl = outcome.lookupUrl ?: current.lookupUrl,
                        issuedAt = outcome.issuedAt ?: current.issuedAt,
                        providerState =
                            provider.copy(
                                externalId = if (outcome.settles == null) outcome.externalId ?: provider.externalId else null,
                                transactionId = if (outcome.settles == null) outcome.transactionId ?: provider.transactionId else null,
                                outcomeUnknown = false,
                                nextReconcileAt = outcome.nextReconcileAt,
                            ),
                        updatedAt = clock.instant(),
                    ),
                )
            failures.moved(current.status, updated, actor?.type)
            val scope = EinvoiceScope(accommodation, actor, updated.updatedAt)
            if (current.auditSnapshot() != updated.auditSnapshot() ||
                actor != null
            ) {
                audit.record(
                    EinvoiceAuditEvent(
                        scope.id,
                        "einvoice.reconciled",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "einvoice",
                        updated.id,
                        scope.now,
                        before = current.auditSnapshot(),
                        after = updated.auditSnapshot(),
                        links = updated.auditLinks(),
                    ),
                )
            }
            updated
        }
    }

    private fun readsDraft(invoice: Einvoice) =
        invoice.status == EinvoiceStatus.AWAITING_SIGNATURE ||
            (invoice.providerState.transactionId == null && invoice.providerState.externalId != null)

    private fun observe(
        invoice: Einvoice,
        connection: MisaConnection,
        calls: MisaCalls,
        accommodation: EinvoiceAccommodation,
    ): Outcome {
        val provider = invoice.providerState
        if (!readsDraft(
                invoice,
            )
        ) {
            return byStatus(invoice, requireNotNull(provider.transactionId), null, null, connection, calls, accommodation)
        }
        val refId = provider.externalId ?: provider.refId
        val draft =
            try {
                calls.call(
                    ProviderAction.STATUS,
                    mapOf("refId" to refId),
                    { mapOf("publishStatus" to it.publishStatus, "transactionIdSet" to (it.transactionId != null)) },
                    { if (it.publishStatus == 2) it.errorCode ?: "MISA_WEB_DRAFT_FAILED" else null },
                ) { gateway.draftStatus(connection, refId) }
            } catch (failure: ProviderGatewayFailure) {
                // E7: an unconfirmed submission MISA holds no draft for never arrived; it fails and may be sent again.
                val unconfirmed = provider.outcomeUnknown || invoice.status == EinvoiceStatus.PROCESSING
                if (failure.code != DRAFT_MISSING || !unconfirmed) throw failure
                return Outcome(EinvoiceStatus.FAILED, settles = Settles.NOT_RECEIVED)
            }
        if (draft.publishStatus == 3) {
            val transactionId =
                draft.transactionId
                    ?: throw ProviderGatewayFailure(
                        "MISA_TRANSACTION_REQUIRED",
                        "MISA reports the draft published without a TransactionID",
                        false,
                    )
            return byStatus(invoice, transactionId, draft.invoiceNo, draft.invoiceCode, connection, calls, accommodation)
                .copy(externalId = draft.refId)
        }
        val status =
            when (draft.publishStatus) {
                2 -> EinvoiceStatus.FAILED
                1 -> EinvoiceStatus.PROCESSING
                else -> EinvoiceStatus.AWAITING_SIGNATURE
            }
        return Outcome(
            status,
            settles = if (status == EinvoiceStatus.FAILED) Settles.REJECTED else null,
            externalId = draft.refId,
            transactionId = draft.transactionId,
            invoiceNo = draft.invoiceNo,
            lookupCode = draft.invoiceCode,
            nextReconcileAt =
                if (status == EinvoiceStatus.PROCESSING && draft.transactionId != null) clock.instant().plus(RETRY_DELAY) else null,
        )
    }

    private fun byStatus(
        invoice: Einvoice,
        transactionId: String,
        draftInvoiceNo: String?,
        draftCode: String?,
        connection: MisaConnection,
        calls: MisaCalls,
        accommodation: EinvoiceAccommodation,
    ): Outcome {
        val status =
            calls.call(
                ProviderAction.STATUS,
                mapOf("transactionIdSet" to true),
                { mapOf("statusCode" to it.statusCode) },
                { if (it.statusCode == -1) it.errorCode ?: "MISA_ISSUE_FAILED" else null },
            ) { gateway.status(connection, transactionId) }
        val base = Outcome(EinvoiceStatus.PROCESSING, transactionId = transactionId, invoiceNo = draftInvoiceNo, lookupCode = draftCode)
        return when (status.statusCode) {
            0 -> {
                base.copy(nextReconcileAt = clock.instant().plus(RETRY_DELAY))
            }

            -1 -> {
                base.copy(status = EinvoiceStatus.FAILED, settles = Settles.REJECTED)
            }

            1 -> {
                val link =
                    calls.call(
                        ProviderAction.PUBLISH_VIEW,
                        mapOf("transactionIdSet" to true),
                        { mapOf("linkSet" to (it != null)) },
                    ) { gateway.publishView(connection, transactionId) }
                val invoiceNo =
                    status.invoiceNo ?: draftInvoiceNo ?: invoice.invoiceNo
                        ?: throw ProviderGatewayFailure(
                            "MISA_INVOICE_NO_MISSING",
                            "MISA reports the invoice issued without a number",
                            false,
                        )
                base.copy(
                    status = EinvoiceStatus.ISSUED,
                    invoiceNo = invoiceNo,
                    lookupUrl = link,
                    issuedAt = issuedAt(status.invoiceDate, accommodation) ?: clock.instant(),
                )
            }

            else -> {
                throw ProviderGatewayFailure("MISA_STATUS_UNKNOWN", "MISA returned an unsupported StatusCode", false)
            }
        }
    }

    /** MISA dates come as an instant, a local date-time or a date in the accommodation's time zone. */
    private fun issuedAt(
        value: String?,
        accommodation: EinvoiceAccommodation,
    ): Instant? {
        val text = value?.trim()?.ifEmpty { null } ?: return null
        return runCatching { OffsetDateTime.parse(text).toInstant() }.getOrNull()
            ?: runCatching { LocalDateTime.parse(text).atZone(accommodation.timeZone).toInstant() }.getOrNull()
            ?: runCatching { LocalDate.parse(text).atStartOfDay(accommodation.timeZone).toInstant() }.getOrNull()
    }

    private data class Outcome(
        val status: EinvoiceStatus,
        val externalId: String? = null,
        val transactionId: String? = null,
        val invoiceNo: String? = null,
        val lookupCode: String? = null,
        val lookupUrl: String? = null,
        val issuedAt: Instant? = null,
        val nextReconcileAt: Instant? = null,
        val settles: Settles? = null,
    )

    /** How a FAILED outcome settles the MISA ids: an explicit refusal (E6) or a draft MISA never received (E7). */
    private enum class Settles { REJECTED, NOT_RECEIVED }

    private companion object {
        val RETRY_DELAY: Duration = Duration.ofSeconds(60)
        const val DRAFT_MISSING = "MISA_WEB_DRAFT_DATA_MISSING"
    }
}
