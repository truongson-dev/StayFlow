package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.query.FindReceivablePartiesQuery
import com.diid.stayflow.billing.application.result.ReceivablePartyResult

/** Who the desk can transfer a balance to without retyping them: the debtors the accommodation already has. */
fun interface FindReceivablePartiesUseCase {
    fun execute(query: FindReceivablePartiesQuery): List<ReceivablePartyResult>
}
