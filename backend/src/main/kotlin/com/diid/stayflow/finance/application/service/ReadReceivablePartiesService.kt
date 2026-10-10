package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadReceivablePartiesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ReceivablePartiesQuery
import com.diid.stayflow.finance.application.result.ReceivablePartyResult
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtStatus
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

class ReadReceivablePartiesService(
    private val work: FinanceUnitOfWork,
    private val debts: DebtRepository,
) : ReadReceivablePartiesUseCase {
    override fun execute(query: ReceivablePartiesQuery) =
        financeOperation {
            work.execute {
                query.debtIds
                    .sorted()
                    .mapNotNull { debts.find(query.accommodationId, it) }
                    .filter { it.kind == DebtKind.AR && it.status != DebtStatus.VOID }
                    .map { ReceivablePartyResult(it.id, it.partyName) }
            }
        }
}
