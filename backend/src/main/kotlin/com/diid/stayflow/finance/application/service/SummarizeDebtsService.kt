package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.DebtKindSummaryResult
import com.diid.stayflow.finance.application.result.DebtSummaryResult
import com.diid.stayflow.finance.domain.model.DebtAgingBucket
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

/** Unsettled balance per kind and aging bucket at the accommodation's current business date. */
class SummarizeDebtsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : SummarizeDebtsUseCase {
    override fun execute(query: FinanceScopeQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.DEBT_READ)
                val outstanding = debts.outstanding(scope.id)
                DebtSummaryResult(
                    scope.today,
                    DebtKind.entries.map { kind ->
                        val ofKind = outstanding.filter { it.kind == kind }
                        DebtKindSummaryResult(
                            kind.name,
                            FinanceAmounts.sum(ofKind.map { it.remaining }, "remaining"),
                            DebtAgingBucket.entries.associate { bucket ->
                                bucket.label to
                                    FinanceAmounts.sum(ofKind.filter { it.aging(scope.today) == bucket }.map { it.remaining }, "remaining")
                            },
                        )
                    },
                )
            }
        }
}
