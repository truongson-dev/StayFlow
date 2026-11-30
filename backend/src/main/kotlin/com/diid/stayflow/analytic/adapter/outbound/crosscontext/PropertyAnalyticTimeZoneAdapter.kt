package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

class PropertyAnalyticTimeZoneAdapter(
    private val properties: ReadAccommodationContextUseCase,
) : AnalyticAccommodationTimeZone {
    override fun timeZone(accommodationId: String): String? = properties.execute(accommodationId)?.timeZone
}
