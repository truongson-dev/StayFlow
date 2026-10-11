package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.application.result.StayQuoteResult

/** System quote for booking: no actor; joins the caller's transaction; fails with [com.diid.stayflow.pricing.application.result.PricingOperationException]. */
fun interface QuoteStayUseCase {
    fun execute(query: QuoteStayQuery): StayQuoteResult
}
