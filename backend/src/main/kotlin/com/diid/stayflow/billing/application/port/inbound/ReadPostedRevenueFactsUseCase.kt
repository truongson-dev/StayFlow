package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.PostedRevenueFactsQuery
import com.diid.stayflow.billing.application.result.PostedRevenueFactsResult

/**
 * System read for reporting (B38): every non-room line posted on business dates `[from, to]`, summed per booking, date
 * and type, open folios included, and the ROOM and DISCOUNT sums of the folios of the requested bookings, whose room
 * revenue reporting recognizes per stay date. No actor; joins the caller's transaction.
 */
fun interface ReadPostedRevenueFactsUseCase {
    fun execute(query: PostedRevenueFactsQuery): PostedRevenueFactsResult
}
