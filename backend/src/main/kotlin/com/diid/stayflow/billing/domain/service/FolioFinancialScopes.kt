package com.diid.stayflow.billing.domain.service

import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.InvoiceSourceLock

/** Lines an invoice already took never change. */
class FolioFinancialScopes {
    fun requireUnchanged(
        lockedScopes: List<InvoiceSourceLock>,
        sources: List<FolioCharge>,
        nextCharges: List<FolioCharge>,
    ) {
        val existingIds = sources.map { it.id }.toSet()
        lockedScopes.forEach { locked ->
            // Unmapped legacy lines protect existing sources conservatively; new unbilled consumption remains postable.
            val coveredIds = locked.coveredChargeIds?.takeIf { existingIds.containsAll(it) } ?: existingIds
            val before = sources.filter { it.id in coveredIds }.sortedBy { it.id }.map(::signature)
            val after = nextCharges.filter { it.id in coveredIds }.sortedBy { it.id }.map(::signature)
            if (before != after) conflict("An issued or submitted invoice protects this settlement", "BILLING_INVOICE_SCOPE_LOCKED")
        }
    }

    private fun signature(charge: FolioCharge) =
        listOf(charge.id, charge.type, charge.description, charge.amount, charge.vatPercent, charge.vatAmount, charge.ref)
}
