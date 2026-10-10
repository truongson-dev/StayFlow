package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadReceivableBalancesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ReceivableBalancesQuery
import com.diid.stayflow.finance.application.result.ReceivableBalanceResult
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class ReadReceivableBalancesService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : ReadReceivableBalancesUseCase {
    override fun execute(query: ReceivableBalancesQuery) =
        financeOperation {
            work.execute {
                val scope = access.system(query.accommodationId, null, write = query.lock)
                query.sourceIds
                    .sorted()
                    .mapNotNull { sourceId ->
                        val source = DebtSource(query.sourceType, sourceId)
                        val debt =
                            if (!query.lock && query.debtIds[sourceId] != null) {
                                debts.find(scope.id, requireNotNull(query.debtIds[sourceId]))?.takeIf { it.source == source }
                            } else {
                                debts.findActiveBySource(scope.id, source, if (query.lock) RowLock.UPDATE else RowLock.NONE)
                            }
                        debt?.let {
                            sourceId to
                                ReceivableBalanceResult(
                                    it.id,
                                    it.partyName,
                                    it.remaining,
                                    if (it.status == com.diid.stayflow.finance.domain.model.DebtStatus.VOID) 0 else it.settled,
                                )
                        }
                    }.toMap()
            }
        }
}
