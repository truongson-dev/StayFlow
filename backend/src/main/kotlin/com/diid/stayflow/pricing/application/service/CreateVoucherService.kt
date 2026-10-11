package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.CreateVoucherCommand
import com.diid.stayflow.pricing.application.port.inbound.CreateVoucherUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.result.VoucherResult
import com.diid.stayflow.pricing.domain.exception.conflict
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherTerms
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/** Without a code, generates `V<YY>-<NNNN>` for the business year in the accommodation time zone. */
class CreateVoucherService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val properties: PricingProperties,
    private val vouchers: VoucherRepository,
    private val clock: Clock,
    private val audit: PricingAudit,
) : CreateVoucherUseCase {
    override fun execute(command: CreateVoucherCommand): VoucherResult =
        pricingOperation {
            val terms =
                VoucherTerms(
                    voucherType(command.type),
                    command.value,
                    command.maxDiscount,
                    command.minSpend,
                    command.validFrom,
                    command.validTo,
                    command.quota,
                    command.isActive,
                )
            val manual = command.code?.let(Voucher::normalizeCode)
            work.execute {
                access.require(command.actor, command.accommodationId, "pricing.voucher.create")
                val now = clock.instant()
                val code =
                    manual ?: run {
                        val year = LocalDate.ofInstant(now, properties.timeZone(command.accommodationId)).year
                        Voucher.generatedCode(year, vouchers.nextSequence(command.accommodationId, Voucher.generatedPrefix(year)))
                    }
                if (vouchers.findByCode(command.accommodationId, code) != null) {
                    conflict("PRICING_VOUCHER_CODE_TAKEN", "Voucher code is already used", mapOf("code" to code))
                }
                val voucher = Voucher.create(UUID.randomUUID().toString(), command.accommodationId, code, terms, now)
                vouchers.save(voucher)
                audit.record(
                    PricingAuditEvent(
                        command.accommodationId,
                        "pricing.voucher.created",
                        command.actor.type,
                        command.actor.id,
                        "voucher",
                        voucher.id,
                        now,
                        before = emptyMap(),
                        after = voucher.auditSnapshot(),
                    ),
                )
                voucher.result()
            }
        }
}
