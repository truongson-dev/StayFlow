package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.result.SettledReceivableRefundSourceResult
import com.diid.stayflow.billing.domain.model.PaymentKind

/** The original receipt is visible only within its selected settlement; reading never creates a debt or payout. */
internal fun FolioState.receivableRefundSources(receivables: BillingReceivables): List<SettledReceivableRefundSourceResult> {
    val originals = funds.filter { it.kind == PaymentKind.PAYMENT && it.onAccount }
    if (originals.isEmpty()) return emptyList()
    val sources =
        receivables.balances(
            folio.accommodationId,
            originals.map { it.id }.toSet(),
            lock = false,
            debtIds = originals.associate { it.id to requireNotNull(it.debtId) },
        )
    return originals.mapNotNull { payment ->
        val held = heldFrom(payment)
        sources[payment.id]?.takeIf { minOf(it.settled, held) > 0L }?.let {
            SettledReceivableRefundSourceResult(
                payment.id,
                it.debtId,
                it.partyName,
                payment.method.name,
                minOf(it.settled, held),
            )
        }
    }
}
