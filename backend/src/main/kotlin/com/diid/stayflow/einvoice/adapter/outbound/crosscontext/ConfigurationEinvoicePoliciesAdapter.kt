package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.domain.model.EinvoiceIssueMode
import com.diid.stayflow.einvoice.domain.model.EinvoiceProvider
import com.diid.stayflow.einvoice.domain.model.EinvoiceSeller
import com.diid.stayflow.einvoice.domain.model.EinvoiceSettings
import com.diid.stayflow.einvoice.domain.model.ProviderMode

/** `einvoice.config` and `tax.vat` of the accommodation; configuration validated the enum values it stores. */
class ConfigurationEinvoicePoliciesAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : EinvoicePolicies {
    override fun read(accommodationId: String): EinvoiceSettings =
        einvoiceContext {
            val all = policies.execute(accommodationId)
            val config = all.einvoiceConfig
            EinvoiceSettings(
                EinvoiceIssueMode.valueOf(config.issueMode),
                config.provider?.let(EinvoiceProvider::valueOf),
                ProviderMode.valueOf(config.providerMode),
                EinvoiceSeller(
                    config.sellerName.blankToNull(),
                    config.sellerTaxCode.blankToNull(),
                    config.sellerAddress.blankToNull(),
                    config.sellerPhone.blankToNull(),
                    config.sellerEmail.blankToNull(),
                    config.sellerBankAccount.blankToNull(),
                    config.sellerBankName.blankToNull(),
                ),
                config.serial.blankToNull(),
                config.template.blankToNull(),
                all.vat.enabled,
                all.vat.percent,
            )
        }

    private fun String.blankToNull() = trim().ifEmpty { null }
}
