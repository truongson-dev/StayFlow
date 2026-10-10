package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.outbound.FinanceAccommodations
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import java.time.ZoneId

class PropertyFinanceAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : FinanceAccommodations {
    override fun read(accommodationId: String): FinanceAccommodation =
        financeContext {
            val mode = accommodations.execute(accommodationId)
            FinanceAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}
