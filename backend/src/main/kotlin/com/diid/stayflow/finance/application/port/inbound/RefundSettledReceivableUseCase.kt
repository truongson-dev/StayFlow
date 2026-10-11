package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.RefundSettledReceivableCommand
import com.diid.stayflow.finance.application.result.RefundedReceivableResult

fun interface RefundSettledReceivableUseCase {
    fun execute(command: RefundSettledReceivableCommand): RefundedReceivableResult
}
