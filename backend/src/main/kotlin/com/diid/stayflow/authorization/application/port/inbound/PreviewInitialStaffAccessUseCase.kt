package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.PreviewInitialStaffAccessQuery
import com.diid.stayflow.authorization.application.result.InitialStaffAccessResult

interface PreviewInitialStaffAccessUseCase {
    fun execute(query: PreviewInitialStaffAccessQuery): InitialStaffAccessResult
}
