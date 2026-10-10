package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingVatRates

/** `tax.vat` of the accommodation; PmsPoliciesUnavailable becomes PRICING_UNAVAILABLE. */
class ConfigurationVatAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : PricingVatRates {
    override fun percent(accommodationId: String): Int {
        val vat = pricingContext { policies.execute(accommodationId) }.vat
        return if (vat.enabled) vat.percent else 0
    }
}
