package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.UpdateVoucherCommand
import com.diid.stayflow.pricing.application.result.VoucherResult

fun interface UpdateVoucherUseCase {
    fun execute(command: UpdateVoucherCommand): VoucherResult
}
