package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.ReleaseVoucherCommand
import com.diid.stayflow.pricing.application.result.VoucherReleaseResult

/** Booking only, inside its transaction: drops the booking's redemption and frees its quota use; no-op without one. */
fun interface ReleaseVoucherUseCase {
    fun execute(command: ReleaseVoucherCommand): VoucherReleaseResult
}
