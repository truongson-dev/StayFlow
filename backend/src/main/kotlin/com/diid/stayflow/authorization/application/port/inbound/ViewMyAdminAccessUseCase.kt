package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult

interface ViewMyAdminAccessUseCase {
    fun execute(): AdminAccountAccessResult
}
