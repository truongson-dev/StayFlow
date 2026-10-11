package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.PreviewStayQuoteQuery
import com.diid.stayflow.pricing.application.result.StayQuoteResult

fun interface PreviewStayQuoteUseCase {
    fun execute(query: PreviewStayQuoteQuery): StayQuoteResult
}
