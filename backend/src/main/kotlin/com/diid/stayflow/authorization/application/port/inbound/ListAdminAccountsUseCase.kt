package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.AdminPageQuery
import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult
import com.diid.stayflow.authorization.application.result.AdminPageResult

interface ListAdminAccountsUseCase {
    fun execute(query: AdminPageQuery): AdminPageResult<AdminAccountAccessResult>
}
