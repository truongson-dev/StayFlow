package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.QuoteStayUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.application.result.StayQuoteResult

class QuoteStayService(
    private val work: PricingUnitOfWork,
    private val quoting: StayQuoting,
) : QuoteStayUseCase {
    override fun execute(query: QuoteStayQuery): StayQuoteResult = pricingOperation { work.execute { quoting.quote(query).result() } }
}
