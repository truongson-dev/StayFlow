package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.CheckoutMoneyMoved
import com.diid.stayflow.analytic.application.port.outbound.CheckoutPayments
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.billing.application.port.inbound.ReadFolioMovementsUseCase
import com.diid.stayflow.billing.application.query.FolioMovementsQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import java.time.Instant

/** Billing's folio movements; a billing refusal makes the capture, and so the checkout step, unavailable. */
class BillingCheckoutPaymentsAdapter(
    private val movements: ReadFolioMovementsUseCase,
) : CheckoutPayments {
    override fun since(
        accommodationId: String,
        bookingId: String?,
        since: Instant,
        reservationId: String?,
    ): CheckoutMoneyMoved {
        val moved =
            try {
                movements.execute(FolioMovementsQuery(accommodationId, bookingId, since, reservationId))
            } catch (failure: BillingOperationException) {
                throw AnalyticFailure("ANALYTIC_UNAVAILABLE", AnalyticFailureKind.UNAVAILABLE, "Folio movements are unavailable")
            }
        return CheckoutMoneyMoved(moved.collected, moved.transferred, moved.refunded, moved.lastAt, moved.firstAt)
    }
}
