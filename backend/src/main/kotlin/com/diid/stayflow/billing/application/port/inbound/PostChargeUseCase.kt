package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.result.PostedChargeResult

/** System write for booking and inventory: appends one line to an OPEN folio, once per type and ref. */
fun interface PostChargeUseCase {
    fun execute(command: PostChargeCommand): PostedChargeResult
}
