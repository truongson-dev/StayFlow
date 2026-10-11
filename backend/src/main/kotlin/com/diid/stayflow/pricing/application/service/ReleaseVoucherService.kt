package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.ReleaseVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.ReleaseVoucherUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.VoucherReleaseResult
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import java.time.Clock

class ReleaseVoucherService(
    private val work: PricingUnitOfWork,
    private val vouchers: VoucherRepository,
    private val clock: Clock,
) : ReleaseVoucherUseCase {
    override fun execute(command: ReleaseVoucherCommand): VoucherReleaseResult =
        pricingOperation {
            requireScope(command.accommodationId)
            requireId(command.bookingId, "bookingId")
            work.execute {
                val scope = command.accommodationId
                val held = vouchers.redemptions(scope, command.bookingId).sortedBy { it.voucherId }
                val now = clock.instant()
                val codes =
                    held.mapNotNull { redemption ->
                        vouchers.find(scope, redemption.voucherId, lock = true)?.let { voucher ->
                            vouchers.delete(redemption)
                            vouchers.save(voucher.released(now))
                            voucher.code
                        }
                    }
                VoucherReleaseResult(codes.isNotEmpty(), codes.firstOrNull())
            }
        }
}
