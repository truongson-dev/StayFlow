package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.CloseBusinessDayCommand
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.BusinessDayChecklistResult
import com.diid.stayflow.finance.application.result.BusinessDayResult

fun interface CloseBusinessDayUseCase {
    fun execute(command: CloseBusinessDayCommand): BusinessDayResult
}

fun interface ReadBusinessDayChecklistUseCase {
    fun execute(query: FinanceScopeQuery): BusinessDayChecklistResult
}
