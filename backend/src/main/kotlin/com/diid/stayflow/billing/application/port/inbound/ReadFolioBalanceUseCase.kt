package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/** System read for booking check-out: no actor, joins the caller's transaction. */
fun interface ReadFolioBalanceUseCase {
    fun execute(query: FolioQuery): FolioBalanceResult
}
