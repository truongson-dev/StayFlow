package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.ListRoomTypeRatesQuery
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult
import com.diid.stayflow.pricing.domain.port.outbound.RoomTypeRateRepository

class ListRoomTypeRatesService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val properties: PricingProperties,
    private val rates: RoomTypeRateRepository,
) : ListRoomTypeRatesUseCase {
    override fun execute(query: ListRoomTypeRatesQuery): List<RoomTypeRateResult> =
        pricingOperation {
            work.execute {
                access.require(query.actor, query.accommodationId, "pricing.rate.read")
                val byType = rates.list(query.accommodationId).associateBy { it.roomTypeId }
                properties.roomTypes(query.accommodationId).map { byType[it.id].result(it) }
            }
        }
}
