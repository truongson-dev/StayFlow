package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.inbound.ReadPostedRevenueFactsUseCase
import com.diid.stayflow.billing.application.query.PostedRevenueFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingBilling
import com.diid.stayflow.reporting.domain.model.PostedChargeFact
import com.diid.stayflow.reporting.domain.model.PostedRevenueFacts
import com.diid.stayflow.reporting.domain.model.RoomChargeFact
import java.time.LocalDate

class BillingReportingAdapter(
    private val posted: ReadPostedRevenueFactsUseCase,
) : ReportingBilling {
    override fun postedRevenue(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        bookingIds: Set<String>,
    ): PostedRevenueFacts =
        reportingContext {
            val facts =
                posted.execute(
                    PostedRevenueFactsQuery(
                        accommodationId,
                        from,
                        to,
                        bookingIds.filter { reservationAccountId(it) == null }.toSet(),
                        bookingIds.mapNotNull(::reservationAccountId).toSet(),
                    ),
                )
            PostedRevenueFacts(
                facts.lines.map {
                    PostedChargeFact(
                        revenueAccountKey(it.bookingId, it.reservationId),
                        it.postedOn,
                        it.type,
                        it.amount,
                        it.vat,
                        it.feeWaiver,
                    )
                },
                facts.rooms.map {
                    RoomChargeFact(
                        revenueAccountKey(it.bookingId, it.reservationId),
                        it.room,
                        it.roomVat,
                        it.discount,
                        it.discountVat,
                    )
                },
            )
        }
}
