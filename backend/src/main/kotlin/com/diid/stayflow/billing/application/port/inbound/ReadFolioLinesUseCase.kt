package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.FolioResult

/** System read for einvoice and booking checkout: every charge and payment of the booking's folio, oldest first. */
fun interface ReadFolioLinesUseCase {
    fun execute(query: FolioQuery): FolioResult
}
