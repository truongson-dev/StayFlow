package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.CreateVoucherCommand
import com.diid.stayflow.pricing.application.result.VoucherResult

fun interface CreateVoucherUseCase {
    fun execute(command: CreateVoucherCommand): VoucherResult
}
