package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.QuoteLateCheckOutQuery
import com.diid.stayflow.pricing.application.result.LateCheckOutQuoteResult

/** System read for booking: `stay.surcharge` late check-out tier and charge; joins the caller's transaction. */
fun interface QuoteLateCheckOutUseCase {
    fun execute(query: QuoteLateCheckOutQuery): LateCheckOutQuoteResult
}
