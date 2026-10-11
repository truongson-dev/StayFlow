package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.SearchReceivablePartiesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.SearchReceivablePartiesQuery
import com.diid.stayflow.finance.application.result.KnownReceivablePartyResult
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceTextLimits
import com.diid.stayflow.finance.domain.model.optionalText
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

class SearchReceivablePartiesService(
    private val work: FinanceUnitOfWork,
    private val debts: DebtRepository,
) : SearchReceivablePartiesUseCase {
    override fun execute(query: SearchReceivablePartiesQuery) =
        financeOperation {
            val search = optionalText(query.search, "q", FinanceTextLimits.PARTY_NAME)
            val limit = FinancePage(size = query.size).size
            work.execute {
                debts.receivableParties(query.accommodationId, search, limit).map {
                    KnownReceivablePartyResult(it.name, it.contact.name, it.contact.phone, it.contact.email, it.remaining)
                }
            }
        }
}
