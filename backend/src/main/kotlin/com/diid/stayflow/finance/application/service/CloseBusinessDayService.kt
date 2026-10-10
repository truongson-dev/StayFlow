package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.CloseBusinessDayCommand
import com.diid.stayflow.finance.application.port.inbound.CloseBusinessDayUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.BusinessDayResult

class CloseBusinessDayService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDays,
    private val checklist: BusinessDayChecklist,
    private val audit: FinanceAudit,
) : CloseBusinessDayUseCase {
    override fun execute(command: CloseBusinessDayCommand): BusinessDayResult =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, "finance.business_day.close", write = true)
                val closed =
                    days.close(scope, command.expectedDate, command.note) {
                        val issues = checklist.read(scope, command.expectedDate)
                        BusinessDayBlockers.from(issues)
                    }
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.business_day.closed",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "business_day",
                        closed.id,
                        requireNotNull(closed.closedAt),
                        before =
                            mapOf("closed" to false),
                        after = mapOf("closed" to true, "businessDate" to closed.date.toString()),
                        reason = command.note,
                    ),
                )
                closed.result()
            }
        }
}
