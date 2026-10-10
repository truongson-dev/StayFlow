package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.inbound.ReadOpenFoliosUseCase
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.application.port.inbound.ReadPricedStaysUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadOpenCashShiftUseCase
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyNativeMoney
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.AwaitingBookingFact
import com.diid.stayflow.property.domain.model.NativeMoneyFacts
import com.diid.stayflow.property.domain.model.OpenCashShiftHold
import com.diid.stayflow.property.domain.model.OpenFolioFact
import com.diid.stayflow.property.domain.model.PricedStayFact
import com.diid.stayflow.property.domain.model.UnsettledDebt

class NativeMoneyAdapter(
    private val stays: ReadPricedStaysUseCase,
    private val folios: ReadOpenFoliosUseCase,
    private val shift: ReadOpenCashShiftUseCase,
    private val debts: ReadDebtFactsUseCase,
) : PropertyNativeMoney {
    override fun facts(accommodationId: String): NativeMoneyFacts =
        try {
            val priced = stays.execute(accommodationId)
            NativeMoneyFacts(
                priced.inHouse.map { PricedStayFact(it.reservationId, it.roomId, it.bookingId) },
                priced.awaitingArrival.map { AwaitingBookingFact(it.bookingId, it.code) },
                folios.execute(accommodationId).map { OpenFolioFact(it.folioId, it.bookingId, it.reservationIds, it.paid, it.balance) },
                shift.execute(accommodationId)?.let { OpenCashShiftHold(it.shiftId, it.businessDate, it.sequence) },
                debts.execute(FinanceScopeQuery(accommodationId)).debts.map {
                    UnsettledDebt(it.id, it.code, it.kind, it.partyName, it.remaining)
                },
            )
        } catch (failure: BookingOperationException) {
            unavailable()
        } catch (failure: BillingOperationException) {
            unavailable()
        } catch (failure: FinanceOperationException) {
            unavailable()
        }

    private fun unavailable(): Nothing =
        throw PropertyFailure("PMS_NATIVE_MONEY_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Could not read the money StayFlow holds")
}
