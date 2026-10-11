package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.application.port.outbound.ImportRates
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.command.UpdateRoomTypeRateCommand
import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.inbound.UpdateRoomTypeRateUseCase
import com.diid.stayflow.pricing.application.query.ListRoomTypeRatesQuery

class PricingImportAdapter(
    private val identity: ImportIdentity,
    private val list: ListRoomTypeRatesUseCase,
    private val update: UpdateRoomTypeRateUseCase,
) : ImportRates {
    override fun load(accommodationId: String): Map<String, RateFact> =
        dataImportContext {
            list
                .execute(ListRoomTypeRatesQuery(actor(), accommodationId))
                .mapNotNull { type ->
                    type.rate?.let {
                        type.roomTypeId to
                            RateFact(it.priceDay, it.priceFirstHour, it.priceExtraHour, it.priceOvernight)
                    }
                }.toMap()
        }

    override fun save(
        accommodationId: String,
        roomTypeId: String,
        rate: RateFact,
    ) {
        dataImportContext {
            update.execute(
                UpdateRoomTypeRateCommand(actor(), accommodationId, roomTypeId, rate.day, rate.firstHour, rate.extraHour, rate.overnight),
            )
        }
    }

    private fun actor() = identity.current().let { PricingActor(it.type, it.id, it.accommodationId) }
}
