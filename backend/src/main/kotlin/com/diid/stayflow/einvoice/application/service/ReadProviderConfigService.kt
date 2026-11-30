package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReadProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository

class ReadProviderConfigService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val configs: ProviderConfigRepository,
    private val settings: ProviderSettings,
) : ReadProviderConfigUseCase {
    override fun execute(query: AccommodationEinvoiceQuery) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(query.accommodationId, EinvoicePermission.PROVIDER_MANAGE)
                configs.find(scope.id)?.let(settings::result)
            }
        }
}
