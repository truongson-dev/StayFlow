package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashHourFactsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashHourFactsQuery
import com.diid.stayflow.finance.application.result.CashHourFactResult
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import java.time.Duration

class ReadCashHourFactsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val entries: CashEntryRepository,
) : ReadCashHourFactsUseCase {
    override fun execute(query: CashHourFactsQuery): List<CashHourFactResult> =
        financeOperation {
            if (query.until.isBefore(query.from)) invalidField("until", "until must not be before from")
            if (Duration.between(query.from, query.until) > MAX_SPAN) invalidField("until", "At most ${MAX_SPAN.toDays()} days")
            work.execute {
                val scope = access.system(query.accommodationId, null, write = false)
                entries.hourlyTotals(scope.id, scope.accommodation.zone, query.from, query.until).map {
                    CashHourFactResult(it.hour, it.direction.name, it.group.name, it.method.name, it.amount, it.entryCount)
                }
            }
        }

    private companion object {
        val MAX_SPAN: Duration = Duration.ofDays(367)
    }
}
