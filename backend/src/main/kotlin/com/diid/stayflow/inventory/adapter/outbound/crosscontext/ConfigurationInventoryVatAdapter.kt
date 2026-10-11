package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates

/** `tax.vat` of the accommodation, the same percent billing adds to folio lines with VAT. */
class ConfigurationInventoryVatAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : InventoryVatRates {
    override fun percent(accommodationId: String): Int = snapshotPercent(accommodationId) ?: 0

    override fun snapshotPercent(accommodationId: String): Int? =
        inventoryContext {
            val vat = policies.execute(accommodationId).vat
            if (vat.enabled) vat.percent else null
        }
}
