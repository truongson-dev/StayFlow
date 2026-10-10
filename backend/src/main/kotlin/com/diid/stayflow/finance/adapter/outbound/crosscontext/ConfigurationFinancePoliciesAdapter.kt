package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.CashShiftSettings

class ConfigurationFinancePoliciesAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : FinancePolicies {
    override fun cashShift(accommodationId: String): CashShiftSettings =
        financeContext {
            val policy = policies.execute(accommodationId).cashShiftMode
            CashShiftSettings(CashShiftMode.of(policy.mode), policy.businessDayClosesAt)
        }
}
