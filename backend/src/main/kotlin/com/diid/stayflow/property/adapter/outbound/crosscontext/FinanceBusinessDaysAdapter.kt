package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.inbound.InitializeBusinessDayUseCase
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind

class FinanceBusinessDaysAdapter(
    private val initialize: InitializeBusinessDayUseCase,
) : PropertyBusinessDays {
    override fun initialize(accommodationId: String) {
        try {
            initialize.execute(accommodationId)
        } catch (failure: FinanceOperationException) {
            throw PropertyFailure("PROPERTY_CONFLICT", PropertyFailureKind.CONFLICT, "Could not initialize native accounting")
        }
    }
}
