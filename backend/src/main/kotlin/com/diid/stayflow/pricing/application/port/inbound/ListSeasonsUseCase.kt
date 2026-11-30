package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.ListSeasonsQuery
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.SeasonResult

fun interface ListSeasonsUseCase {
    fun execute(query: ListSeasonsQuery): PricingPage<SeasonResult>
}
