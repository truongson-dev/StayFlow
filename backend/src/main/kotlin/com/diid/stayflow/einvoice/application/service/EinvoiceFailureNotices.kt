package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFailureMail
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceNoticeFailures
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwners
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus

/**
 * The one place an invoice that moved into FAILED tells its Owner, whether the failure came from issuing, from the stale
 * claim sweep, from the reconcile limit or from a reconcile that observed the provider's refusal. An invoice that was
 * already FAILED is not announced again. The Owner is not mailed about a failure they just triggered themself, since the
 * request already answered them. A notice that cannot be prepared never undoes the status change.
 */
class EinvoiceFailureNotices(
    private val owners: EinvoiceOwners,
    private val mail: EinvoiceFailureMail,
    private val failures: EinvoiceNoticeFailures,
) {
    fun moved(
        before: EinvoiceStatus,
        invoice: Einvoice,
        actorType: String?,
    ) {
        if (before == EinvoiceStatus.FAILED || invoice.status != EinvoiceStatus.FAILED || actorType == OWNER) return
        try {
            owners.contact(invoice.accommodationId)?.let { mail.failed(it, invoice.code, invoice.buyer.name, invoice.total) }
        } catch (_: RuntimeException) {
            failures.report(invoice.id)
        }
    }

    private companion object {
        const val OWNER = "OWNER"
    }
}
