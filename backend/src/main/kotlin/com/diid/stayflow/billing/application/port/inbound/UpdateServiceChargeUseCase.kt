package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.UpdateServiceChargeCommand
import com.diid.stayflow.billing.application.result.PostedChargeResult

/**
 * System write for inventory: rewrites the SERVICE line of an order's VAT part on an OPEN folio, adding it when the
 * order did not have that part yet (`BILLING_NOT_FOUND` without a folio).
 */
fun interface UpdateServiceChargeUseCase {
    fun execute(command: UpdateServiceChargeCommand): PostedChargeResult
}
