package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FolioMovementsQuery
import com.diid.stayflow.billing.application.result.FolioMovementsResult

/** System read for the checkout process capture (BPMN-04): how the folio was settled since a time; no actor, joins the caller's transaction. */
fun interface ReadFolioMovementsUseCase {
    fun execute(query: FolioMovementsQuery): FolioMovementsResult
}
