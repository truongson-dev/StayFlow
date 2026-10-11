package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingAccommodations
import com.diid.stayflow.billing.domain.model.BillingAccommodation
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import java.time.ZoneId

class PropertyBillingAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : BillingAccommodations {
    override fun read(accommodationId: String): BillingAccommodation =
        billingContext {
            val mode = accommodations.execute(accommodationId)
            BillingAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}
