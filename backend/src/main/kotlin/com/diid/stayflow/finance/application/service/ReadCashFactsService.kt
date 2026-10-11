package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashFactsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashFactsQuery
import com.diid.stayflow.finance.application.result.CashFactsResult
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import java.time.temporal.ChronoUnit

class ReadCashFactsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
) : ReadCashFactsUseCase {
    override fun execute(query: CashFactsQuery) =
        financeOperation {
            work.execute {
                if (query.from.isAfter(query.to)) invalidField("from", "from must not be after to")
                if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "Range must not exceed $MAX_DAYS days")
                val scope = access.system(query.accommodationId, null, write = false)
                val closed = shifts.closedBetween(scope.id, query.from, query.to)
                val open = if (query.openAt == null) shifts.findOpen(scope.id) else shifts.openAt(scope.id, query.openAt)
                val tallies = book.tallies(scope.id, closed + listOfNotNull(open))
                val cashDate = book.cashDate(scope)
                CashFactsResult(
                    scope.id,
                    query.from,
                    query.to,
                    closed.map { it.result(tallies[it.id] ?: CashTally.EMPTY, cashDate) },
                    open?.let { it.result(tallies[it.id] ?: CashTally.EMPTY, cashDate) },
                )
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
    }
}
