package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.RedeemVoucherCommand
import com.diid.stayflow.pricing.application.result.VoucherRedemptionResult

/** Booking only, inside its transaction: locks the voucher row, re-validates it and records the redemption. */
fun interface RedeemVoucherUseCase {
    fun execute(command: RedeemVoucherCommand): VoucherRedemptionResult
}
