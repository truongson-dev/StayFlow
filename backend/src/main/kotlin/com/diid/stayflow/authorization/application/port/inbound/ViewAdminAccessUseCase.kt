package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult

interface ViewAdminAccessUseCase {
    fun execute(accountId: String): AdminAccountAccessResult
}
