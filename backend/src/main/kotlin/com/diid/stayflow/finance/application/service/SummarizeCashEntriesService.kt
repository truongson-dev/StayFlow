package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashSummaryQuery
import com.diid.stayflow.finance.application.result.CashGroupTotalResult
import com.diid.stayflow.finance.application.result.CashMethodTotalResult
import com.diid.stayflow.finance.application.result.CashSummaryResult
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository

class SummarizeCashEntriesService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val entries: CashEntryRepository,
) : SummarizeCashEntriesUseCase {
    override fun execute(query: CashSummaryQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.ENTRY_READ)
                val filter = cashEntryFilter(query.direction, query.group, query.method, query.shiftId, query.from, query.to)
                val totals = entries.totals(scope.id, filter, withoutVoided = true)
                val totalIn = FinanceAmounts.sum(totals.filter { it.direction == CashDirection.IN }.map { it.amount }, "totalIn")
                val totalOut = FinanceAmounts.sum(totals.filter { it.direction == CashDirection.OUT }.map { it.amount }, "totalOut")
                CashSummaryResult(
                    totalIn,
                    totalOut,
                    FinanceAmounts.difference(totalIn, totalOut, "net"),
                    totals
                        .groupBy { it.direction to it.group }
                        .map { (key, rows) -> Triple(key.first, key.second, FinanceAmounts.sum(rows.map { it.amount }, "groupTotal")) }
                        .sortedWith(compareBy({ it.first }, { it.second }))
                        .map { CashGroupTotalResult(it.second.name, it.first.name, it.third) },
                    totals
                        .groupBy { it.direction to it.method }
                        .map { (key, rows) -> Triple(key.first, key.second, FinanceAmounts.sum(rows.map { it.amount }, "methodTotal")) }
                        .sortedWith(compareBy({ it.first }, { it.second }))
                        .map { CashMethodTotalResult(it.second.name, it.first.name, it.third) },
                )
            }
        }
}
