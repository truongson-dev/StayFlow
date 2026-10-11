package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioFinancialScopeQuery
import com.diid.stayflow.billing.application.query.FolioFinancialScopesQuery
import com.diid.stayflow.billing.application.result.FolioFinancialScopeResult

interface ReadFolioFinancialScopeUseCase {
    /** System read in the caller's transaction; serialized with invoice-sensitive financial writes. */
    fun execute(query: FolioFinancialScopeQuery): FolioFinancialScopeResult

    fun covering(query: FolioFinancialScopesQuery): List<FolioFinancialScopeResult>
}
