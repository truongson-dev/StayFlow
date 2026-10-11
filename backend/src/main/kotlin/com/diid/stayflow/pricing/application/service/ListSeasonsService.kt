package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.ListSeasonsUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.ListSeasonsQuery
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository

class ListSeasonsService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val seasons: SeasonalPriceRuleRepository,
) : ListSeasonsUseCase {
    override fun execute(query: ListSeasonsQuery): PricingPage<SeasonResult> =
        pricingOperation {
            val slice = PricingSlice.of(query.pagination)
            work.execute {
                access.require(query.actor, query.accommodationId, "pricing.season.read")
                slice.page(seasons.page(query.accommodationId, query.active, slice.offset, slice.probe)) { it.result() }
            }
        }
}
