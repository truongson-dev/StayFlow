package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.RedeemVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.RedeemVoucherUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.VoucherRedemptionResult
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherRedemption
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import java.time.Clock
import java.util.UUID

/**
 * Locks every voucher involved in id order (no deadlock between two bookings swapping codes), validates the
 * target excluding the booking's own redemption, then releases any other voucher the booking held.
 */
class RedeemVoucherService(
    private val work: PricingUnitOfWork,
    private val vouchers: VoucherRepository,
    private val clock: Clock,
) : RedeemVoucherUseCase {
    override fun execute(command: RedeemVoucherCommand): VoucherRedemptionResult =
        pricingOperation {
            requireScope(command.accommodationId)
            requireId(command.bookingId, "bookingId")
            val code = Voucher.normalizeCode(command.code)
            work.execute {
                val scope = command.accommodationId
                val target = vouchers.findByCode(scope, code) ?: missing("PRICING_VOUCHER_NOT_FOUND", "Voucher was not found")
                val held = vouchers.redemptions(scope, command.bookingId)
                val locked = (held.map { it.voucherId } + target.id).toSortedSet().associateWith { vouchers.find(scope, it, lock = true)!! }
                val now = clock.instant()
                val voucher = locked.getValue(target.id)
                val own = held.firstOrNull { it.voucherId == voucher.id }
                val givenUp = VoucherRedemption.givenUpAfter(own, command.givenUp)
                val discount = voucher.shareFor(command.subtotal, givenUp, now, own != null)
                held.filter { it.voucherId != voucher.id }.forEach {
                    vouchers.delete(it)
                    vouchers.save(locked.getValue(it.voucherId).released(now))
                }
                vouchers.save(
                    own?.copy(discountAmount = discount, givenUpSubtotal = givenUp)
                        ?: VoucherRedemption(UUID.randomUUID().toString(), scope, voucher.id, command.bookingId, discount, now, givenUp),
                )
                val used = if (own == null) voucher.redeemed(now).also(vouchers::save) else voucher
                VoucherRedemptionResult(voucher.id, voucher.code, discount, used.usedCount)
            }
        }
}
