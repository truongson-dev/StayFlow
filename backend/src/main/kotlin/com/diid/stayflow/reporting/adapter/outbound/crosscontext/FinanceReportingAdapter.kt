package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.inbound.ReadCashFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashHourFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.finance.application.query.CashFactsQuery
import com.diid.stayflow.finance.application.query.CashHourFactsQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.CashShiftResult
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.domain.model.ActorFact
import com.diid.stayflow.reporting.domain.model.CashFacts
import com.diid.stayflow.reporting.domain.model.CashHourFact
import com.diid.stayflow.reporting.domain.model.CashShiftFact
import com.diid.stayflow.reporting.domain.model.DebtFact
import java.time.Instant
import java.time.LocalDate

class FinanceReportingAdapter(
    private val cash: ReadCashFactsUseCase,
    private val hours: ReadCashHourFactsUseCase,
    private val debts: ReadDebtFactsUseCase,
) : ReportingFinance {
    override fun cash(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        openAt: Instant?,
    ): CashFacts =
        reportingContext {
            val facts = cash.execute(CashFactsQuery(accommodationId, from, to, openAt))
            CashFacts(facts.closedShifts.map { it.fact() }, facts.openShift?.fact())
        }

    override fun unsettledDebts(accommodationId: String): List<DebtFact> =
        reportingContext {
            debts.execute(FinanceScopeQuery(accommodationId)).debts.map {
                DebtFact(it.kind, it.partyName, it.total, it.settled, it.remaining, it.agingBucket, it.dueDate)
            }
        }

    override fun cashHours(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<CashHourFact> =
        reportingContext {
            hours.execute(CashHourFactsQuery(accommodationId, from, until)).map {
                CashHourFact(it.hour, it.direction, it.group, it.method, it.amount, it.entryCount)
            }
        }

    private fun CashShiftResult.fact() =
        CashShiftFact(
            id,
            businessDate,
            ActorFact(openedBy.type, openedBy.id),
            openedAt,
            openingCash,
            expectedCash,
            countedCash,
            variance,
        )
}
