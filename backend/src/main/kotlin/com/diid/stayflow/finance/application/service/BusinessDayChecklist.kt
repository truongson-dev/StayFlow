package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import java.time.LocalDate

class BusinessDayChecklist(
    private val checks: FinanceBusinessDayChecks,
    private val shifts: CashShiftRepository,
    private val policies: FinancePolicies,
) {
    fun read(
        scope: FinanceScope,
        date: LocalDate,
    ): List<BusinessDayIssue> {
        val cutoff = policies.cashShift(scope.id).closableFrom(date, scope.accommodation)
        val issues = checks.read(scope.id, cutoff).toMutableList()
        // An open drawer remains a blocker even after the hotel disables cash-shift mode.
        shifts.findOpen(scope.id)?.takeIf { it.businessDate <= date }?.let {
            issues += BusinessDayIssue("cashShift", it.id, it.businessDate.toString())
        }
        return issues
    }
}
