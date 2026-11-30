package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase

/** `tax.vat` of the accommodation; configuration validated the percent it stores. */
class ConfigurationBillingVatAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : BillingVatRates {
    override fun percent(accommodationId: String): Int =
        billingContext {
            val vat = policies.execute(accommodationId).vat
            if (vat.enabled) vat.percent else 0
        }
}
