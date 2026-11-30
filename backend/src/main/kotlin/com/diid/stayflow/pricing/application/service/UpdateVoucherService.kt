package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.UpdateVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.UpdateVoucherUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.VoucherResult
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.model.VoucherTerms
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import java.time.Clock

/** Optimistic edit on `version`; vouchers are never deleted, only deactivated. */
class UpdateVoucherService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val vouchers: VoucherRepository,
    private val clock: Clock,
    private val audit: PricingAudit,
) : UpdateVoucherUseCase {
    override fun execute(command: UpdateVoucherCommand): VoucherResult =
        pricingOperation {
            val type = command.type?.let(::voucherType)
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.voucher.update")
                requireId(command.voucherId, "voucherId")
                val current = vouchers.find(command.accommodationId, command.voucherId, lock = true) ?: missing()
                val was = current.terms
                val terms =
                    VoucherTerms(
                        type ?: was.type,
                        command.value ?: was.value,
                        command.maxDiscount ?: was.maxDiscount,
                        command.minSpend ?: was.minSpend,
                        command.validFrom.orCurrent(was.validFrom),
                        command.validTo.orCurrent(was.validTo),
                        command.quota ?: was.quota,
                        command.isActive ?: was.isActive,
                    )
                val revised = current.revise(terms, command.version, clock.instant())
                vouchers.save(revised)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.voucher.updated",
                        command.actor.type,
                        command.actor.id,
                        "voucher",
                        revised.id,
                        revised.updatedAt,
                        before = current.auditSnapshot(),
                        after = revised.auditSnapshot(),
                    ),
                )
                revised.result()
            }
        }
}
