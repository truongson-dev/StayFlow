package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.AdminPageQuery
import com.diid.stayflow.authorization.application.result.AdminAccessChangeResult
import com.diid.stayflow.authorization.application.result.AdminPageResult

interface ViewAdminAccessHistoryUseCase {
    fun execute(
        accountId: String,
        query: AdminPageQuery,
    ): AdminPageResult<AdminAccessChangeResult>
}
