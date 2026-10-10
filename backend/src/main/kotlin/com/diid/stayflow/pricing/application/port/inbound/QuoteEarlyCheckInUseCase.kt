package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.QuoteEarlyCheckInQuery
import com.diid.stayflow.pricing.application.result.EarlyCheckInQuoteResult

/** System read for booking: `stay.surcharge` early check-in charge; joins the caller's transaction. */
fun interface QuoteEarlyCheckInUseCase {
    fun execute(query: QuoteEarlyCheckInQuery): EarlyCheckInQuoteResult
}
