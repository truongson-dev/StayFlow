package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAccommodations
import com.diid.stayflow.einvoice.domain.model.EinvoiceAccommodation
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import java.time.ZoneId

class PropertyEinvoiceAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : EinvoiceAccommodations {
    override fun read(accommodationId: String): EinvoiceAccommodation =
        einvoiceContext {
            val mode = accommodations.execute(accommodationId)
            EinvoiceAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}
